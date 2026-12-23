import { getCurrentUserId } from "@/lib/current-user";
import { query } from "@/lib/db";
import { toTotals, emptyTotals } from "@/lib/analytics";
export async function GET() {
  const user = await getCurrentUserId();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const [projects, daily, errors, recent, count] = await Promise.all([
    query(
      `select a.id,a.name,a.app_icon_url icon,count(*) filter(where t.status='sent') sent,count(*) filter(where t.status='failed') failed
 from public.firebase_apps a left join public.message_targets t on t.app_id=a.id
 where a.user_id=$1 group by a.id
 union all
 select null,'Removed apps',null,count(*) filter(where t.status='sent'),count(*) filter(where t.status='failed')
 from public.message_targets t join public.messages m on m.id=t.message_id where t.app_id is null and m.user_id=$1 having count(*)>0
 order by name`,
      [user],
    ),
    query(
      `with activity as (
 select (coalesce(t.finished_at,t.sent_at,m.sent_at,m.created_at) at time zone 'UTC')::date as "day",t.status
 from public.messages m join public.message_targets t on t.message_id=m.id
 where m.user_id=$1 and t.status in ('sent','failed'))
 select d.day::date::text as "day",count(*) filter(where a.status='sent')::int sent,count(*) filter(where a.status='failed')::int failed
 from generate_series(date_trunc('day',now() at time zone 'UTC')-interval '6 days',date_trunc('day',now() at time zone 'UTC'),interval '1 day') d(day)
 left join activity a on a.day=d.day group by d.day order by d.day`,
      [user],
    ),
    query(
      `select coalesce(left(t.error_message,150),'Unspecified error') reason,count(*)::int n
 from public.message_targets t join public.messages m on t.message_id=m.id where m.user_id=$1 and t.status='failed' group by 1 order by n desc limit 6`,
      [user],
    ),
    query(
      `select m.id,m.notification_title title,count(*) filter(where t.status='sent')::int sent,count(*) filter(where t.status='failed')::int failed
 from public.messages m join public.message_targets t on t.message_id=m.id where m.user_id=$1 and t.status in ('sent','failed')
 group by m.id order by m.created_at desc limit 20`,
      [user],
    ),
    query("select count(*)::int n from public.messages where user_id=$1", [
      user,
    ]),
  ]);
  const apps = projects.rows.map((r) => ({
    id: r.id ?? "removed",
    name: r.name,
    icon: r.icon,
    ...toTotals(r),
  }));
  const totals = apps.reduce(
    (a, t) => ({ ...a, sent: a.sent + t.sent, failed: a.failed + t.failed }),
    emptyTotals,
  );
  return Response.json({
    apps,
    totals,
    days: daily.rows,
    errors: errors.rows,
    recent: recent.rows,
    campaigns: count.rows[0].n,
    appCount: apps.filter((a) => a.id !== "removed").length,
  });
}
