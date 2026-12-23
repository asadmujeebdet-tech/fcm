"use client";
import { useEffect, useState } from "react";
import { Activity } from "@/components/Activity";
import { api } from "@/lib/client";
import { Copy } from "lucide-react";
import type { FirebaseAppPublic } from "@/types/database";
function Snippet({ title, value }: { title: string; value: string }) {
  const [text, set] = useState("Copy");
  return (
    <>
      <div className="line">
        <strong>{title}</strong>
        <button
          className="tool"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(value);
              set("Copied");
            } catch {
              set("Select manually");
            }
            setTimeout(() => set("Copy"), 2000);
          }}
        >
          <Copy size={14} />
          {text}
        </button>
      </div>
      <pre>{value}</pre>
    </>
  );
}
export default function Page() {
  const [origin, url] = useState(""),
    [apps, list] = useState<FirebaseAppPublic[]>([]),
    [app, pick] = useState(""),
    [later, toggle] = useState(false),
    [result, show] = useState(""),
    [version, refresh] = useState(0),
    [date, time] = useState("");
  useEffect(() => {
    url(location.origin);
    time(new Date(Date.now() + 86400000).toISOString());
    api("/api/apps")
      .then((d) => list(d.apps.filter((a: FirebaseAppPublic) => a.is_active)))
      .catch((e) => show(e.message));
  }, []);
  const endpoint = origin + "/api/integrations/n8n/send";
  const body = {
    appIds: [app || apps[0]?.id || "APP_UUID"],
    title: "Product news",
    body: "See what changed this week.",
    action: later ? "schedule" : "send_now",
    ...(later ? { scheduledAt: date } : {}),
    dryRun: true,
  };
  const example = JSON.stringify(body, null, 2);
  async function test() {
    try {
      await api(endpoint, "POST", body);
      show("Webhook validated. Nothing was sent.");
    } catch (e) {
      show((e as Error).message);
    } finally {
      refresh((n) => n + 1);
    }
  }
  return (
    <div className="studio">
      <header className="studio-head">
        <div>
          <h1>n8n integration</h1>
          <p>
            Use an HTTP Request node with POST and JSON. Your network controls
            access.
          </p>
        </div>
      </header>
      <div className="studio-grid">
        <section className="box space-y-4">
          <Snippet title="Endpoint" value={endpoint} />
          <label>
            Application
            <select value={app} onChange={(e) => pick(e.target.value)}>
              {apps.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </label>
          <div className="switch">
            <button aria-pressed={!later} onClick={() => toggle(false)}>
              Send now
            </button>
            <button aria-pressed={later} onClick={() => toggle(true)}>
              Schedule
            </button>
          </div>
          <Snippet title="JSON payload" value={example} />
          <p>
            Keep dryRun enabled to validate without sending. For a live run, set
            dryRun to false and supply a unique Idempotency-Key header per
            execution. Reuse it for retries.
          </p>
          <button className="primary" disabled={!apps.length} onClick={test}>
            Test webhook
          </button>
          {result && <p role="status">{result}</p>}
          <p>
            This test uses your browser’s network. Run the example from n8n to
            verify its own access.
          </p>
          <Snippet
            title="Request example"
            value={
              "curl -X POST '" +
              endpoint +
              "' -H 'Content-Type: application/json' -H 'Idempotency-Key: example-001' --data '" +
              JSON.stringify(body) +
              "'"
            }
          />
        </section>
        <Activity n8n version={version} />
      </div>
    </div>
  );
}
