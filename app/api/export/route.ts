import { query } from "@/lib/db";
import { getCurrentUserId } from "@/lib/current-user";
import { csvCell } from "@/lib/csv";
export async function GET() {
  const user = await getCurrentUserId();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const r = await query(
    `select m.id,m.notification_title title,m.analytics_label,m.source,m.status,m.created_at,m.scheduled_at,m.time_zone,m.sent_at,
 count(*) filter(where t.status in ('sent','failed')) as completed_requests,
 count(*) filter(where t.status='sent') accepted,count(*) filter(where t.status='failed') failed,
 round(100.0*count(*) filter(where t.status='sent')/nullif(count(*) filter(where t.status in ('sent','failed')),0),2) acceptance_percent
 from public.messages m left join public.message_targets t on t.message_id=m.id where m.user_id=$1 group by m.id order by m.created_at desc`,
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
