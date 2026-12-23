"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/client";
import { RefreshCw } from "lucide-react";
type Event = {
  id: string;
  created_at: string;
  source: string;
  event: string;
  detail: string;
  message_id: string | null;
};
export function Activity({
  n8n = false,
  version = 0,
}: {
  n8n?: boolean;
  version?: number;
}) {
  const [data, set] = useState<{ events: Event[]; mode: string } | null>(null),
    [error, fail] = useState(""),
    [only, toggle] = useState(false);
  const load = useCallback(
    () =>
      api("/api/activity" + (n8n ? "?source=n8n" : ""))
        .then((j) => {
          set(j);
          fail("");
        })
        .catch((e) => fail(e.message)),
    [n8n],
  );
  useEffect(() => {
    load();
    const i = setInterval(() => {
      if (!document.hidden) load();
    }, 20000);
    return () => clearInterval(i);
  }, [load, version]);
  const rows = data?.events.filter(
    (e) => !only || /fail|error|retry|partial/i.test(e.event + " " + e.detail),
  );
  return (
    <section className="box space-y-4">
      <div className="line">
        <h2>{n8n ? "Execution history" : "Recent activity"}</h2>
        <button className="tool" onClick={load}>
          <RefreshCw size={14} />
          Refresh
        </button>
      </div>
      {n8n && data && <p>Endpoint access · {data.mode}</p>}
      <div className="line">
        <p>Latest 100 events · local time</p>
        <label>
          <input
            type="checkbox"
            checked={only}
            onChange={(e) => toggle(e.target.checked)}
          />{" "}
          Errors only
        </label>
      </div>
      {error && <p className="bad">{error}</p>}
      {rows?.map((e) => (
        <div key={e.id} className="border-t border-border pt-3">
          <div className="flex flex-wrap justify-between gap-2">
            <strong>{e.event}</strong>
            <small>
              {e.source} · {new Date(e.created_at).toLocaleString()}
            </small>
          </div>
          {e.message_id ? (
            <Link
              className="break-words text-ax-blue"
              href={"/history/" + e.message_id}
            >
              {e.detail}
            </Link>
          ) : (
            <p className="break-words">{e.detail}</p>
          )}
        </div>
      ))}
      {rows?.length === 0 && <p>No matching events.</p>}
    </section>
  );
}
