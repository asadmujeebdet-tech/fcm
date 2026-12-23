"use client";
import { useEffect, useState } from "react";
import type { ReportRow } from "@/lib/reports";
import { api } from "@/lib/client";
type Data = { rows: ReportRow[]; sources: string[]; warnings: string[] };
export function Native({
  apps,
  campaign,
}: {
  apps: { id: string; name: string }[];
  campaign?: string;
}) {
  const [app, choose] = useState(""),
    [data, set] = useState<Data | null>(null),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  const id = app || apps[0]?.id;
  useEffect(() => {
    if (!id) return;
    let active = true;
    wait(true);
    set(null);
    fail("");
    api("/api/analytics/native", "POST", { id, campaign, runExport: false })
      .then((d) => {
        if (active) set(d);
      })
      .catch((e) => {
        if (active) fail(e.message);
      })
      .finally(() => {
        if (active) wait(false);
      });
    return () => {
      active = false;
    };
  }, [id, campaign]);
  if (!id) return null;
  async function bigquery(events = false) {
    if (
      !confirm(
        "Run a BigQuery report? This query may incur charges for up to 100 MB billed.",
      )
    )
      return;
    wait(true);
    fail("");
    try {
      set(
        await api("/api/analytics/native", "POST", {
          id,
          campaign,
          runExport: !events,
          runEvents: events,
        }),
      );
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <section className="studio panel native space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2>Firebase reports</h2>
        <div className="max-w-full">
          <select
            aria-label="Firebase project"
            disabled={busy}
            onChange={(e) => choose(e.target.value)}
            value={id}
          >
            {apps.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </div>
      </div>
      <p>
        {campaign
          ? "Exact campaign label only. GA4 counts events across the linked property. Receipt does not confirm display. Each query replaces the previous provider results."
          : "Project and linked Analytics property totals can include other senders."}{" "}
        Android delivery covers eligible messages only. Provider reporting may
        be delayed.
      </p>
      {busy ? (
        <p>Checking integrations…</p>
      ) : error ? (
        <p className="bad">{error}</p>
      ) : (
        data && (
          <>
            <p>
              {data.sources.length
                ? "Detected · " + data.sources.join(" · ")
                : "No accessible reporting sources found."}
            </p>
            {data.sources.includes("BigQuery") && (
              <button className="tool" onClick={() => bigquery()}>
                Query FCM delivery · 7 days
              </button>
            )}
            {campaign && data.sources.includes("GA4 export") && (
              <button className="tool" onClick={() => bigquery(true)}>
                Query GA4 engagement · 7 days
              </button>
            )}
            {data.warnings.map((w) => (
              <p key={w}>{w}</p>
            ))}
            {data.rows.length > 0 ? (
              <div className="max-h-72 overflow-auto">
                {data.rows.map((r, i) => (
                  <div key={i} className="line border-t border-ax-line py-3">
                    <div className="min-w-0 break-words">
                      <strong>{r.metric}</strong>
                      <p>
                        {r.source} · {r.scope}
                        {r.label ? " · " + r.label : ""}
                      </p>
                    </div>
                    <b>{r.value}</b>
                  </div>
                ))}
              </div>
            ) : (
              !!data.sources.length && <p>No matching metrics returned.</p>
            )}
          </>
        )
      )}
    </section>
  );
}
