import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { AUTH_COOKIE, isValidAuthToken } from "@/lib/auth";
import { Sidebar } from "@/components/Sidebar";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const token = (await cookies()).get(AUTH_COOKIE)?.value;
  if (!(await isValidAuthToken(token))) redirect("/login");
  const email = process.env.NEXT_PUBLIC_EMAIL ?? process.env.EMAIL ?? "";
  return (
    <div className="workspace">
      <Sidebar email={email} />
      <main className="desk">
        <div className="content">{children}</div>
      </main>
    </div>
  );
}
