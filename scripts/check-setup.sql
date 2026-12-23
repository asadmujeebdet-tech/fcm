-- Read-only. A ready installation returns zero rows.
with required(table_name,column_name) as (values
 ('firebase_apps','topic'), ('messages','analytics_label'),
 ('messages','next_run_at'),('messages','lease'),('messages','source'),
 ('message_targets','topic_snapshot'), ('message_targets','finished_at'),
 ('message_targets','attempts'),('message_targets','retry_at'),
 ('notification_templates','id'), ('campaign_requests','request_key'), ('activity_log','id'),
 ('fcm_analytics_summary','received_count'),('fcm_analytics_summary','shown_count'),
 ('fcm_analytics_summary','opened_count'),('fcm_analytics_summary','dismissed_count'),
 ('fcm_analytics_events','message_target_id'), ('fcm_analytics_events','installation_id'),
 ('fcm_analytics_events','event_timestamp'),('fcm_analytics_events','event_type')
)
select 'public.'||r.table_name||'.'||r.column_name as missing
from required r where not exists(
 select 1 from information_schema.columns c
 where c.table_schema='public' and c.table_name=r.table_name and c.column_name=r.column_name
)
union all
select f from unnest(array[
 'public.claim_scheduled_messages(integer)',
 'public.start_fcm_target(uuid,uuid,uuid)',
 'public.finish_fcm_target(uuid,uuid,uuid,integer,text,text,integer)',
 'public.finish_fcm_job(uuid,uuid)']) as functions(f)
where to_regprocedure(f) is null;
