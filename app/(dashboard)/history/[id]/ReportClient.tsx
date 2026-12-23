"use client";
import Link from "next/link";
import { useState } from "react";
import { ArrowLeft, Copy, Check, Bell, ChevronDown } from "lucide-react";
import type { Message, MessageTarget } from "@/types/database";
import type { Counts, Day } from "@/lib/engagement";
import { api } from "@/lib/client";
import { Native } from "@/components/analytics/Native";
import {
  Header,
  Sync,
  useFeed,
  Notice,
  Status,
  AppTable,
  TrackingNote,
  Chart,
  Tiles,
  dateText,
} from "@/components/Insights";
function Field({ label, value }: { label: string; value: string }) {
  const [done, set] = useState(false);
  return (
    <div className="copyline">
      <small>{label}</small>
      <div className="between">
        <span>{value}</span>
        <button
          aria-label={"Copy " + label}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(value);
              set(true);
              setTimeout(() => set(false), 1500);
            } catch {
              alert("Select and copy the text manually.");
            }
          }}
        >
          {done ? <Check size={15} /> : <Copy size={15} />}
        </button>
      </div>
    </div>
  );
}
export function ReportClient({ id }: { id: string }) {
  const [native, show] = useState(false),
    [error, fail] = useState("");
  const url = "/api/messages/" + encodeURIComponent(id);
  const msg = useFeed<{ message: Message; targets: MessageTarget[] }>(
    url,
    15000,
  );
  const stats = useFeed<
    Counts & {
      days: Day[];
      apps: (Counts & { target_id: string; app_name: string })[];
    }
  >(url + "/analytics", 15000);
  const m = msg.data?.message,
    targets = msg.data?.targets || [],
    t = stats.data;
  const projects = targets.flatMap((a) =>
    a.app_id && a.status === "sent"
      ? [{ id: a.app_id, name: a.app_name || "App" }]
      : [],
  );
  function refresh() {
    msg.refresh();
    stats.refresh();
    fail("");
  }
  async function cancel() {
    if (
      !confirm(
        "Cancel this occurrence and any pending sends? Accepted notifications cannot be recalled.",
      )
    )
      return;
    try {
      await api(url, "DELETE");
      refresh();
    } catch (e) {
      fail((e as Error).message);
    }
  }
  const zone = m?.time_zone || "Asia/Karachi";
  return (
    <div className="stack">
      <Link href="/history" className="textlink">
        <ArrowLeft size={15} />
        Campaigns
      </Link>
      <Notice
        error={error || msg.error || stats.error}
        loading={!m || !t}
        retry={refresh}
      />
      {m && (
        <>
          <Header
            title={m.notification_title || "Untitled broadcast"}
            subtitle={
              dateText(
                m.next_run_at || m.sent_at || m.scheduled_at || m.created_at,
                zone,
              ) +
              " · " +
              zone
            }
          >
            <Status value={m.status} />
            <Link className="quiet" href={"/compose?copy=" + id}>
              <Copy size={15} />
              Duplicate
            </Link>
            {["draft", "scheduled"].includes(m.status) && (
              <button className="quiet warn" onClick={cancel}>
                Cancel
              </button>
            )}
            <Sync at={stats.at} refresh={refresh} />
          </Header>
          {t && <Tiles t={t} />}
          <div className="split">
            {t && <Chart days={t.days} events />}
            <section className="panel inset">
              <h2>Notification</h2>
              <div className="pushcard">
                <div className="inline">
                  <Bell size={15} />
                  {targets[0]?.app_name || "Preview"}
                </div>
                <strong>{m.notification_title}</strong>
                <p>{m.notification_body}</p>
                {m.notification_image &&
                  /^https:\/\//i.test(m.notification_image) && (
                    <img
                      referrerPolicy="no-referrer"
                      src={m.notification_image}
                      alt="Notification attachment"
                    />
                  )}
              </div>
              <Field label="Analytics label" value={m.analytics_label} />
            </section>
          </div>
          {t && (
            <>
              <TrackingNote t={t} />
              <AppTable
                apps={t.apps.map((a) => ({
                  ...a,
                  name: a.app_name,
                  id: a.target_id,
                }))}
              />
            </>
          )}
          <section className="panel inset">
            <h2>Delivery details</h2>
            {targets.map((a) => (
              <div key={a.id} className="issue">
                <div className="between">
                  <b>
                    {a.app_name || "Removed app"} ·{" "}
                    {a.topic_snapshot || "No topic saved"}
                  </b>
                  <Status
                    value={
                      m.status === "canceled" && a.status === "pending"
                        ? "canceled"
                        : a.status
                    }
                  />
                </div>
                <small>
                  {a.attempts} attempts{" "}
                  {a.retry_at &&
                    m.status === "scheduled" &&
                    " · Retry after " + dateText(a.retry_at, zone) + " " + zone}
                </small>
                {a.error_message && <p className="warn">{a.error_message}</p>}
              </div>
            ))}
            <details>
              <summary>Copy message details</summary>
              {[
                ["Title", m.notification_title],
                ["Message", m.notification_body],
                ["Deep link", m.deep_link],
                ["Image", m.notification_image],
              ].map(([k, v]) => v && <Field key={k} label={k!} value={v} />)}
            </details>
          </section>
          {projects.length > 0 && (
            <>
              <button
                className="quiet self-start"
                aria-expanded={native}
                onClick={() => show(!native)}
              >
                Firebase reports <ChevronDown size={14} />
              </button>
              {native && <Native apps={projects} campaign={id} />}
            </>
          )}
        </>
      )}
    </div>
  );
}
