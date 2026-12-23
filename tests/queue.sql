-- Disposable local database only. All fixture changes are rolled back.
begin;
do $$
declare
 owner_id uuid:=gen_random_uuid(); mid uuid:=gen_random_uuid(); t1 uuid:=gen_random_uuid(); t2 uuid:=gen_random_uuid();
 job public.messages; attempt integer; first_lease uuid;
begin
 insert into public.messages(id,user_id,status,scheduled_at,total_apps_targeted,analytics_label)
 values(mid,owner_id,'scheduled',now()-interval '10 years',2,'test-'||mid::text);
 insert into public.message_targets(id,message_id,app_name,analytics_label)
 values(t1,mid,'A','test-'||mid::text),(t2,mid,'B','test-'||mid::text);
 select * into job from public.claim_scheduled_messages(1);
 assert job.id=mid and job.lease is not null;
 first_lease:=job.lease;
 assert public.start_fcm_target(mid,first_lease,t1)=1;
 assert public.start_fcm_target(mid,first_lease,t1) is null;
 assert public.finish_fcm_target(mid,first_lease,t1,1,'accepted',null,null);
 assert public.start_fcm_target(mid,first_lease,t2)=1;
 assert public.finish_fcm_target(mid,first_lease,t2,1,null,'FCM HTTP 503',90);
 assert public.finish_fcm_job(mid,first_lease)='scheduled';
 assert (select next_run_at>=now()+interval '90 seconds' and total_sent=1 and total_failed=0 from public.messages where id=mid);
 update public.messages set next_run_at=now()-interval '10 years' where id=mid;
 update public.message_targets set retry_at=now() where id=t2;
 select * into job from public.claim_scheduled_messages(1);
 assert job.id=mid and job.lease<>first_lease;
 assert public.start_fcm_target(mid,first_lease,t2) is null;
 assert public.start_fcm_target(mid,job.lease,t1) is null;
 assert public.start_fcm_target(mid,job.lease,t2)=2;
 assert public.finish_fcm_target(mid,job.lease,t2,2,'second',null,null);
 assert public.finish_fcm_job(mid,job.lease)='sent';
 assert (select total_sent=2 and total_failed=0 and next_run_at is null from public.messages where id=mid);
end $$;
rollback;
