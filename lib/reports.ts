import { engagementQuery } from "./ga-export";
import { accessToken } from "./google";
import type { FirebaseApp } from "@/types/database";
export type ReportRow = {
  source: string;
  scope: string;
  metric: string;
  value: string;
  label?: string;
};
type Android = { appId: string; packageName: string };
type Delivery = {
  date: { year: number; month: number; day: number };
  analyticsLabel?: string;
  data?: {
    countMessagesAccepted?: string;
    messageOutcomePercents?: { delivered?: number };
  };
};
type EventRow = {
  dimensionValues: { value: string }[];
  metricValues: { value: string }[];
};
type BQRow = { f: { v: string }[] };
const cloud = "https://www.googleapis.com/auth/cloud-platform";
export async function reports(
  app: FirebaseApp,
  label: string | null,
  runExport: boolean,
  runEvents = false,
) {
  const project = app.project_id;
  if (!/^[a-z][a-z0-9-]{3,61}[a-z0-9]$/.test(project))
    throw Error("Invalid project");
  const token = await accessToken(
    app,
    cloud + " https://www.googleapis.com/auth/analytics.readonly",
  );
  const root = "https://firebase.googleapis.com/v1beta1/projects/" + project;
  const bq = "https://bigquery.googleapis.com/bigquery/v2/projects/" + project;
  const rows: ReportRow[] = [];
  const sources: string[] = [];
  const warnings: string[] = [];
  async function read<T>(url: string, body?: unknown): Promise<T> {
    const r = await fetch(url, {
      method: body ? "POST" : "GET",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(8500),
      cache: "no-store",
    });
    if (!r.ok) throw Error("Report unavailable");
    return r.json();
  }
  async function android() {
    const data = await read<{ apps?: Android[]; nextPageToken?: string }>(
      root + "/androidApps?pageSize=100",
    );
    if (data.nextPageToken || Number(data.apps?.length) > 12)
      warnings.push("Only the first 12 Android registrations are checked.");
    await Promise.all(
      (data.apps || []).slice(0, 12).map(async (a) => {
        try {
          const url =
            "https://fcmdata.googleapis.com/v1beta1/projects/" +
            project +
            "/androidApps/" +
            encodeURIComponent(a.appId) +
            "/deliveryData?pageSize=1000";
          const d = await read<{
            androidDeliveryData?: Delivery[];
            nextPageToken?: string;
          }>(url);
          sources.push("FCM Data");
          if (d.nextPageToken)
            warnings.push(
              "Android results are limited to the first page per app.",
            );
          for (const point of d.androidDeliveryData ?? []) {
            if (label && point.analyticsLabel !== label) continue;
            const pct = point.data?.messageOutcomePercents?.delivered;
            const accepted = Number(point.data?.countMessagesAccepted);
            if (!Number.isFinite(pct) || !(accepted > 0) || !point.date)
              continue;
            const day = [point.date.year, point.date.month, point.date.day]
              .map((n) => String(n).padStart(2, "0"))
              .join("-");
            rows.push({
              source: "FCM Data",
              scope: day + " · " + a.packageName,
              metric:
                "Android delivery · " +
                accepted.toLocaleString("en-US") +
                " eligible messages",
              value: pct + "%",
              label: point.analyticsLabel,
            });
          }
        } catch {
          /* No metrics without a successful API response. */
        }
      }),
    );
  }
  async function engagement() {
    const info = await read<{ analyticsProperty?: { id: string } }>(
      root + "/analyticsDetails",
    );
    const id = info.analyticsProperty?.id;
    if (!id || !/^\d+$/.test(id)) return;
    if (label) {
      const dataset = await read<{ location: string }>(
        bq + "/datasets/analytics_" + id,
      );
      sources.push("GA4 export");
      if (!runEvents) return;
      const result = await read<{
        rows?: BQRow[];
        jobComplete: boolean;
        errors?: unknown[];
      }>(
        bq + "/queries",
        engagementQuery(project, id, label, dataset.location),
      );
      if (!result.jobComplete || result.errors?.length)
        throw Error("Incomplete query");
      if (!result.rows?.length)
        warnings.push(
          "No matching GA4 events in the last seven daily tables. Today's export may still be pending.",
        );
      for (const row of result.rows ?? []) {
        const [platform, event, value] = row.f.map((f) => f.v);
        if (/^\d+$/.test(value))
          rows.push({
            source: "GA4 export",
            scope: platform + " · 7 daily tables",
            label,
            metric: event,
            value,
          });
      }
      return;
    }
    const events = [
      "notification_receive",
      "notification_open",
      "notification_dismiss",
      "notification_foreground",
    ];
    const data = await read<{ rows?: EventRow[] }>(
      "https://analyticsdata.googleapis.com/v1beta/properties/" +
        id +
        ":runReport",
      {
        dateRanges: [{ startDate: "6daysAgo", endDate: "today" }],
        dimensions: [{ name: "eventName" }],
        metrics: [{ name: "eventCount" }],
        dimensionFilter: {
          filter: { fieldName: "eventName", inListFilter: { values: events } },
        },
      },
    );
    sources.push("Google Analytics");
    for (const row of data.rows ?? []) {
      const name = row.dimensionValues[0]?.value,
        value = row.metricValues[0]?.value;
      if (events.includes(name) && /^\d+$/.test(value))
        rows.push({
          source: "Google Analytics",
          scope: "Property " + id + " · last 7 days",
          metric: name,
          value,
        });
    }
  }
  async function bigquery() {
    const table = await read<{ location?: string }>(
      bq + "/datasets/firebase_messaging/tables/data",
    );
    sources.push("BigQuery");
    if (!runExport) return;
    const sql =
      "SELECT analytics_label,event,COUNT(*) FROM " +
      String.fromCharCode(96) +
      project +
      ".firebase_messaging.data" +
      String.fromCharCode(96) +
      " WHERE _PARTITIONTIME >= TIMESTAMP_SUB(TIMESTAMP_TRUNC(CURRENT_TIMESTAMP(),DAY),INTERVAL 6 DAY) AND event IN ('MESSAGE_ACCEPTED','MESSAGE_DELIVERED')" +
      (label ? " AND analytics_label = @campaign" : "") +
      " GROUP BY analytics_label,event ORDER BY COUNT(*) DESC LIMIT 100";
    const data = await read<{
      rows?: BQRow[];
      jobComplete: boolean;
      errors?: unknown[];
    }>(bq + "/queries", {
      query: sql,
      location: table.location,
      useLegacySql: false,
      maximumBytesBilled: "100000000",
      timeoutMs: 6000,
      ...(label
        ? {
            parameterMode: "NAMED",
            queryParameters: [
              {
                name: "campaign",
                parameterType: { type: "STRING" },
                parameterValue: { value: label },
              },
            ],
          }
        : {}),
    });
    if (!data.jobComplete || data.errors?.length) throw Error("Incomplete");
    for (const row of data.rows ?? []) {
      const [key, event, count] = row.f.map((f) => f.v);
      if ((!label || key === label) && /^\d+$/.test(count))
        rows.push({
          source: "BigQuery",
          scope: "Project · 7 UTC partitions",
          metric: event + " events",
          value: count,
          label: key,
        });
    }
  }
  const results = await Promise.allSettled([
    android(),
    engagement(),
    bigquery(),
  ]);
  if (
    runEvents &&
    (results[1].status === "rejected" || !sources.includes("GA4 export"))
  )
    warnings.push(
      "GA4 export unavailable. Check daily tables, service account permissions and the 100 MB limit.",
    );
  if (label && !sources.includes("GA4 export"))
    warnings.push(
      "Campaign engagement requires a linked GA4 BigQuery export with label data or device events.",
    );
  if (runExport && results[2].status === "rejected")
    warnings.push(
      "BigQuery unavailable. Check permissions, partitioning and the 100 MB query limit.",
    );
  return {
    rows,
    sources: [...new Set(sources)],
    warnings: [...new Set(warnings)],
  };
}
