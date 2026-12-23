import { getCurrentUserId } from "@/lib/current-user";
import { query } from "@/lib/db";
import { reports } from "@/lib/reports";
import type { FirebaseApp } from "@/types/database";
import { z } from "zod";
export const maxDuration = 40;
export async function POST(request: Request) {
  const user = await getCurrentUserId();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const input = z
    .object({
      id: z.string().uuid(),
      campaign: z.string().uuid().optional(),
      runExport: z.boolean(),
      runEvents: z.boolean().optional(),
    })
    .safeParse(await request.json().catch(() => null));
  if (!request.headers.get("content-type")?.includes("application/json"))
    return Response.json({ error: "Expected JSON." }, { status: 415 });
  if (!input.success)
    return Response.json({ error: "Select an app." }, { status: 400 });
  const { id, campaign, runExport, runEvents } = input.data;
  if (runEvents && (!campaign || runExport))
    return Response.json(
      { error: "Choose one campaign export." },
      { status: 400 },
    );
  const project = (
    await query<FirebaseApp>(
      "select * from public.firebase_apps where user_id=$1 and id=$2",
      [user, id],
    )
  ).rows[0];
  if (!project)
    return Response.json({ error: "App unavailable." }, { status: 404 });
  const label = campaign
    ? (
        await query(
          "select m.analytics_label from public.messages m join public.message_targets t on t.message_id=m.id where m.id=$1 and m.user_id=$2 and t.app_id=$3",
          [campaign, user, id],
        )
      ).rows[0]?.analytics_label
    : null;
  if (campaign && !label)
    return Response.json({ error: "Campaign unavailable." }, { status: 404 });
  try {
    return Response.json(await reports(project, label, runExport, runEvents), {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch {
    return Response.json(
      {
        error:
          "Could not check integrations. Verify project and service account access.",
      },
      { status: 502 },
    );
  }
}
