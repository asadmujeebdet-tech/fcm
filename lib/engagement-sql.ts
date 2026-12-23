// Shared by overview, history, campaign reports and CSV. The event table has
// a unique key on (message_target_id, installation_id, event_type).
export const trackingJoin = `
 left join public.fcm_analytics_summary s on s.message_target_id=t.id
 left join lateral (
   select count(*) filter(where e.event_type='opened') as matched_open,
          count(*) filter(where e.event_type='dismissed') as matched_dismiss
   from public.fcm_analytics_events e
   join public.fcm_analytics_events impression
     on impression.message_target_id=e.message_target_id and impression.installation_id=e.installation_id
     and impression.event_type='shown'
   where e.message_target_id=t.id and e.event_type in ('opened','dismissed')
     and s.shown_count>0 and (s.opened_count>0 or s.dismissed_count>0)
 ) paired on true`;
export const counters = `
 count(*) filter(where t.status='sent')::int sent,
 count(*) filter(where t.status='failed')::int failed,
 coalesce(sum(s.received_count),0)::bigint delivered,
 coalesce(sum(s.shown_count),0)::bigint shown,
 coalesce(sum(s.opened_count),0)::bigint opened,
 coalesce(sum(s.dismissed_count),0)::bigint dismissed,
 coalesce(sum(paired.matched_open),0)::bigint matched_open,
 coalesce(sum(paired.matched_dismiss),0)::bigint matched_dismiss`;
// Date filters group campaigns by completion date, falling back to creation.
export const dateKey =
  "(coalesce(m.sent_at,m.created_at) at time zone 'UTC')::date";
export const today = "(now() at time zone 'UTC')::date";
export const completed = "m.status in ('sent','failed','partial_failure')";
