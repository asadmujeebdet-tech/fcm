import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { withTransaction, query } from "./db";
import { dispatchMessage } from "./dispatch-message";
import { normalizeTopic, isValidTopic } from "./fcm-utils";
import {
  bytes,
  payload,
  validUrl,
  type Job,
} from "@/supabase/functions/_shared/notification";

export const contentSchema = z.object({
  title: z.string().trim().min(1, "Enter a title.").max(150),
  body: z.string().trim().min(1, "Enter a message.").max(1500),
  image: z
    .string()
    .trim()
    .max(1500)
    .refine((v) => validUrl(v), "Use an HTTPS image URL.")
    .default(""),
  link: z
    .string()
    .trim()
    .max(1000)
    .refine((v) => validUrl(v, true), "Enter an HTTPS link or app scheme.")
    .default(""),
});
const instant = z
  .string()
  .datetime({ offset: true })
  .refine((v) => Number.isFinite(Date.parse(v)));
const schema = contentSchema.extend({
  appIds: z
    .array(
      z
        .string()
        .uuid()
        .transform((v) => v.toLowerCase()),
    )
    .min(1)
    .max(100),
  action: z.enum(["draft", "schedule", "send_now"]),
  scheduledAt: z.union([instant, z.array(instant).min(1).max(366)]).optional(),
  timeZone: z
    .string()
    .max(80)
    .refine((v) => {
      try {
        new Intl.DateTimeFormat("en", { timeZone: v });
        return true;
      } catch {
        return false;
      }
    }, "Unknown time zone.")
    .optional(),
  dryRun: z.boolean().default(false),
  key: z
    .string()
    .regex(/^[\w.:\-]{1,128}$/, "Invalid idempotency key.")
    .optional(),
});
class Invalid extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}
export async function log(
  user: string,
  source: string,
  event: string,
  detail: string,
) {
  await query(
    "insert into public.activity_log(user_id,source,event,detail) values($1,$2,$3,$4)",
    [user, source, event, detail.slice(0, 300)],
  );
}
export async function campaign(
  request: Request,
  user: string,
  source: "dashboard" | "n8n",
) {
  const machine = source === "n8n";
  try {
    if (!request.headers.get("content-type")?.includes("application/json"))
      throw new Invalid("Expected JSON.", 415);
    if (Number(request.headers.get("content-length")) > 65536)
      throw new Invalid("Request too large.", 413);
    const b = await request.json().catch(() => null);
    if (!b || typeof b !== "object") throw new Invalid("Invalid JSON.");
    const parsed = schema.safeParse({
      title: machine ? b.title : b.notificationTitle,
      body: machine ? b.body : b.notificationBody,
      image: machine ? b.imageUrl : b.notificationImage,
      link: b.deepLink,
      action: b.action ?? (machine ? "send_now" : undefined),
      appIds: b.appIds,
      scheduledAt: b.scheduledAt,
      timeZone: b.timeZone,
      key: request.headers.get("idempotency-key") ?? b.idempotencyKey,
      dryRun: b.dryRun,
    });
    if (!parsed.success) throw new Invalid(parsed.error.issues[0].message);
    const { key, dryRun, scheduledAt, ...c } = parsed.data;
    if (machine && c.action === "draft")
      throw new Invalid("Unsupported action.");
    const scheduled = c.action === "schedule";
    if (scheduled !== !!scheduledAt)
      throw new Invalid("Include scheduledAt only for scheduled sends.");
    const times = (scheduledAt ? [scheduledAt].flat() : [])
      .map((t) => new Date(t).toISOString())
      .sort();
    if (new Set(times).size !== times.length)
      throw new Invalid("Duplicate schedule time.");
    c.appIds = [...new Set(c.appIds)].sort();
    const units = c.appIds.length * Math.max(times.length, 1);
    if (units > 1000)
      throw new Invalid(
        "Limit each submission to 1,000 app and time combinations.",
      );
    const hash = createHash("sha256")
      .update(JSON.stringify([c, times]))
      .digest("hex");
    const result = await withTransaction(async (db) => {
      await db.query("select pg_advisory_xact_lock(hashtextextended($1,0))", [
        user,
      ]);
      if (!dryRun) {
        const prev = await db.query(
          `select * from public.campaign_requests where user_id=$1 and source=$2 and
 (case when $3::text is null then fingerprint=$4 and created_at>now()-interval '5 minutes' else request_key=$3 end)
 order by created_at desc limit 1`,
          [user, source, key ?? null, hash],
        );
        const row = prev.rows[0];
        if (row) {
          if (row.fingerprint !== hash)
            throw new Invalid(
              "This idempotency key belongs to a different request.",
              409,
            );
          return { ids: row.message_ids as string[], replay: true };
        }
      }
      if (times.some((v) => Date.parse(v) <= Date.now()))
        throw new Invalid("Choose future delivery times.");
      const apps = await db.query<{ id: string; topic: string; name: string }>(
        "select id,topic,name from public.firebase_apps where id=any($1::uuid[]) and user_id=$2 and is_active for share",
        [c.appIds, user],
      );
      if (apps.rowCount !== c.appIds.length)
        throw new Invalid(
          "Some selected apps are missing or inactive. Refresh and try again.",
        );
      for (const app of apps.rows) {
        const topic = normalizeTopic(app.topic);
        if (!isValidTopic(topic) || topic.length > 900)
          throw new Invalid("Each selected app needs a valid topic.");
        if (bytes(payload(c, topic)) > 2048)
          throw new Invalid("FCM payload exceeds 2,048 bytes.");
      }
      if (dryRun) return null;
      const limit = await db.query(
        `select count(*) n,coalesce(sum(units),0) units from public.campaign_requests where user_id=$1 and created_at>now()-interval '1 minute'`,
        [user],
      );
      if (+limit.rows[0].n >= 10 || +limit.rows[0].units + units > 1000)
        throw new Invalid(
          "Broadcast limit reached. Try again in one minute.",
          429,
        );
      const ids: string[] = [];
      for (const date of times.length ? times : [null]) {
        const message = (
          await db.query(
            `insert into public.messages(user_id,notification_title,notification_body,notification_image,deep_link,status,scheduled_at,total_apps_targeted,analytics_label,source,time_zone,lease)
 values($1,$2,$3,$4,$5,$6,$7,$8,'msg-'||replace(gen_random_uuid()::text,'-',''),$9,$10,$11) returning id,analytics_label`,
            [
              user,
              c.title,
              c.body,
              c.image || null,
              c.link || null,
              scheduled
                ? "scheduled"
                : c.action === "draft"
                  ? "draft"
                  : "sending",
              date,
              c.appIds.length,
              source,
              c.timeZone ?? null,
              c.action === "send_now" ? randomUUID() : null,
            ],
          )
        ).rows[0];
        await db.query(
          `insert into public.message_targets(message_id,app_id,app_name,analytics_label,topic_snapshot)
 select $1,id,name,$2,topic from public.firebase_apps where id=any($3::uuid[]) and user_id=$4`,
          [message.id, message.analytics_label, c.appIds, user],
        );
        ids.push(message.id);
      }
      await db.query(
        "insert into public.campaign_requests(user_id,source,request_key,fingerprint,message_ids,units) values($1,$2,$3,$4,$5,$6)",
        [user, source, key ?? randomUUID(), hash, ids, units],
      );
      return { ids, replay: false };
    });
    if (!result) {
      await log(
        user,
        source,
        "Webhook validated",
        "Dry run · " + units + " target requests",
      );
      return Response.json({
        success: true,
        dryRun: true,
        totalApps: c.appIds.length,
      });
    }
    const { ids, replay } = result;
    if (!replay && c.action === "send_now") {
      const job = await query<Job>(
        "select * from public.messages where id=$1 and user_id=$2",
        [ids[0], user],
      );
      await dispatchMessage(job.rows[0]);
    }
    if (replay) await log(user, source, "Duplicate suppressed", ids[0]);
    const rows = (
      await query(
        "select * from public.messages where id=any($1::uuid[]) and user_id=$2 order by scheduled_at",
        [ids, user],
      )
    ).rows;
    const message = rows[0];
    if (!message)
      throw new Invalid(
        "Previously submitted campaign was removed. No new send.",
        409,
      );
    const targets =
      c.action === "send_now"
        ? (
            await query(
              "select id,app_id,app_name,status,fcm_message_id,error_message,sent_at,retry_at from public.message_targets where message_id=$1",
              [message.id],
            )
          ).rows
        : undefined;
    return Response.json(
      {
        success: true,
        replay,
        messageId: message.id,
        totalApps: c.appIds.length,
        status: message.status,
        scheduledAt: message.scheduled_at,
        message,
        messages: rows,
        targets,
      },
      { status: replay ? 200 : 201 },
    );
  } catch (e) {
    const status = e instanceof Invalid ? e.status : 500;
    const error =
      e instanceof Invalid
        ? e.message
        : "Unable to complete the request. Check History before retrying.";
    await log(user, source, "Request error", error).catch(() => {});
    return Response.json(
      { error },
      { status, headers: status === 429 ? { "Retry-After": "60" } : {} },
    );
  }
}
