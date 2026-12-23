"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { Layers, ArrowLeft, Send, BellOff } from "lucide-react";
import {
  type AppRow,
  type Totals,
  fmtNum,
  fmtPct,
  timeAgo,
} from "@/lib/analytics";

/* ------------------------------------------------------------------ shell */

export function AxPanel({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`analytics-panel w-full overflow-hidden rounded-2xl border border-ax-line bg-white text-ax-ink shadow-[0_24px_60px_-24px_rgba(0,0,0,.65)] ${className}`}
    >
      {children}
    </div>
  );
}

export function LiveBadge({ lastFetched }: { lastFetched: Date | null }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick((n) => n + 1), 5000);
    return () => clearInterval(id);
  }, []);
  return (
    <div className="flex items-center gap-2">
      <span className="inline-flex items-center gap-1.5 rounded-full border border-ax-green/20 bg-ax-greenSoft px-2.5 py-1 text-[11px] font-bold tracking-wide text-ax-green">
        <span className="relative flex h-1.5 w-1.5">
          <span className="absolute inline-flex h-full w-full animate-ping2 rounded-full bg-ax-green" />
          <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-ax-green" />
        </span>
        LIVE
      </span>
      <span className="hidden text-[11px] text-ax-soft sm:inline">
        Updated {timeAgo(lastFetched)}
      </span>
    </div>
  );
}

export function AxHeader({
  title,
  backHref,
  lastFetched,
  actions,
}: {
  title: string;
  backHref?: string;
  lastFetched: Date | null;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ax-line px-5 py-3.5 sm:px-6">
      <div className="flex min-w-0 items-center gap-3">
        {backHref && (
          <Link
            href={backHref}
            aria-label="Back"
            className="-ml-1.5 flex h-8 w-8 items-center justify-center rounded-lg text-ax-navy transition-colors hover:bg-ax-canvas"
          >
            <ArrowLeft size={17} />
          </Link>
        )}
        <h1 className="truncate text-[15px] font-semibold text-ax-navy">
          {title}
        </h1>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {actions}
        <LiveBadge lastFetched={lastFetched} />
      </div>
    </div>
  );
}

/* ----------------------------------------------------------------- pieces */

const STATS = [
  {
    key: "total",
    label: "Total requests",
    icon: Layers,
    chip: "bg-ax-blueSoft text-ax-blue",
  },
  {
    key: "sent",
    label: "FCM accepted",
    icon: Send,
    chip: "bg-ax-greenSoft text-ax-green",
  },
  {
    key: "failed",
    label: "Failed requests",
    icon: BellOff,
    chip: "bg-ax-redSoft text-ax-red",
  },
] as const;

function StatCards({ totals, loading }: { totals: Totals; loading: boolean }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
      {STATS.map(({ key, label, icon: Icon, chip }) => (
        <div
          key={key}
          className="fcm-stat rounded-xl border border-ax-line bg-white p-4 shadow-[0_1px_2px_rgba(15,27,61,.04)]"
        >
          <span
            className={`flex h-10 w-10 items-center justify-center rounded-full ${chip}`}
          >
            <Icon size={18} strokeWidth={2.2} />
          </span>
          <p className="mt-3 text-[26px] font-semibold leading-none tracking-tight text-ax-navy tabular-nums">
            {loading
              ? "—"
              : fmtNum(
                  key === "total" ? totals.sent + totals.failed : totals[key],
                )}
          </p>
          <p className="mt-1.5 text-sm text-ax-muted">{label}</p>
        </div>
      ))}
    </div>
  );
}

function Funnel({ totals, loading }: { totals: Totals; loading: boolean }) {
  const total = totals.sent + totals.failed;
  const rate = total ? (totals.sent / total) * 100 : null;
  return (
    <div className="rounded-xl border border-ax-line p-4">
      <div className="flex justify-between gap-3 text-sm font-semibold">
        <span>FCM acceptance rate</span>
        <span>{loading ? "—" : fmtPct(rate)}</span>
      </div>
      <div
        className="mt-3 flex h-3 overflow-hidden rounded-full bg-ax-canvas"
        role="img"
        aria-label={`Acceptance rate ${fmtPct(rate)}`}
      >
        {rate !== null && !loading && (
          <>
            <div
              className="bg-ax-green transition-all duration-500"
              style={{ width: `${rate}%` }}
            />
            <div className="bg-ax-red" style={{ width: `${100 - rate}%` }} />
          </>
        )}
      </div>
      <p className="mt-3 text-xs text-ax-muted">
        Each completed app target counts once. FCM acceptance does not confirm
        device delivery. Pending targets and device tests are excluded.
      </p>
    </div>
  );
}

export function AppAvatar({
  name,
  icon,
  size = 28,
}: {
  name: string;
  icon: string | null;
  size?: number;
}) {
  const style = { width: size, height: size };
  return icon ? (
    <img
      src={icon}
      alt=""
      title={name}
      style={style}
      className="shrink-0 rounded-lg object-cover ring-1 ring-ax-line"
    />
  ) : (
    <span
      title={name}
      style={style}
      className="flex shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-ax-blue to-[#3b9bff] text-[11px] font-bold text-white"
    >
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}

function PerformanceTable({
  apps,
  loading,
}: {
  apps: AppRow[];
  loading: boolean;
}) {
  const cols: Array<keyof Totals> = ["sent", "failed"];
  return (
    <div className="min-w-0 rounded-xl border border-ax-line bg-white shadow-[0_1px_2px_rgba(15,27,61,.04)]">
      <h3 className="px-4 pb-1 pt-4 text-sm font-semibold text-ax-navy">
        Performance by App
      </h3>
      <div className="overflow-x-auto">
        <table className="app-results w-full min-w-[460px] text-sm">
          <thead>
            <tr className="text-xs text-ax-soft">
              <th className="px-4 py-2.5 text-left font-medium">App</th>
              {cols.map((c) => (
                <th
                  key={c}
                  className="px-3 py-2.5 text-right font-medium capitalize"
                >
                  {c === "sent" ? "Accepted" : "Failed"}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {apps.map((a) => (
              <tr key={a.id} className="border-t border-ax-line">
                <td className="px-4 py-3">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <AppAvatar name={a.name} icon={a.icon} size={26} />
                    <span className="truncate text-[13px] font-medium text-ax-ink">
                      {a.name}
                    </span>
                  </div>
                </td>
                {cols.map((c) => (
                  <td
                    key={c}
                    className="px-3 py-3 text-right tabular-nums text-ax-ink"
                  >
                    {fmtNum(a[c])}
                  </td>
                ))}
              </tr>
            ))}
            {!apps.length && (
              <tr className="border-t border-ax-line">
                <td
                  colSpan={3}
                  className="px-4 py-8 text-center text-sm text-ax-soft"
                >
                  {loading ? "Loading…" : "No app activity yet."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ composition */

export function AnalyticsView({
  heading,
  subheading,
  aside,
  totals,
  apps,
  loading = false,
  children,
}: {
  heading: ReactNode;
  subheading?: ReactNode;
  aside?: ReactNode;
  totals: Totals;
  apps: AppRow[];
  loading?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className="px-5 pb-6 pt-5 sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="break-words text-xl font-semibold tracking-tight text-ax-navy">
            {heading}
          </h2>
          {subheading && (
            <p className="mt-1 text-sm text-ax-muted">{subheading}</p>
          )}
        </div>
        {aside}
      </div>
      <div className="mt-5">
        <StatCards totals={totals} loading={loading} />
      </div>
      <div className="mt-5">
        <Funnel totals={totals} loading={loading} />
      </div>
      <div className="mt-5 grid gap-4">
        <PerformanceTable apps={apps} loading={loading} />
      </div>
      {children}
    </div>
  );
}

/* ------------------------------------------------------------ small bits */

const PILL: Record<string, { label: string; cls: string }> = {
  draft: { label: "Draft", cls: "bg-slate-100 text-slate-600" },
  scheduled: { label: "Scheduled", cls: "bg-ax-blueSoft text-ax-blue" },
  sending: { label: "Sending", cls: "bg-ax-blueSoft text-ax-blue" },
  sent: { label: "Accepted", cls: "bg-ax-greenSoft text-ax-green" },
  partial_failure: {
    label: "Partial failure",
    cls: "bg-ax-orangeSoft text-ax-orange",
  },
  failed: { label: "Failed", cls: "bg-ax-redSoft text-ax-red" },
  canceled: { label: "Canceled", cls: "bg-slate-100 text-slate-500" },
};

export function StatusPill({ status }: { status: string }) {
  const p = PILL[status] ?? {
    label: status,
    cls: "bg-slate-100 text-slate-600",
  };
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-semibold ${p.cls}`}
    >
      {p.label}
    </span>
  );
}

export function Pagination({
  page,
  pageSize,
  total,
  onPage,
  onPageSize,
}: {
  page: number;
  pageSize: number;
  total: number;
  onPage: (p: number) => void;
  onPageSize: (n: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  const items: Array<number | "…"> = [];
  const add = (v: number | "…") => {
    if (items[items.length - 1] !== v) items.push(v);
  };
  for (let p = 1; p <= pages; p++) {
    if (p === 1 || p === pages || Math.abs(p - page) <= 1) add(p);
    else add("…");
  }
  const btn =
    "flex h-8 min-w-[32px] items-center justify-center rounded-lg border px-2 text-xs font-medium transition-colors";
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ax-line px-5 py-3 sm:px-6">
      <div className="flex items-center gap-3 text-xs text-ax-muted">
        <span>
          Showing{" "}
          <b className="font-semibold text-ax-ink">
            {from}–{to}
          </b>{" "}
          of <b className="font-semibold text-ax-ink">{fmtNum(total)}</b>
        </span>
        <label className="flex items-center gap-1.5">
          Rows
          <select
            value={pageSize}
            onChange={(e) => onPageSize(Number(e.target.value))}
            className="h-8 rounded-lg border border-ax-line bg-white px-1.5 text-xs text-ax-ink outline-none focus:border-ax-blue"
          >
            {[10, 25, 50].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
      </div>
      <nav className="flex items-center gap-1" aria-label="Pagination">
        <button
          onClick={() => onPage(page - 1)}
          disabled={page <= 1}
          className={`${btn} border-ax-line bg-white text-ax-ink hover:bg-ax-canvas disabled:cursor-not-allowed disabled:opacity-40`}
        >
          Prev
        </button>
        {items.map((it, i) =>
          it === "…" ? (
            <span key={"e" + i} className="px-1 text-xs text-ax-soft">
              …
            </span>
          ) : (
            <button
              key={it}
              onClick={() => onPage(it)}
              aria-current={it === page ? "page" : undefined}
              className={`${btn} ${it === page ? "border-ax-blue bg-ax-blue text-white" : "border-ax-line bg-white text-ax-ink hover:bg-ax-canvas"}`}
            >
              {it}
            </button>
          ),
        )}
        <button
          onClick={() => onPage(page + 1)}
          disabled={page >= pages}
          className={`${btn} border-ax-line bg-white text-ax-ink hover:bg-ax-canvas disabled:cursor-not-allowed disabled:opacity-40`}
        >
          Next
        </button>
      </nav>
    </div>
  );
}
