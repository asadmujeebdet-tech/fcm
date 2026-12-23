import { query } from "@/lib/db";
import { contentSchema } from "@/lib/campaign";
import { getCurrentUserId } from "@/lib/current-user";
import { z } from "zod";
const schema = contentSchema.extend({ name: z.string().trim().min(1).max(80) });
const unauthorized = () =>
  Response.json({ error: "Unauthorized" }, { status: 401 });
export async function GET() {
  const user = await getCurrentUserId();
  if (!user) return unauthorized();
  return Response.json(
    (
      await query(
        "select id,name,title,body,image,link from public.notification_templates where user_id=$1 order by updated_at desc",
        [user],
      )
    ).rows,
  );
}
export async function POST(request: Request) {
  const user = await getCurrentUserId();
  if (!user) return unauthorized();
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return Response.json(
      { error: parsed.error.issues[0].message },
      { status: 400 },
    );
  const { name, title, body, image, link } = parsed.data;
  const saved = await query(
    `insert into public.notification_templates(user_id,name,title,body,image,link) values($1,$2,$3,$4,$5,$6)
 on conflict(user_id,name) do update set title=excluded.title,body=excluded.body,image=excluded.image,link=excluded.link,updated_at=now() returning id`,
    [user, name, title, body, image, link],
  );
  return Response.json(saved.rows[0]);
}
export async function DELETE(request: Request) {
  const user = await getCurrentUserId();
  if (!user) return unauthorized();
  const id = new URL(request.url).searchParams.get("id");
  if (!z.string().uuid().safeParse(id).success)
    return Response.json({ error: "Invalid template." }, { status: 400 });
  await query(
    "delete from public.notification_templates where id=$1 and user_id=$2",
    [id, user],
  );
  return Response.json({ success: true });
}
