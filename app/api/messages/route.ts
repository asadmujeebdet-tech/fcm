import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { getCurrentUserId } from "@/lib/current-user";
import { campaign } from "@/lib/campaign";
import { counts } from "@/lib/engagement";
import { trackingJoin, today, completed, dateKey } from "@/lib/engagement-sql";
import { z } from "zod";
export const maxDuration = 60;
export async function GET(req: NextRequest) {
  try {
    const user = await getCurrentUserId();
    if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
    const p = req.nextUrl.searchParams;
    const size = Math.min(
      100,
      Math.max(1, parseInt(p.get("pageSize") || "10") || 10),
    );
    const app = p.get("app") || null,
      status = p.get("status") || null,
      search = (p.get("q") || "").trim().slice(0, 150),
      days = Number(p.get("days") || 0);
    if (
      (app && !z.string().uuid().safeParse(app).success) ||
      ![0, 7, 14, 30, 90].includes(days)
    )
      return Response.json({ error: "Invalid filter" }, { status: 400 });
    const args = [user, app, status, search, days];
    const filter = `m.user_id=$1 and ($2::uuid is null or exists(select 1 from public.message_targets x where x.message_id=m.id and x.app_id=$2))
 and ($3::text is null or m.status=$3)
 and ($4::text='' or strpos(lower(concat_ws(' ',m.notification_title,m.notification_body)),lower($4))>0)
 and ($5::int=0 or (${completed} and ${dateKey} between ${today}-($5::int-1) and ${today}))`;
    const total = (
      await query(
        `select count(*)::int n from public.messages m where ${filter}`,
        args,
      )
    ).rows[0].n;
    const totalPages = Math.max(1, Math.ceil(total / size));
    const page = Math.min(
      totalPages,
      Math.max(1, parseInt(p.get("page") || "1") || 1),
    );
    const sort =
      status === "scheduled"
        ? "coalesce(m.next_run_at,m.scheduled_at) asc nulls last,m.id"
        : "coalesce(m.sent_at,m.created_at) desc,m.id";
    const paged = p.has("page");
    const result = await query(
      `select m.*,a.apps,a.stats from
 (select * from public.messages m where ${filter} order by ${sort} ${paged ? "limit $6 offset $7" : ""}) m
 cross join lateral (
 select coalesce(jsonb_agg(jsonb_build_object('id',coalesce(t.app_id,t.id),'name',coalesce(f.name,t.app_name,'Removed app'),'app_icon_url',f.app_icon_url) order by f.name),'[]'::jsonb) apps,
 jsonb_build_object('sent',count(*) filter(where t.status='sent'),'failed',count(*) filter(where t.status='failed'),
 'delivered',sum(s.received_count),'shown',sum(s.shown_count),'opened',sum(s.opened_count),'dismissed',sum(s.dismissed_count),
 'matched_open',sum(paired.matched_open),'matched_dismiss',sum(paired.matched_dismiss)) stats
 from public.message_targets t left join public.firebase_apps f on f.id=t.app_id ${trackingJoin}
 where t.message_id=m.id and ($2::uuid is null or t.app_id=$2)
 ) a order by ${sort}`,
      paged ? [...args, size, (page - 1) * size] : args,
    );
    return Response.json(
      {
        messages: result.rows.map((m) => ({ ...m, stats: counts(m.stats) })),
        page,
        pageSize: size,
        total,
        totalPages,
      },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (e) {
    console.error("History query", e instanceof Error ? e.message : "unknown");
    return Response.json(
      { error: "Unable to load campaigns. Check database migrations." },
      { status: 500 },
    );
  }
}
export async function POST(req: NextRequest) {
  const user = await getCurrentUserId();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
  return campaign(req, user, "dashboard");
}
