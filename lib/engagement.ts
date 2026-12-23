// These counters represent distinct installations per campaign target.
// Join interactions back to an impression before including them in a rate.
export type Counts = {
  sent: number;
  failed: number;
  delivered: number;
  shown: number;
  opened: number;
  dismissed: number;
  matched_open: number;
  matched_dismiss: number;
};
export const blankCounts: Counts = {
  sent: 0,
  failed: 0,
  delivered: 0,
  shown: 0,
  opened: 0,
  dismissed: 0,
  matched_open: 0,
  matched_dismiss: 0,
};
export function counts(raw: Partial<Record<keyof Counts, unknown>>): Counts {
  const out = { ...blankCounts };
  for (const k of Object.keys(out) as (keyof Counts)[])
    out[k] = Number(raw[k] ?? 0);
  return out;
}
export function sum(rows: Counts[]): Counts {
  const out = { ...blankCounts };
  for (const r of rows)
    for (const k of Object.keys(out) as (keyof Counts)[]) out[k] += r[k];
  return out;
}
export function percent(n: number, d: number) {
  return d > 0 && n >= 0 && n <= d ? Math.round((n * 10000) / d) / 100 : null;
}
export function hasReports(t: Counts) {
  return t.delivered + t.shown + t.opened + t.dismissed > 0;
}
export function metric(
  t: Counts,
  k: "shown" | "opened" | "dismissed" | "delivered",
) {
  return t[k] > 0 || (t.shown > 0 && (k === "opened" || k === "dismissed"))
    ? t[k]
    : null;
}
export type Day = Counts & { day: string };
export type Application = { id: string; name: string; icon?: string | null };
export type Summary = {
  apps: (Application & Counts)[];
  totals: Counts;
  days: Day[];
  campaigns: number;
  errors: { reason: string; n: number }[];
};
