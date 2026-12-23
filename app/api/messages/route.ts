import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/db";
import { getCurrentUserId } from "@/lib/current-user";
import { campaign } from "@/lib/campaign";
import { toTotals } from "@/lib/analytics";
export const maxDuration = 60;
export async function GET(req: NextRequest) {
  try {
    const user = await getCurrentUserId();
    if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
    const params = req.nextUrl.searchParams;
    const paged = params.has("page");
    const pageSize = Math.min(
      100,
      Math.max(1, parseInt(params.get("pageSize") ?? "10", 10) || 10),
    );
    const total = Number(
      (
        await query<{ count: string }>(
          "SELECT COUNT(*) FROM public.messages where user_id=$1",
          [user],
        )
      ).rows[0]?.count ?? 0,
    );
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const page = Math.min(
      totalPages,
      Math.max(1, parseInt(params.get("page") ?? "1", 10) || 1),
    );
    const r = await query(
      `
      SELECT m.*, a.apps, a.sent, a.failed, a.delivered, a.shown, a.opened, a.dismissed
      FROM (SELECT * FROM public.messages where user_id=$1 ORDER BY created_at DESC ${paged ? "LIMIT $2 OFFSET $3" : ""}) m
      LEFT JOIN LATERAL (
        SELECT COALESCE(jsonb_agg(DISTINCT jsonb_build_object(
                 'id',COALESCE(mt.app_id,mt.id),'name',COALESCE(fa.name,mt.app_name,'Deleted app'),'app_icon_url',fa.app_icon_url
               )) FILTER (WHERE mt.id IS NOT NULL),'[]'::jsonb) AS apps,
               COUNT(*) FILTER (WHERE mt.status='sent') AS sent,
               COUNT(*) FILTER (WHERE mt.status='failed') AS failed,
               COALESCE(SUM(s.delivered_count),0) AS delivered, COALESCE(SUM(s.shown_count),0) AS shown,
               COALESCE(SUM(s.opened_count),0) AS opened, COALESCE(SUM(s.dismissed_count),0) AS dismissed
        FROM public.message_targets mt
        LEFT JOIN public.firebase_apps fa ON fa.id=mt.app_id
        LEFT JOIN public.fcm_analytics_summary s ON s.message_target_id=mt.id
        WHERE mt.message_id=m.id
      ) a ON true
      ORDER BY m.created_at DESC
    `,
      paged ? [user, pageSize, (page - 1) * pageSize] : [user],
    );
    const messages = r.rows.map(
      ({ sent, failed, delivered, shown, opened, dismissed, ...message }) => ({
        ...message,
        stats: toTotals({ sent, failed, delivered, shown, opened, dismissed }),
      }),
    );
    return NextResponse.json({ messages, page, pageSize, total, totalPages });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Database error" },
      { status: 500 },
    );
  }
}

export async function POST(req: NextRequest) {
  const user = await getCurrentUserId();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
  return campaign(req, user, "dashboard");
}
