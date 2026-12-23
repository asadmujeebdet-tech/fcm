-- Apply once after schema.sql or to an existing tracking installation.
begin;
alter table public.messages
 add column if not exists deep_link text,
 add column if not exists time_zone text,
 add column if not exists source text not null default 'dashboard',
 add column if not exists next_run_at timestamptz,
 add column if not exists lease uuid;
alter table public.message_targets
 add column if not exists analytics_label text,
 add column if not exists app_name text,
 add column if not exists topic_snapshot text,
 add column if not exists attempts integer not null default 0,
 add column if not exists started_at timestamptz,
 add column if not exists retry_at timestamptz,
 add column if not exists finished_at timestamptz;
update public.message_targets t set analytics_label=m.analytics_label from public.messages m
 where m.id=t.message_id and t.analytics_label is null;
-- Preserve the queued topic and the per-app history after app removal.
alter table public.message_targets alter column app_id drop not null;
alter table public.message_targets drop constraint if exists message_targets_app_id_fkey;
alter table public.message_targets add constraint message_targets_app_id_fkey
 foreign key(app_id) references public.firebase_apps(id) on delete set null;
update public.message_targets t set app_name=coalesce(t.app_name,a.name),topic_snapshot=coalesce(t.topic_snapshot,a.topic)
 from public.firebase_apps a where t.app_id=a.id and (t.app_name is null or (t.topic_snapshot is null and t.status='pending'));
create index if not exists messages_due_idx on public.messages(coalesce(next_run_at,scheduled_at)) where status='scheduled';
create index if not exists messages_history_idx on public.messages(user_id,created_at desc);
create table if not exists public.notification_templates (
 id uuid primary key default gen_random_uuid(), user_id uuid not null,
 name text not null, title text not null, body text not null, image text, link text,
 updated_at timestamptz default now(), unique(user_id,name)
);
create table if not exists public.campaign_requests (
 user_id uuid not null, source text not null, request_key text not null,
 fingerprint text not null, message_ids uuid[] not null,
 units int not null, created_at timestamptz not null default now(),
 primary key(user_id,source,request_key)
);
create index if not exists request_limit_idx on public.campaign_requests(user_id,created_at);
create table if not exists public.activity_log (
 id bigint generated always as identity primary key, user_id uuid not null,
 source text not null, event text not null, detail text, message_id uuid,
 created_at timestamptz not null default now()
);
create index if not exists activity_recent_idx on public.activity_log(user_id,created_at desc);
alter table public.notification_templates enable row level security;
alter table public.activity_log enable row level security;
alter table public.campaign_requests enable row level security;
revoke all on public.notification_templates,public.activity_log,public.campaign_requests from anon,authenticated;
-- All writes go through our server. Keep credentials out of client-side PostgREST.
revoke all on public.firebase_apps, public.messages, public.message_targets from anon,authenticated;

create or replace function public.log_fcm_change() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
declare item jsonb; origin text; description text; campaign uuid;
begin
 if tg_op='DELETE' then item:=to_jsonb(old); else item:=to_jsonb(new); end if;
 origin:=coalesce(item->>'source','dashboard');
 description:=item->>'name';
 if tg_table_name='messages' then
   if tg_op='UPDATE' and old.status=new.status then return null; end if;
   description:=concat(item->>'notification_title',' · ',item->>'status');
   campaign:=(item->>'id')::uuid;
 end if;
 insert into public.activity_log(user_id,source,event,detail,message_id)
 values ((item->>'user_id')::uuid,origin,
 (case tg_table_name when 'messages' then 'Campaign' when 'firebase_apps' then 'App' else 'Template' end)
 || (case tg_op when 'INSERT' then ' created' when 'DELETE' then ' removed' else ' updated' end),
 left(description,300),campaign);
 return null;
end $$;
drop trigger if exists campaign_audit on public.messages;
create trigger campaign_audit after insert or update of status or delete on public.messages for each row execute function public.log_fcm_change();
drop trigger if exists apps_audit on public.firebase_apps;
create trigger apps_audit after insert or update or delete on public.firebase_apps for each row execute function public.log_fcm_change();
drop trigger if exists templates_audit on public.notification_templates;
create trigger templates_audit after insert or update or delete on public.notification_templates for each row execute function public.log_fcm_change();

-- A new lease fences out workers that return after stale recovery.
create or replace function public.claim_scheduled_messages(p_limit integer default 25)
returns setof public.messages language plpgsql security definer set search_path=public,pg_temp as $$
begin
 return query
 with due as (
   select id from public.messages
   where (status='scheduled' and coalesce(next_run_at,scheduled_at)<=now())
      or (status='sending' and updated_at<now()-interval '10 minutes')
   order by coalesce(next_run_at,scheduled_at,created_at),id
   limit greatest(1,least(coalesce(p_limit,1),25)) for update skip locked
 )
 update public.messages m set status='sending',lease=gen_random_uuid(),updated_at=now()
 from due where m.id=due.id returning m.*;
end $$;

create or replace function public.start_fcm_target(mid uuid,worker uuid,tid uuid)
returns integer language plpgsql security definer set search_path=public,pg_temp as $$
declare n int;
begin
 update public.messages set updated_at=now() where id=mid and lease=worker and status='sending';
 if not found then return null; end if;
 -- If a worker died after reserving a target, the provider outcome is unknown.
 -- Do not blindly replay a potentially accepted topic fanout.
 update public.message_targets set status='failed',finished_at=now(),
   error_message='Outcome unknown after interrupted send. Verify before resending.'
   where id=tid and message_id=mid and status='pending' and started_at is not null
   and started_at<now()-interval '10 minutes';
 update public.message_targets set attempts=attempts+1,started_at=now(),retry_at=null
 where id=tid and message_id=mid and status='pending' and started_at is null
 and (retry_at is null or retry_at<=now()) returning attempts into n;
 return n;
end $$;

create or replace function public.finish_fcm_target(mid uuid,worker uuid,tid uuid,attempt integer,
 fcm_id text,reason text,delay_seconds integer)
returns boolean language plpgsql security definer set search_path=public,pg_temp as $$
declare again boolean:=delay_seconds is not null and attempt<3 and fcm_id is null;
begin
 update public.messages set updated_at=now() where id=mid and lease=worker and status='sending';
 if not found then return false; end if;
 update public.message_targets set
   status=case when fcm_id is not null then 'sent' when again then 'pending' else 'failed' end,
   started_at=null, fcm_message_id=fcm_id,error_message=left(reason,500),
   sent_at=case when fcm_id is not null then now() end,
   finished_at=case when not again then now() end,
   retry_at=case when again then now()+make_interval(secs=>greatest(60,delay_seconds)) end
 where id=tid and message_id=mid and status='pending' and attempts=attempt and started_at is not null;
 if not found then return false; end if;
 if reason is not null then
   insert into public.activity_log(user_id,source,event,detail,message_id)
   select m.user_id,m.source,case when again then 'Retry queued' else 'Target failed' end,
     concat(t.app_name,' · ',left(reason,300)),m.id from public.messages m join public.message_targets t on t.message_id=m.id
   where t.id=tid;
 end if;
 return true;
end $$;

create or replace function public.finish_fcm_job(mid uuid,worker uuid)
returns text language plpgsql security definer set search_path=public,pg_temp as $$
declare result text;
begin
 with totals as (
 select count(*) filter(where status='sent') s,count(*) filter(where status='failed') f,
 min(coalesce(retry_at,started_at+interval '10 minutes',now())) filter(where status='pending') due
 from public.message_targets where message_id=mid
 )
 update public.messages m set total_sent=s,total_failed=f,lease=null,next_run_at=due,
 status=case when due is not null then 'scheduled' when s=0 then 'failed' when f>0 then 'partial_failure' else 'sent' end,
 sent_at=case when due is null then now() end, updated_at=now()
 from totals where m.id=mid and m.lease=worker and m.status='sending' returning m.status into result;
 return result;
end $$;
revoke execute on function public.claim_scheduled_messages(integer),public.start_fcm_target(uuid,uuid,uuid),
 public.finish_fcm_target(uuid,uuid,uuid,integer,text,text,integer),public.finish_fcm_job(uuid,uuid)
 from public,anon,authenticated;
grant execute on function public.claim_scheduled_messages(integer),public.start_fcm_target(uuid,uuid,uuid),
 public.finish_fcm_target(uuid,uuid,uuid,integer,text,text,integer),public.finish_fcm_job(uuid,uuid)
 to service_role;
commit;
