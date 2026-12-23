"use client";
import { Header } from "@/components/Insights";
import { useTheme } from "@/components/ThemeProvider";
import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import { Sun, Moon } from "lucide-react";
export default function Page() {
  const { theme, setTheme } = useTheme();
  const [address, set] = useState(""),
    [status, check] = useState("");
  useEffect(() => {
    set(location.origin + "/api/analytics/fcm/event");
  }, []);
  async function test() {
    check("Checking…");
    try {
      const r = await api("/api/health/db");
      check(
        "Connected · " +
          r.apps +
          " applications · " +
          r.messages +
          " campaigns",
      );
    } catch (e) {
      check((e as Error).message);
    }
  }
  return (
    <div className="stack settings">
      <Header
        title="Settings"
        subtitle="Workspace preferences and tracking setup."
      />
      <section className="panel inset between flow">
        <h2>Appearance</h2>
        <div className="seg">
          <button
            aria-pressed={theme === "light"}
            onClick={() => setTheme("light")}
          >
            <Sun size={15} />
            Light
          </button>
          <button
            aria-pressed={theme === "dark"}
            onClick={() => setTheme("dark")}
          >
            <Moon size={15} />
            Dark
          </button>
        </div>
      </section>
      <section className="panel inset between flow">
        <div>
          <h2>Database</h2>
          <p role="status">
            {status || "Check the connection to your Supabase project."}
          </p>
        </div>
        <button className="quiet" onClick={test}>
          Test connection
        </button>
      </section>
      <section className="panel inset stack">
        <h2>Device tracking</h2>
        <p>
          Send device events to this HTTPS endpoint with the campaign label,
          target ID and a random installation ID. The mobile app must report
          each event. See TRACKING.md for examples.
        </p>
        <input
          className="endpoint"
          value={address}
          aria-label="Device event endpoint"
          readOnly
          onFocus={(e) => e.target.select()}
        />
        <dl>
          {[
            [
              "Accepted",
              "FCM accepted a request for one app topic. Subscriber counts are unknown.",
            ],
            [
              "Received",
              "A device reported receiving the message. This does not confirm display.",
            ],
            [
              "Impression",
              "The app reported displaying the notification. This cannot confirm that a person read it.",
            ],
            [
              "Open or dismissal",
              "The app reported an interaction. Each event type counts once per installation and target.",
            ],
            [
              "Rates",
              "Matched opens or dismissals divided by reported impressions. Unmatched interactions still count in totals. A dash means unavailable. Zero means no corresponding interactions reported for recorded impressions.",
            ],
            [
              "Firebase reports",
              "Provider events are shown separately. Campaign queries use exact labels. GA4 project totals can include other senders. BigQuery queries require confirmation and may incur charges.",
            ],
          ].map(([key, value]) => (
            <div className="issue" key={key}>
              <dt>
                <b>{key}</b>
              </dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
