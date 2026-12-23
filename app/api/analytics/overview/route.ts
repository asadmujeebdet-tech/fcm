import { getCurrentUserId } from "@/lib/current-user";
import { query } from "@/lib/db";
import { counts, sum } from "@/lib/engagement";
import {
  completed,
  counters,
  dateKey,
  today,
  trackingJoin,
} from "@/lib/engagement-sql";
import { z } from "zod";

export async function GET(req: Request) {
  const user = await getCurrentUserId();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const p = new URL(req.url).searchParams;
  const app = p.get("app") || null,
    days = Number(p.get("days") || 7);
  if (
    ![7, 14, 30, 90].includes(days) ||
    (app && !z.string().uuid().safeParse(app).success)
  )
    return Response.json({ error: "Invalid filter" }, { status: 400 });
  try {
    const args = [user, days, app];
    const scope = `from public.messages m join public.message_targets t on t.message_id=m.id
 where m.user_id=$1 and ${completed} and ${dateKey} between ${today}-($2::int-1) and ${today}
 and ($3::uuid is null or t.app_id=$3)`;
    const [registered, stats, totals, errors] = await Promise.all([
      query(
        "select id,name,app_icon_url icon from public.firebase_apps where user_id=$1 order by name",
        [user],
      ),
      query(
        `select ${dateKey}::text AS "day",coalesce(t.app_id::text,'removed') id,${counters}
 from public.messages m join public.message_targets t on t.message_id=m.id ${trackingJoin}
 where m.user_id=$1 and ${completed} and ${dateKey} between ${today}-($2::int-1) and ${today}
 and ($3::uuid is null or t.app_id=$3) group by 1,2`,
        args,
      ),
      query(
        `select count(distinct m.id)::int campaigns, ${today}::text today ${scope}`,
        args,
      ),
      query(
        `select coalesce(left(t.error_message,150),'Unspecified error') reason,count(*)::int n ${scope}
 and t.status='failed' group by 1 order by 2 desc limit 6`,
        args,
      ),
    ]);
    const grouped = stats.rows.map((r) => ({
      id: r.id,
      day: r.day,
      ...counts(r),
    }));
    const list = registered.rows.map((r) => ({
      id: r.id,
      name: r.name,
      icon: r.icon,
    }));
    if (grouped.some((r) => r.id === "removed"))
      list.push({ id: "removed", name: "Removed apps", icon: null });
    const apps = list.map((a) => ({
      ...a,
      ...sum(grouped.filter((r) => r.id === a.id)),
    }));
    const last = Date.parse(totals.rows[0].today + "T00:00:00Z");
    const series = Array.from({ length: days }, (_, i) => {
      const day = new Date(last - (days - i - 1) * 86400000)
        .toISOString()
        .slice(0, 10);
      return { day, ...sum(grouped.filter((r) => r.day === day)) };
    });
    return Response.json(
      {
        campaigns: totals.rows[0].campaigns,
        apps,
        appCount: registered.rowCount,
        days: series,
        totals: sum(grouped),
        errors: errors.rows,
      },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (e) {
    console.error(
      "Overview query failed",
      e instanceof Error ? e.message : "unknown",
    );
    return Response.json(
      {
        error:
          "Could not read campaign data. Check the campaigns migration and tracking tables in Supabase.",
      },
      { status: 500 },
    );
  }
}
