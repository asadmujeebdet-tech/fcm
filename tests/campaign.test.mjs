import { test } from "node:test";
import assert from "node:assert/strict";
import { schedule } from "../lib/schedule.ts";
import { csvCell } from "../lib/csv.ts";
import { allowed } from "../lib/n8n.ts";
import {
  payload,
  deliver,
  validUrl,
  retryDelay,
  bytes,
} from "../supabase/functions/_shared/notification.ts";
test("preserves wall clock across daylight saving transitions", () => {
  assert.deepEqual(
    schedule("2030-03-09", "10:00", "2030-03-10", "daily", "America/New_York")
      .times,
    ["2030-03-09T15:00:00Z", "2030-03-10T14:00:00Z"],
  );
  assert.ok(
    schedule("2030-03-10", "02:30", "", "once", "America/New_York").error,
  );
  assert.ok(
    schedule("2030-11-03", "01:30", "", "once", "America/New_York").error,
  );
  assert.ok(schedule("2000-01-01", "10:00", "", "once", "UTC").error);
  assert.equal(
    schedule("2030-01-31", "10:00", "2030-03-31", "monthly", "Asia/Karachi")
      .times.length,
    2,
  );
});
test("validates notification links, escapes CSV formulas and quotes", () => {
  assert.equal(validUrl("http://test.com"), false);
  assert.equal(validUrl("https://test.com/a"), true);
  assert.equal(validUrl("demo://inbox", true), true);
  assert.equal(validUrl("javascript://foo", true), false);
  assert.equal(csvCell("=formula"), '"\'=formula"');
  assert.equal(csvCell('hi,"a"'), '"hi,""a"""');
});
test("network guard fails closed and requires one trusted address", () => {
  delete process.env.N8N_PRIVATE_NETWORK;
  delete process.env.N8N_TRUST_PROXY;
  process.env.N8N_ALLOWED_IPS = "192.0.2.10";
  const headers = new Headers({ "x-real-ip": "192.0.2.10" });
  assert.equal(allowed(headers), false);
  process.env.N8N_TRUST_PROXY = "true";
  assert.equal(allowed(headers), true);
  assert.equal(
    allowed(new Headers({ "x-forwarded-for": "192.0.2.10" })),
    false,
  );
  headers.set("x-real-ip", "192.0.2.10, 192.0.2.11");
  assert.equal(allowed(headers), false);
});
test("label and deep link are retained and measured in UTF-8", () => {
  const p = payload(
    { title: "🚀", body: "ok", link: "app://home" },
    "news",
    "msg-1",
    "target",
  );
  assert.equal(p.message.data.deep_link, "app://home");
  assert.equal(p.message.fcm_options.analytics_label, "msg-1");
  assert.equal(bytes(p), Buffer.byteLength(JSON.stringify(p)));
});
test("honors server delays, caps attempts and never retries an ambiguous delivery", async (t) => {
  assert.equal(retryDelay(429, 1, "600"), 600);
  assert.ok(retryDelay(503, 2, null) >= 120);
  assert.equal(retryDelay(500, 3, null), null);
  assert.equal(retryDelay(401, 1, null), null);
  const stub = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ name: "projects/test/messages/x" }),
  );
  const run = () =>
    deliver(
      { id: "sample", user_id: "owner", analytics_label: "test" },
      { id: "target", topic_snapshot: "saved" },
      {
        is_active: true,
        user_id: "owner",
        topic: "changed",
        project_id: "demo",
      },
      1,
      async () => "stub",
    );
  assert.equal((await run()).fcm_id, "projects/test/messages/x");
  assert.equal(
    JSON.parse(stub.mock.calls[0].arguments[1].body).message.topic,
    "saved",
  );
  stub.mock.mockImplementation(
    async () =>
      new Response(null, { status: 503, headers: { "retry-after": "220" } }),
  );
  assert.equal((await run()).delay_seconds, 220);
  stub.mock.mockImplementation(async () => {
    throw Error("timeout");
  });
  const result = await run();
  assert.equal(result.delay_seconds, null);
  assert.match(result.reason, /unknown/);
});
