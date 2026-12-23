import { query } from "@/lib/db";
import { getCurrentUserId } from "@/lib/current-user";
import { csvCell } from "@/lib/csv";
import { trackingJoin } from "@/lib/engagement-sql";
export async function GET() {
  const user = await getCurrentUserId();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const r = await query(
    `select m.id,m.notification_title title,m.analytics_label,m.source,m.status,m.created_at,m.scheduled_at,m.time_zone,m.sent_at,
 count(*) filter(where t.status in ('sent','failed')) as completed_requests,
 count(*) filter(where t.status='sent') accepted,count(*) filter(where t.status='failed') failed,
 round(100.0*count(*) filter(where t.status='sent')/nullif(count(*) filter(where t.status in ('sent','failed')),0),2) acceptance_percent,
 nullif(sum(s.received_count),0) received, nullif(sum(s.shown_count),0) impressions,
 case when sum(s.shown_count)+sum(s.opened_count)>0 then sum(s.opened_count) end opens,
 case when sum(s.shown_count)+sum(s.dismissed_count)>0 then sum(s.dismissed_count) end dismissals,
 round(100.0*sum(paired.matched_open)/nullif(sum(s.shown_count),0),2) open_percent,
 round(100.0*sum(paired.matched_dismiss)/nullif(sum(s.shown_count),0),2) dismiss_percent
 from public.messages m left join public.message_targets t on t.message_id=m.id ${trackingJoin} where m.user_id=$1 group by m.id order by m.created_at desc`,
    [user],
  );
  return new Response(
    "\ufeff" +
      [r.fields.map((f) => f.name), ...r.rows.map((row) => Object.values(row))]
        .map((row) => row.map(csvCell).join(","))
        .join("\r\n"),
    {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="campaigns.csv"',
        "Cache-Control": "private, no-store",
      },
    },
  );
}
