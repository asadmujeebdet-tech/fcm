import { query } from "./db";
import type { FirebaseApp } from "@/types/database";
import { accessToken } from "./google";
import {
  deliver,
  type Job,
  type Destination,
} from "@/supabase/functions/_shared/notification";

export async function dispatchMessage(job: Job, deadline = Date.now() + 22000) {
  const targets = await query<Destination & { app: FirebaseApp }>(
    `select t.id,t.app_id,t.topic_snapshot,to_jsonb(a) app from public.message_targets t
 left join public.firebase_apps a on a.id=t.app_id and a.user_id=$2
 where t.message_id=$1 and t.status='pending' and (t.retry_at is null or t.retry_at<=now()) order by t.id`,
    [job.id, job.user_id],
  );
  // Bound concurrency and hand remaining work back to the durable queue.
  for (let i = 0; i < targets.rows.length && Date.now() < deadline; i += 4) {
    await Promise.all(
      targets.rows.slice(i, i + 4).map(async (t) => {
        const args = [job.id, job.lease, t.id];
        const attempt = (
          await query("select public.start_fcm_target($1,$2,$3) as n", args)
        ).rows[0]?.n;
        if (!attempt) return;
        const result = await deliver(job, t, t.app, attempt, accessToken);
        await query("select public.finish_fcm_target($1,$2,$3,$4,$5,$6,$7)", [
          ...args,
          attempt,
          result.fcm_id,
          result.reason,
          result.delay_seconds,
        ]);
      }),
    );
  }
  await query("select public.finish_fcm_job($1,$2)", [job.id, job.lease]);
}
