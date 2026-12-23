"use client";
import Link from "next/link";
import { useState } from "react";
import { fmtPct, pct } from "@/lib/analytics";
type Counts = { sent: number; failed: number };
export type Detail = {
  days: (Counts & { day: string })[];
  errors: { reason: string; n: number }[];
  recent: (Counts & { id: string; title: string })[];
};
export function Trends({ days, errors, recent }: Detail) {
  const [left, L] = useState(""),
    [right, R] = useState("");
  const max = Math.max(1, ...days.map((d) => d.sent + d.failed));
  return (
    <div className="studio mt-5 space-y-4">
      <section className="rounded-xl border border-ax-line p-4">
        <div className="flex flex-wrap justify-between gap-2">
          <h2>Notification activity</h2>
          <small>Last 7 days · UTC</small>
        </div>
        <div className="mt-2 flex gap-4 text-xs">
          <span>
            <i className="inline-block h-2 w-2 rounded-full bg-ax-green" />{" "}
            Accepted
          </span>
          <span>
            <i className="inline-block h-2 w-2 rounded-full bg-ax-red" /> Failed
          </span>
        </div>
        <div className="mt-5 grid grid-cols-7 gap-1">
          {days.map((d) => (
            <div
              key={d.day}
              className="text-center text-xs"
              title={
                d.day + " · " + d.sent + " accepted · " + d.failed + " failed"
              }
            >
              <div className="flex h-32 flex-col items-center justify-end border-b border-ax-line">
                <span className="pb-1 tabular-nums">{d.sent + d.failed}</span>
                <div
                  className="w-2/5 rounded-t bg-ax-red"
                  style={{ height: (95 * d.failed) / max }}
                />
                <div
                  className="w-2/5 bg-ax-green"
                  style={{ height: (95 * d.sent) / max }}
                />
              </div>
              <small className="mt-2 block">
                {new Date(d.day + "T00:00Z").toLocaleDateString("en", {
                  weekday: "short",
                  timeZone: "UTC",
                })}
              </small>
            </div>
          ))}
        </div>
      </section>
      {recent.length > 1 && (
        <section className="rounded-xl border border-ax-line p-4">
          <h2>Compare campaigns</h2>
          <p>Choose from the latest 20 campaigns with results.</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {[left, right].map((id, i) => {
              const item = recent.find((r) => r.id === id) ?? recent[i];
              return (
                <div key={i} className="min-w-0 space-y-2">
                  <select
                    aria-label={"Campaign " + (i + 1)}
                    value={item.id}
                    onChange={(e) => (i ? R : L)(e.target.value)}
                  >
                    {recent.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.title} · {r.id.slice(0, 6)}
                      </option>
                    ))}
                  </select>
                  <Link
                    className="block text-sm font-semibold text-ax-blue"
                    href={"/history/" + item.id}
                  >
                    {fmtPct(pct(item.sent, item.sent + item.failed))} accepted
                  </Link>
                  <p>
                    {item.sent} accepted · {item.failed} failed
                  </p>
                </div>
              );
            })}
          </div>
        </section>
      )}
      {!!errors.length && (
        <section className="rounded-xl border border-ax-line p-4">
          <h2>Most frequent errors</h2>
          {errors.map((e) => (
            <div className="line mt-2" key={e.reason}>
              <p className="break-words">{e.reason}</p>
              <b>{e.n}</b>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
