import { Temporal } from "@js-temporal/polyfill";
export type Repeat = "once" | "daily" | "weekly" | "monthly";
export function schedule(
  date: string,
  time: string,
  end: string,
  repeat: Repeat,
  zone: string,
) {
  if (!date || !time || (repeat !== "once" && !end))
    return { times: [], error: "" };
  try {
    const start = Temporal.PlainDate.from(date);
    const stop = repeat === "once" ? start : Temporal.PlainDate.from(end);
    const times: string[] = [];
    if (Temporal.PlainDate.compare(stop, start) < 0)
      throw Error("End date precedes the start date.");
    for (let i = 0; ; i++) {
      const day =
        repeat === "monthly"
          ? start.add({ months: i })
          : start.add({ days: i * (repeat === "weekly" ? 7 : 1) });
      if (Temporal.PlainDate.compare(day, stop) > 0) break;
      if (repeat === "monthly" && day.day !== start.day) continue;
      if (times.length >= 366) throw Error("Choose 366 occurrences or fewer.");
      const instant = day
        .toPlainDateTime(time)
        .toZonedDateTime(zone, { disambiguation: "reject" })
        .toInstant();
      if (instant.epochMilliseconds <= Date.now())
        throw Error("Choose a future time.");
      times.push(instant.toString());
    }
    return { times, error: "" };
  } catch (e) {
    return {
      times: [],
      error:
        e instanceof RangeError
          ? "Invalid or ambiguous local time. Check daylight saving changes."
          : (e as Error).message,
    };
  }
}
