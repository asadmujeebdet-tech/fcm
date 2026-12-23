"use client";
import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  Eye,
  MousePointerClick,
  BellOff,
  Radio,
  RefreshCw,
  ChevronRight,
  ChartSpline,
} from "lucide-react";
import {
  metric,
  percent,
  hasReports,
  type Day,
  type Counts,
  type Application,
} from "@/lib/engagement";
import type { Message } from "@/types/database";
export const num = (v: number | null) =>
  v === null ? "—" : v.toLocaleString("en-US");
export const rate = (n: number, d: number) => {
  const p = percent(n, d);
  return p === null ? "—" : p.toFixed(1) + "%";
};
export const dateText = (d: string, zone = "Asia/Karachi") =>
  new Date(d).toLocaleString("en-US", {
    timeZone: zone,
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
export function useFeed<T>(url: string, interval = 30000) {
  const [state, set] = useState<{
      url: string;
      data?: T;
      error?: string;
      at?: Date;
    }>({ url: "" }),
    [nonce, bump] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let busy = false;
    async function run() {
      if (busy) return;
      busy = true;
      try {
        const r = await fetch(url, {
          cache: "no-store",
          signal: controller.signal,
        });
        const j = await r.json().catch(() => null);
        if (!r.ok || !j)
          throw Error(
            r.status === 401
              ? "Session expired. Sign in again."
              : j?.error || "Could not load this view.",
          );
        if (!controller.signal.aborted) set({ url, data: j, at: new Date() });
      } catch (e) {
        if (!controller.signal.aborted)
          set((s) => ({
            ...(s.url === url ? s : { url }),
            error: (e as Error).message,
          }));
      } finally {
        busy = false;
      }
    }
    run();
    const timer = setInterval(() => {
      if (!document.hidden) run();
    }, interval);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [url, nonce, interval]);
  return {
    ...(state.url === url ? state : {}),
    refresh: () => bump((n) => n + 1),
  };
}
export function Notice({
  error,
  loading,
  retry,
}: {
  error?: string;
  loading?: boolean;
  retry: () => void;
}) {
  return error ? (
    <div role="alert" className="feedback">
      {error}{" "}
      {error.startsWith("Session expired") ? (
        <Link href="/login">Sign in</Link>
      ) : (
        <button onClick={retry}>Retry</button>
      )}
    </div>
  ) : loading ? (
    <div role="status" className="placeholder">
      Loading…
    </div>
  ) : null;
}
export function Header({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children?: ReactNode;
}) {
  return (
    <header className="mast">
      <div>
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      <div className="controls">{children}</div>
    </header>
  );
}
export function Sync({ at, refresh }: { at?: Date; refresh: () => void }) {
  return (
    <button
      className="quiet"
      onClick={refresh}
      title={at ? "Updated " + at.toLocaleTimeString() : "Refresh"}
      aria-label="Refresh data"
    >
      <RefreshCw size={15} />
    </button>
  );
}
export function Status({ value }: { value: string }) {
  return (
    <span className={"state " + value}>
      <i />
      {value === "partial_failure"
        ? "Partial"
        : value === "sent"
          ? "Sent"
          : value.replaceAll("_", " ")}
    </span>
  );
}
export function TrackingNote({ t }: { t: Counts }) {
  return (
    <div className="tracking-note">
      <Radio size={15} />
      <span>
        {!hasReports(t) ? (
          <>
            No device events recorded.{" "}
            <Link href="/settings">Set up tracking</Link> or check Firebase
            reports.
          </>
        ) : (
          <>
            Rates use only interactions matched to a display on the same
            installation.{" "}
            {t.opened + t.dismissed - t.matched_open - t.matched_dismiss > 0 &&
              "Some interactions have no matching display. "}
            <Link href="/settings">How tracking works</Link>
          </>
        )}
      </span>
    </div>
  );
}
export function Tiles({ t, campaigns }: { t: Counts; campaigns?: number }) {
  const items = [
    {
      label: campaigns === undefined ? "Accepted" : "Campaigns",
      value: num(campaigns ?? t.sent),
      icon: Radio,
      hint:
        campaigns === undefined
          ? num(t.failed) + " failed requests"
          : num(t.sent) + " accepted · " + num(t.failed) + " failed",
    },
    {
      label: "Impressions",
      value: num(metric(t, "shown")),
      icon: Eye,
      hint:
        metric(t, "delivered") !== null
          ? num(t.delivered) + " received"
          : "Reported displays",
    },
    {
      label: "Opens",
      value: num(metric(t, "opened")),
      icon: MousePointerClick,
      hint: rate(t.matched_open, t.shown) + " open rate",
    },
    {
      label: "Dismissals",
      value: num(metric(t, "dismissed")),
      icon: BellOff,
      hint: rate(t.matched_dismiss, t.shown) + " dismissal rate",
    },
  ];
  return (
    <div className="panel tiles">
      {items.map(({ label, value, hint, icon: Icon }) => (
        <div key={label}>
          <div className="inline">
            <Icon size={16} />
            {label}
          </div>
          <strong>{value}</strong>
          <small>{hint}</small>
        </div>
      ))}
    </div>
  );
}
const series = {
  shown: ["Impressions", "var(--accent)"],
  opened: ["Opens", "var(--blue)"],
  dismissed: ["Dismissals", "var(--amber)"],
  sent: ["Accepted", "var(--accent)"],
  failed: ["Failed", "var(--red)"],
};
type Key = keyof typeof series;
const shortDay = (d: string) =>
  new Date(d + "T00:00:00Z").toLocaleString("en-US", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
  });
export function Chart({
  days,
  events = false,
}: {
  days: Day[];
  events?: boolean;
}) {
  const tracked = days.some((d) => d.shown + d.opened + d.dismissed > 0);
  const [mode, choose] = useState(""),
    [cursor, hover] = useState<number | null>(null),
    [hidden, toggle] = useState<Key[]>([]);
  const engage = events || (mode ? mode === "Engagement" : tracked);
  const keys: Key[] = engage
    ? ["shown", "opened", "dismissed"]
    : ["sent", "failed"];
  const active = keys.filter((k) => !hidden.includes(k));
  const raw = Math.max(1, ...days.flatMap((d) => active.map((k) => d[k])));
  const unit = Math.max(1, Math.pow(10, Math.floor(Math.log10(raw / 4))));
  const max = 4 * unit * Math.ceil(raw / (4 * unit));
  const x = (i: number) =>
    days.length === 1 ? 50 : (i / Math.max(1, days.length - 1)) * 100;
  const y = (n: number) => 100 - (n / max) * 98;
  const point = cursor !== null ? days[cursor] : null;
  const hasData = days.some((d) => keys.some((k) => d[k] > 0));
  return (
    <section className="panel chart">
      <div className="between flow">
        <h2>{events ? "Engagement timeline" : "Performance"}</h2>
        {!events && (
          <div className="seg">
            {["Engagement", "Sending"].map((s) => (
              <button
                key={s}
                aria-pressed={engage === (s === "Engagement")}
                onClick={() => {
                  choose(s);
                  toggle([]);
                }}
              >
                {s}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="legend">
        {keys.map((k) => (
          <button
            key={k}
            aria-pressed={!hidden.includes(k)}
            disabled={active.length === 1 && active.includes(k)}
            onClick={() =>
              toggle(
                hidden.includes(k)
                  ? hidden.filter((x) => x !== k)
                  : [...hidden, k],
              )
            }
          >
            <i style={{ background: series[k][1] }} />
            {series[k][0]}
          </button>
        ))}
      </div>
      {!hasData ? (
        <div className="emptyChart">
          <ChartSpline size={28} />
          <b>
            {engage
              ? "Waiting for device events"
              : "No completed sends in this period"}
          </b>
          <small>
            {engage
              ? "Reported displays, opens and dismissals will appear here."
              : "Choose a wider date range or send a notification."}
          </small>
        </div>
      ) : days.length === 1 ? (
        <div className="singleDay">
          <b>{shortDay(days[0].day)}</b>
          {active.map((k) => (
            <div key={k}>
              <div className="between">
                <span>{series[k][0]}</span>
                <b>{num(days[0][k])}</b>
              </div>
              <div className="track">
                <i
                  style={{
                    width: (100 * days[0][k]) / raw + "%",
                    background: series[k][1],
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div
          className="plot"
          role="slider"
          tabIndex={0}
          aria-label="Explore chart by day"
          aria-valuemin={1}
          aria-valuemax={days.length}
          aria-valuenow={(cursor ?? 0) + 1}
          aria-valuetext={
            point
              ? [
                  point.day,
                  ...active.map((k) => series[k][0] + " " + point[k]),
                ].join(", ")
              : days[0]?.day
          }
          onPointerMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            hover(
              Math.min(
                days.length - 1,
                Math.max(
                  0,
                  Math.round(
                    ((e.clientX - r.left) / r.width) * (days.length - 1),
                  ),
                ),
              ),
            );
          }}
          onPointerLeave={() => hover(null)}
          onBlur={() => hover(null)}
          onFocus={() => hover(0)}
          onKeyDown={(e) => {
            if (["ArrowLeft", "ArrowRight"].includes(e.key)) {
              e.preventDefault();
              hover(
                Math.max(
                  0,
                  Math.min(
                    days.length - 1,
                    (cursor || 0) + (e.key === "ArrowLeft" ? -1 : 1),
                  ),
                ),
              );
            }
          }}
        >
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="gridline" style={{ top: i * 25 + "%" }}>
              <span>
                {Intl.NumberFormat("en", {
                  notation: "compact",
                  maximumFractionDigits: 1,
                }).format((max * (4 - i)) / 4)}
              </span>
            </div>
          ))}
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            {active.map((k, index) => {
              const points = days.map((d, i) => x(i) + "," + y(d[k])).join(" ");
              return (
                <g key={k}>
                  {!index && (
                    <polygon
                      points={"0,100 " + points + " 100,100"}
                      fill={series[k][1]}
                      opacity=".075"
                    />
                  )}
                  <polyline
                    points={points}
                    fill="none"
                    stroke={series[k][1]}
                    strokeWidth="2.35"
                    vectorEffect="non-scaling-stroke"
                    strokeLinejoin="round"
                  />
                </g>
              );
            })}
          </svg>
          {days.map((d, i) => (
            <div key={d.day}>
              {(i === 0 ||
                i === days.length - 1 ||
                (i % Math.ceil(days.length / 5) === 0 &&
                  i < days.length - Math.ceil(days.length / 8))) && (
                <span className="tick" style={{ left: x(i) + "%" }}>
                  {shortDay(d.day)}
                </span>
              )}
              {active.map(
                (k) =>
                  (days.length <= 14 || i === cursor) && (
                    <i
                      key={k}
                      className="dot"
                      style={{
                        left: x(i) + "%",
                        top: y(d[k]) + "%",
                        background: series[k][1],
                      }}
                    />
                  ),
              )}
            </div>
          ))}
          {point && cursor !== null && (
            <div className="cross" style={{ left: x(cursor) + "%" }}>
              <div className={"tip " + (x(cursor) > 50 ? "reverse" : "")}>
                <b>{point.day}</b>
                {active.map((k) => (
                  <div className="between" key={k}>
                    {series[k][0]} <b>{num(point[k])}</b>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
      <small>
        {events
          ? "Device event days · UTC"
          : "By campaign completion day · UTC"}
      </small>
    </section>
  );
}
export function CampaignTable({
  rows,
  empty = "No matching campaigns",
  scheduled = false,
}: {
  rows: Message[];
  empty?: string;
  scheduled?: boolean;
}) {
  if (!rows.length) return <div className="placeholder">{empty}</div>;
  return (
    <div className="scroller">
      <table className={scheduled ? "listing agenda" : "listing broadcasts"}>
        <thead>
          <tr>
            <th>Campaign</th>
            <th>Status</th>
            {scheduled ? (
              <>
                <th>Next run</th>
                <th>Time zone</th>
              </>
            ) : (
              <>
                <th>Impressions</th>
                <th>Opens</th>
                <th>Dismissals</th>
                <th>Open rate</th>
              </>
            )}
            <th aria-label="Report" />
          </tr>
        </thead>
        <tbody>
          {rows.map((m) => {
            const t = m.stats!,
              zone = m.time_zone || "Asia/Karachi";
            return (
              <tr key={m.id}>
                <td>
                  <Link href={"/history/" + m.id}>
                    <b>{m.notification_title || "Untitled broadcast"}</b>
                    <small>
                      {m.apps?.map((a) => a.name).join(", ") || "No targets"}
                      {!scheduled &&
                        " · " +
                          dateText(m.sent_at || m.created_at, zone) +
                          " " +
                          zone}
                    </small>
                  </Link>
                </td>
                <td>
                  <Status value={m.status} />
                </td>
                {scheduled ? (
                  <>
                    <td data-label="Next run">
                      {dateText(
                        m.next_run_at || m.scheduled_at || m.created_at,
                        zone,
                      )}
                    </td>
                    <td data-label="Time zone">{zone}</td>
                  </>
                ) : (
                  <>
                    <td data-label="Shown">{num(metric(t, "shown"))}</td>
                    <td data-label="Opens">{num(metric(t, "opened"))}</td>
                    <td data-label="Dismissals">
                      {num(metric(t, "dismissed"))}
                    </td>
                    <td data-label="Open rate">
                      {rate(t.matched_open, t.shown)}
                    </td>
                  </>
                )}
                <td>
                  <ChevronRight size={15} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
export function AppTable({ apps }: { apps: (Counts & Application)[] }) {
  return (
    <section className="panel">
      <div className="inset">
        <h2>Application performance</h2>
      </div>
      {!apps.length ? (
        <div className="placeholder">No applications in this view.</div>
      ) : (
        <div className="scroller">
          <table className="listing breakdown">
            <thead>
              <tr>
                {[
                  "Application",
                  "Accepted",
                  "Failed",
                  "Received",
                  "Impressions",
                  "Opens",
                  "Dismissals",
                  "Open rate",
                  "Dismissal rate",
                ].map((v) => (
                  <th key={v}>{v}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {apps.map((a) => (
                <tr key={a.id}>
                  <td>
                    <b>{a.name}</b>
                  </td>
                  <td data-label="Accepted">{num(a.sent)}</td>
                  <td data-label="Failed">{num(a.failed)}</td>
                  <td data-label="Received">{num(metric(a, "delivered"))}</td>
                  <td data-label="Shown">{num(metric(a, "shown"))}</td>
                  <td data-label="Opens">{num(metric(a, "opened"))}</td>
                  <td data-label="Dismissals">{num(metric(a, "dismissed"))}</td>
                  <td data-label="Open rate">
                    {rate(a.matched_open, a.shown)}
                  </td>
                  <td data-label="Dismissal rate">
                    {rate(a.matched_dismiss, a.shown)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
