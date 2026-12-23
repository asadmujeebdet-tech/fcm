import { randomUUID } from "node:crypto";
import { z } from "zod";
import { initializeApp, deleteApp, cert } from "firebase-admin/app";
import { getMessaging } from "firebase-admin/messaging";
import { query, withTransaction } from "@/lib/db";
import { getCurrentUserId } from "@/lib/current-user";
import { contentSchema, log } from "@/lib/campaign";
import { credentials } from "@/lib/google";
import type { FirebaseApp } from "@/types/database";
export const maxDuration = 60;
export async function POST(request: Request) {
  const user = await getCurrentUserId();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const parsed = contentSchema
    .extend({
      appId: z.string().uuid(),
      token: z
        .string()
        .trim()
        .min(20)
        .max(4096)
        .regex(/^[a-zA-Z0-9_:.-]+$/),
    })
    .safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return Response.json(
      { error: "Check app, registration token and content." },
      { status: 400 },
    );
  const { appId, token, title, body, image, link } = parsed.data;
  const project = (
    await query<FirebaseApp>(
      "select * from public.firebase_apps where id=$1 and user_id=$2 and is_active",
      [appId, user],
    )
  ).rows[0];
  if (!project)
    return Response.json({ error: "App unavailable." }, { status: 400 });
  const allowed = await withTransaction(async (db) => {
    await db.query("select pg_advisory_xact_lock(hashtextextended($1,0))", [
      user,
    ]);
    const r = await db.query(
      "select count(*) n from public.activity_log where user_id=$1 and event='Test requested' and created_at>now()-interval '1 minute'",
      [user],
    );
    if (+r.rows[0].n >= 5) return false;
    await db.query(
      "insert into public.activity_log(user_id,source,event,detail) values($1,'dashboard','Test requested',$2)",
      [user, project.name],
    );
    return true;
  });
  if (!allowed)
    return Response.json(
      { error: "Limit of five tests per minute." },
      { status: 429 },
    );
  try {
    const app = initializeApp(
      { credential: cert(credentials(project)), projectId: project.project_id },
      randomUUID(),
    );
    try {
      await getMessaging(app).send({
        token,
        notification: { title, body, ...(image ? { imageUrl: image } : {}) },
        android: { priority: "high" },
        ...(link ? { data: { deep_link: link } } : {}),
      });
    } finally {
      await deleteApp(app);
    }
  } catch (e) {
    const code = (e as { code?: string }).code;
    const invalid =
      code === "messaging/registration-token-not-registered" ||
      code === "messaging/invalid-registration-token";
    await log(
      user,
      "dashboard",
      "Test failed",
      invalid ? "Invalid token" : "Check project credentials and device.",
    ).catch(() => {});
    return Response.json(
      {
        error: invalid
          ? "Token expired or invalid. Obtain a new token."
          : "Test failed. Check the app, credentials and token.",
      },
      { status: 422 },
    );
  }
  await log(user, "dashboard", "Test accepted", project.name).catch(() => {});
  return Response.json({ success: true });
}
