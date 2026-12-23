import test from "node:test";
import assert from "node:assert/strict";
import { percent, sum, counts, metric, hasReports } from "../lib/engagement.ts";
import { engagementQuery } from "../lib/ga-export.ts";
import { payload } from "../supabase/functions/_shared/notification.ts";

test("FCM acceptance is independent of receipt and impression", () => {
  const accepted = counts({ sent: "1" });
  assert.equal(hasReports(accepted), false);
  assert.equal(metric(accepted, "opened"), null);
  assert.equal(metric(counts({ ...accepted, delivered: 8 }), "shown"), null);
  assert.equal(metric(counts({ shown: 9 }), "opened"), 0);
  assert.equal(metric(counts({ opened: 1 }), "opened"), 1);
  assert.equal(percent(1, 0), null);
  assert.equal(percent(5, 4), null);
});
test("the denominator is impressions, and only matched actions enter the rate", () => {
  const combined = sum([
    counts({ shown: 2, opened: 2, matched_open: 1 }),
    counts({ shown: "4", dismissed: 2, matched_dismiss: 2 }),
  ]);
  assert.equal(combined.opened, 2);
  assert.equal(percent(combined.matched_open, combined.shown), 16.67);
  assert.equal(percent(combined.matched_dismiss, combined.shown), 33.33);
});
test("campaign GA4 query uses a bound label and a billing ceiling", () => {
  const q = engagementQuery("demo-project", "4312", "label-123", "US");
  assert.equal(q.queryParameters[0].parameterValue.value, "label-123");
  assert.equal(q.query.includes("label-123"), false);
  assert.match(q.query, /p.key='label'.*@campaign/);
  assert.match(q.query, /notification_dismiss/);
  assert.equal(q.maximumBytesBilled, "100000000");
  assert.throws(() => engagementQuery("proj", "something", "label", "US"));
  assert.throws(() => engagementQuery("bad name", "123", "label", "US"));
});
test("same campaign label in provider and device payload, unique target", () => {
  const msg = payload(
    { title: "Title", body: "Body" },
    "news",
    "msg-a",
    "target-b",
  ).message;
  assert.equal(msg.data.analytics_label, msg.fcm_options.analytics_label);
  assert.equal(msg.data.target_id, "target-b");
});

import { reportEvent } from "../mobile/notification-events.mjs";
test("adapter only submits attribution fields, without cookies or FCM token", async () => {
  const endpoint = "https://example.org/api/analytics/fcm/event";
  const input = {
    endpoint,
    data: {
      analytics_label: "label-1",
      analytics_target_id: "target-2",
      token: "ignored",
    },
    event: "dismissed",
    installationId: "install-001",
  };
  let sent;
  await reportEvent({
    ...input,
    send: async (_url, options) => {
      sent = options;
      return Response.json({ success: true });
    },
  });
  assert.equal(sent.credentials, "omit");
  const body = JSON.parse(sent.body);
  assert.equal(body.event, "dismissed");
  assert.equal(body.target_id, "target-2");
  assert.equal(body.token, undefined);
  assert.equal((await reportEvent({ ...input, data: {} })).skipped, true);
  await assert.rejects(reportEvent({ ...input, event: "delivered" }));
  await assert.rejects(
    reportEvent({
      ...input,
      endpoint: "http://example.org/api/analytics/fcm/event",
    }),
  );
});
