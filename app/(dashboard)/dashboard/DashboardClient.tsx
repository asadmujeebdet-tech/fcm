"use client";
import Link from "next/link";
import { useState } from "react";
import { ArrowRight, CalendarClock, ArrowUpRight } from "lucide-react";
import { Native } from "@/components/analytics/Native";
import {
  Chart,
  Header,
  Tiles,
  TrackingNote,
  CampaignTable,
  AppTable,
  Notice,
  Sync,
  useFeed,
} from "@/components/Insights";
import type { Summary } from "@/lib/engagement";
import type { Message } from "@/types/database";

function Queue({ app }: { app: string }) {
  const q = useFeed<{ messages: Message[] }>(
    "/api/messages?page=1&pageSize=3&status=scheduled&app=" + app,
  );
  return (
    <section className="panel queue">
      <div className="between">
        <h2>Up next</h2>
        <Link href="/scheduled" aria-label="Open schedule">
          <ArrowUpRight size={17} />
        </Link>
      </div>
      <Notice error={q.error} loading={!q.data} retry={q.refresh} />
      {q.data?.messages.map((m) => {
        const d = new Date(m.next_run_at || m.scheduled_at || m.created_at),
          timeZone = m.time_zone || "Asia/Karachi";
        return (
          <Link key={m.id} className="slot" href={"/history/" + m.id}>
            <span>
              {d.toLocaleString("en-US", { month: "short", timeZone })}
              <b>{d.toLocaleString("en-US", { day: "2-digit", timeZone })}</b>
            </span>
            <div>
              <b>{m.notification_title}</b>
              <small>
                {d.toLocaleTimeString("en-US", {
                  hour: "numeric",
                  minute: "2-digit",
                  timeZone,
                })}{" "}
                · {timeZone}
              </small>
            </div>
          </Link>
        );
      })}
      {q.data?.messages.length === 0 && (
        <div className="noqueue">
          <CalendarClock size={25} />
          <b>Schedule is clear</b>
          <Link href="/compose">
            Plan a notification <ArrowRight size={14} />
          </Link>
        </div>
      )}
    </section>
  );
}
function Recent({ filters }: { filters: string }) {
  const r = useFeed<{ messages: Message[] }>(
    "/api/messages?page=1&pageSize=5&" + filters,
  );
  return (
    <section className="panel">
      <div className="between inset">
        <h2>Recent campaigns</h2>
        <Link className="textlink" href="/history">
          View all <ArrowRight size={14} />
        </Link>
      </div>
      <Notice error={r.error} loading={!r.data} retry={r.refresh} />
      {r.data && (
        <CampaignTable
          rows={r.data.messages}
          empty="No completed campaigns in this period."
        />
      )}
    </section>
  );
}
export function DashboardClient({
  analytics = false,
}: {
  analytics?: boolean;
}) {
  const [days, setDays] = useState("7"),
    [app, setApp] = useState("");
  const filters = new URLSearchParams({ app, days }).toString();
  const {
    data: d,
    at,
    error,
    refresh,
  } = useFeed<Summary>("/api/analytics/overview?" + filters);
  const visible = d?.apps.filter((a) => !app || a.id === app) || [];
  const projects = visible.filter((a) => a.id !== "removed");
  return (
    <div className="stack">
      <Header
        title={analytics ? "Analytics" : "Overview"}
        subtitle={
          analytics
            ? "Compare engagement and delivery by application."
            : "Completed campaigns in the selected period."
        }
      >
        <select
          value={app}
          aria-label="Application"
          onChange={(e) => setApp(e.target.value)}
        >
          <option value="">All apps</option>
          {d?.apps
            .filter((a) => a.id !== "removed")
            .map((a) => (
              <option value={a.id} key={a.id}>
                {a.name}
              </option>
            ))}
        </select>
        <select
          aria-label="Date range"
          value={days}
          onChange={(e) => setDays(e.target.value)}
        >
          {[7, 14, 30, 90].map((n) => (
            <option value={n} key={n}>
              Last {n} days
            </option>
          ))}
        </select>
        <Sync at={at} refresh={refresh} />
      </Header>
      <Notice error={error} loading={!d} retry={refresh} />
      {d && (
        <>
          <Tiles t={d.totals} campaigns={d.campaigns} />
          <div className={analytics ? "" : "split"}>
            <Chart key={filters} days={d.days} />
            {!analytics && <Queue app={app} />}
          </div>
          {!analytics && <Recent filters={filters} />}
          <TrackingNote t={d.totals} />
          <AppTable apps={visible} />
          {d.errors.length > 0 && (
            <section className="panel inset">
              <h2>Delivery issues</h2>
              {d.errors.map((r) => (
                <div className="issue between" key={r.reason}>
                  <span>{r.reason}</span>
                  <b>{r.n}</b>
                </div>
              ))}
            </section>
          )}
          {analytics && projects.length > 0 && (
            <Native key={app} apps={projects} />
          )}
        </>
      )}
    </div>
  );
}
