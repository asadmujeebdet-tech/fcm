// Framework-independent fetch adapter. Pass FCM message.data, not the entire message.
// Call only from a genuine device callback, after checking analytics consent.
export async function reportEvent({
  endpoint,
  data,
  event,
  installationId,
  occurredAt = new Date(),
  send = fetch,
}) {
  if (!/^https:\/\/[^/]+\/api\/analytics\/fcm\/event$/.test(endpoint))
    throw Error("Use your HTTPS device endpoint");
  if (!["received", "shown", "opened", "dismissed"].includes(event))
    throw Error("Unknown event");
  if (!data?.analytics_label || !(data.target_id || data.analytics_target_id))
    return { skipped: true };
  if (
    typeof installationId !== "string" ||
    installationId.length < 8 ||
    installationId.length > 128
  )
    throw Error("Expected a persistent random installation ID");
  const res = await send(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "omit",
    body: JSON.stringify({
      analytics_label: data.analytics_label,
      target_id: data.target_id || data.analytics_target_id,
      installation_id: installationId,
      event,
      event_timestamp: occurredAt.toISOString(),
    }),
  });
  if (!res.ok)
    throw Object.assign(Error("Event upload failed"), { status: res.status });
  return res.json();
}
