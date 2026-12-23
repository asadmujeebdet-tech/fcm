import { query } from "@/lib/db";
import { getCurrentUserId } from "@/lib/current-user";
import { n8nMode } from "@/lib/n8n";
export async function GET(request: Request) {
  const user = await getCurrentUserId();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const n8n = new URL(request.url).searchParams.get("source") === "n8n";
  const rows = await query(
    `select id,event,source,detail,message_id,created_at from public.activity_log where user_id=$1 and (not $2 or source='n8n') order by created_at desc,id desc limit 100`,
    [user, n8n],
  );
  return Response.json({ events: rows.rows, mode: n8nMode() });
}
