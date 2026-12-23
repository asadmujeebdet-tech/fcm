# Campaign engagement

## What starts working when you deploy

The Overview and Campaigns pages read the existing Supabase tracking tables. Each campaign has a generated analytics label. Each target has its own ID. The web sender and the scheduled worker both include these identifiers in the notification data. Previously collected device events can appear as soon as you deploy. No backfill can reconstruct interactions that were never observed.

Open **Campaigns**, select a broadcast and expand **Firebase reports** to inspect provider data. In **Analytics**, the project report uses its own reporting window. Only the dashboard metrics respond to the dashboard date range.

## How the counts work

| Metric | Observation |
| --- | --- |
| Accepted | FCM accepted one request for one app topic. Audience size is unknown. |
| Received | A device reported receiving a message. |
| Impressions | The client reported a display via `shown`. It cannot tell whether a person read the notification. |
| Opens | A user opened the notification, reported via `opened`. |
| Dismissals | A user explicitly dismissed it, reported via `dismissed`. |
| Open rate | Opens with a matching impression divided by impressions. |
| Dismissal rate | Dismissals with a matching impression divided by impressions. |

The endpoint deduplicates by target, installation and event type. The same installation can count once in each separate campaign target. A late impression can match an earlier interaction. Rates stay blank without a denominator. Zero means no matching interactions reported for recorded impressions. A dash indicates that a count or rate is unavailable. A missing callback can undercount a metric. The reporting client can be incomplete or misconfigured.

The overview groups completed campaigns by UTC completion day, falling back to creation day. Its chart shows reported counts for that group, including later events. Open an individual campaign for the actual UTC days with device activity. History includes pending and canceled sends. The CSV covers all campaigns. Charts and provider data are independent. The same interaction may appear in both sources, so never add them together.

## Option 1 · Use existing Firebase reporting

1. Confirm each receiving app includes Firebase Analytics and has permission to collect analytics. Check Firebase Messaging Reports for the campaign label from the report page. Firebase can report Android background impressions and background notification opens. Android supports automatic dismissal events. Availability varies by platform, SDK, consent, delay and label limits.
2. The Analytics page can show seven days of linked Google Analytics property events. A property can include other campaigns. The per-campaign view never assigns property totals to one notification.
3. For label-specific provider events, enable the Google Analytics daily BigQuery export in the same Google Cloud project. Use the standard analytics_PROPERTYID dataset. The service account needs access to Firebase project analytics details, dataset metadata, read access to the required tables and permission to create query jobs. Enable the relevant Google APIs. Keep credentials server-side.
4. Under a campaign's Firebase reports, select one of the receiving projects and choose **Query GA4 engagement**. The button appears when the dataset is accessible. The query scans daily events tables for the last seven UTC date suffixes, including today, and matches the event parameter `label` exactly. Results count provider events by platform within the linked property. If the label is absent, no campaign match is inferred. Delivery exports use the separate firebase_messaging dataset. Each query requires confirmation, has a 100,000,000-byte billing ceiling and may incur charges. Larger scans fail closed. Intraday tables are excluded.
5. GA4 notification_receive is a receipt. It is never converted into an impression. Use Firebase Messaging Reports for supported automatic impressions. The device metrics on the dashboard need the callbacks below.

## Option 2 · Add device callbacks for the dashboard

First check whether your apps already post events. For an existing client, verify its endpoint now points to your Render deployment. The endpoint appears in Settings. The optional adapters in `mobile/` are source examples for a mobile developer. The web deployment cannot install them in existing mobile apps.

Send an HTTPS POST with a JSON body to `https://fcm-broadcast.onrender.com/api/analytics/fcm/event`. For another deployment, set the trusted origin in app configuration.

```json
{
  "analytics_label": "<analytics_label from the notification data>",
  "target_id": "<target_id from that same notification>",
  "installation_id": "<persistent random installation UUID>",
  "event": "opened",
  "event_timestamp": "2026-12-23T09:00:00.000Z"
}
```

Use the actual callback time in UTC. Keep the same identifiers across retries. The endpoint also accepts analytics_target_id and the original camelCase keys. Never use the FCM registration token, email or a hardware identifier as the installation ID. Generate an app-scoped random UUID, persist it locally and honor consent, reset and deletion choices. Do not embed server credentials in a client.

- **Android**. Adapt `mobile/BroadcastEvents.kt` to your package. Enqueue the post from the app's existing background worker. For app-rendered notifications, carry the target and label into distinct content and delete intents per target. Report an open on tap and a dismissal on an actual user delete callback. Only report a display when the app can observe it. A background notification payload can be rendered by the system without calling your service. The launcher may only receive its data after a tap. Use supported Firebase reports for those cases. The sender keeps the existing notification payload to preserve delivery.
- **iOS**. Adapt `mobile/BroadcastEvents.swift` to your notification delegate. Pass notification.request.content.userInfo. Report opens for the default response action. Explicit dismissals require a category registered with customDismissAction plus a matching category on the notification. The current sender does not assign that category. iOS cannot reliably report every system display. Do not infer display or dismissal from silence.
- **React Native**. Import `reportEvent` from `mobile/notification-events.mjs` and supply a trusted endpoint, the message data map, event, persistent installationId and original occurredAt. Use actual notification callbacks. For other frameworks use the JSON contract above.

The endpoint rejects a mismatched target and label. It is a public telemetry endpoint. Possession of a valid pair does not authenticate a device. Restrict request sizes and rate at your edge, and consider app attestation if you need stronger authenticity. Retry transient failures with bounded backoff. Do not retry invalid payloads or mismatched labels. Keep processing off the UI thread.

## Check one staging campaign

Use an isolated staging app, a private test topic and one consenting test device. The single-device test button does not create a tracked campaign. Use a real staging topic send. Observe one display and one tap. Refresh the campaign after the device has posted. Replaying an event with the same identifiers must return duplicate true and leave the count unchanged. Test dismissal with another staging notification. Never submit synthetic events to production.

## References

- [Firebase delivery and analytics labels](https://firebase.google.com/docs/cloud-messaging/understand-delivery)
- [Automatically collected Analytics events](https://support.google.com/analytics/answer/9234069)
- [GA4 export schema](https://support.google.com/analytics/answer/7029846)
- [Android background handling](https://firebase.google.com/docs/cloud-messaging/android/receive-messages)
- [Apple explicit dismissal](https://developer.apple.com/documentation/usernotifications/unnotificationdismissactionidentifier)
