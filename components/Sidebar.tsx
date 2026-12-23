"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, useRef } from "react";
import {
  LayoutDashboard,
  ChartNoAxesCombined,
  Layers3,
  Clock3,
  Smartphone,
  BookOpen,
  Workflow,
  Activity,
  Settings2,
  Sun,
  Moon,
  Plus,
  Menu,
  X,
  LogOut,
} from "lucide-react";
import { useTheme } from "./ThemeProvider";

const groups = [
  [
    "Workspace",
    [
      ["/dashboard", "Overview", LayoutDashboard],
      ["/history", "Campaigns", Layers3],
      ["/scheduled", "Scheduled", Clock3],
      ["/analytics", "Analytics", ChartNoAxesCombined],
      ["/templates", "Templates", BookOpen],
    ],
  ],
  [
    "Manage",
    [
      ["/apps", "Applications", Smartphone],
      ["/n8n", "Integrations", Workflow],
      ["/activity", "Activity log", Activity],
      ["/settings", "Settings", Settings2],
    ],
  ],
] as const;
export function Sidebar({ email }: { email: string }) {
  const path = usePathname(),
    router = useRouter(),
    { theme, toggleTheme } = useTheme();
  const [open, show] = useState(false),
    menu = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    show(false);
  }, [path]);
  useEffect(() => {
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape") {
        show(false);
        menu.current?.focus();
      }
    }
    if (open) window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [open]);
  return (
    <>
      <div className="mobilebar">
        <button
          aria-label="Menu"
          aria-expanded={open}
          ref={menu}
          onClick={() => show(!open)}
        >
          <Menu size={21} />
        </button>
        <Link href="/dashboard" className="wordmark">
          <img alt="" src="/icon.svg" />
          FCM Broadcast
        </Link>
        <Link href="/compose" aria-label="New notification">
          <Plus size={21} />
        </Link>
      </div>
      {open && (
        <button
          aria-label="Close menu"
          className="veil"
          onClick={() => show(false)}
        />
      )}
      <aside className={"rail " + (open ? "reveal" : "")}>
        <div className="between">
          <Link className="wordmark" href="/dashboard">
            <img alt="" src="/icon.svg" />
            FCM Broadcast
          </Link>
          <button
            className="close-menu"
            aria-label="Close"
            onClick={() => show(false)}
          >
            <X size={17} />
          </button>
        </div>
        <Link href="/compose" className="action">
          <Plus size={17} />
          New notification
        </Link>
        {groups.map(([title, items]) => (
          <nav key={title} aria-label={title}>
            <div className="eyebrow">{title}</div>
            {items.map(([href, label, Icon]) => (
              <Link
                onClick={() => show(false)}
                key={href}
                href={href}
                aria-current={
                  path === href || path.startsWith(href + "/")
                    ? "page"
                    : undefined
                }
              >
                <Icon size={17} strokeWidth={1.8} />
                {label}
              </Link>
            ))}
          </nav>
        ))}
        <div className="foot">
          <button onClick={toggleTheme}>
            {theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}
            {theme === "dark" ? "Light" : "Dark"} mode
          </button>
          <div className="profile">
            <span>{email[0]?.toUpperCase()}</span>
            <div>
              <b>Owner</b>
              <small title={email}>{email}</small>
            </div>
            <button
              aria-label="Sign out"
              title="Sign out"
              onClick={async () => {
                const r = await fetch("/api/auth/logout", { method: "POST" });
                if (r.ok) {
                  router.replace("/login");
                  router.refresh();
                } else alert("Sign out failed. Please retry.");
              }}
            >
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
