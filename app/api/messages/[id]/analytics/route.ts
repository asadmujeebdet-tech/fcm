import { query } from "@/lib/db";
import { getCurrentUserId } from "@/lib/current-user";
import { trackingJoin, counters } from "@/lib/engagement-sql";
import { counts, sum, percent } from "@/lib/engagement";
import { z } from "zod";

export async function GET(
  _: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await getCurrentUserId();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success)
    return Response.json({ error: "Invalid campaign" }, { status: 400 });
  try {
    const message = (
      await query(
        "select analytics_label from public.messages where user_id=$1 and id=$2",
        [user, id],
      )
    ).rows[0];
    if (!message)
      return Response.json({ error: "Campaign not found" }, { status: 404 });
    const [targets, daily] = await Promise.all([
      query(
        `select t.id target_id,t.app_id,coalesce(f.name,t.app_name,'Removed app') app_name,f.app_icon_url,max(s.updated_at) updated_at,${counters}
 from public.message_targets t left join public.firebase_apps f on f.id=t.app_id ${trackingJoin}
 where t.message_id=$1 group by t.id,f.id order by t.created_at,t.id`,
        [id],
      ),
      query(
        `select (event_timestamp at time zone 'UTC')::date::text AS "day",
 count(*) filter(where event_type='shown')::int shown,
 count(*) filter(where event_type='opened')::int opened,
 count(*) filter(where event_type='received')::int delivered,
 count(*) filter(where event_type='dismissed')::int dismissed
 from public.fcm_analytics_events where message_id=$1 group by 1 order by 1`,
        [id],
      ),
    ]);
    const apps = targets.rows.map((r) => ({
      ...r,
      ...counts(r),
      received: Number(r.delivered),
    }));
    const t = sum(apps);
    return Response.json(
      {
        success: true,
        messageId: id,
        analyticsLabel: message.analytics_label,
        ...t,
        received: t.delivered,
        apps,
        days: daily.rows.map((r) => ({ day: r.day, ...counts(r) })),
        updatedAt: targets.rows.reduce<Date | null>(
          (d, r) =>
            r.updated_at && (!d || r.updated_at > d) ? r.updated_at : d,
          null,
        ),
        deliveryRate: null,
        showRate: percent(t.shown, t.delivered),
        openRate: percent(t.matched_open, t.shown),
        dismissRate: percent(t.matched_dismiss, t.shown),
      },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (e) {
    console.error(
      "Campaign analytics",
      e instanceof Error ? e.message : "unknown",
    );
    return Response.json(
      { error: "Could not load device reports. Check the tracking tables." },
      { status: 500 },
    );
  }
}
