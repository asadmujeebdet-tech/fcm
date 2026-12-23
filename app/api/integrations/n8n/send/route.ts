import { allowed } from "@/lib/n8n";
import { campaign } from "@/lib/campaign";
import { getConfiguredOwnerId } from "@/lib/current-user";
export const maxDuration = 60;
export async function POST(request: Request) {
  if (!allowed(request.headers))
    return Response.json(
      { error: "Network access denied. Check n8n ingress settings." },
      { status: 403 },
    );
  const user = await getConfiguredOwnerId();
  if (!user) return Response.json({ error: "Unavailable" }, { status: 503 });
  return campaign(request, user, "n8n");
}
