# FCM Broadcast 2.6

Multi-app, single-owner notification dashboard. Based on `grok-firebase-native-tracking` at `a5641bc35865d663a4d6c4f0c8c735d2dbbf2e07`. Built with Next.js 15, React 19, PostgreSQL, Supabase Cron and Firebase.

## Update an existing Render deployment

For the GitHub update ZIP, extract and upload the contents at the root of the existing branch. Keep the directory structure. The update archive contains changed and new files only. The full source ZIP can be used for a complete checkout. Do not upload both archives. GitHub stores an unopened ZIP as a single file.

1. Verify your base branch and stage changes on a separate branch if Render automatically deploys commits. Back up the database. Keep your existing Render environment variables including DATABASE_URL, DATABASE_CA_PEM and ENCRYPTION_SECRET_KEY.
2. Run [scripts/check-setup.sql](scripts/check-setup.sql) in Supabase SQL Editor. This read-only check should return zero missing entries. **If 2.5 is already installed and the check passes, skip the database and worker upgrade below.** There is no new migration in 2.6. If the campaigns migration was missed, use the original migration and worker from the full source or your existing branch. Do not re-run the base schema on a live installation. If tracking tables or other prerequisites are missing, reconcile your existing schema first.
3. Deploy the updated code to the Render web service with Node 22.18+ or Node 24, build command `npm ci && npm run build` and start command `npx next start -p $PORT`. No extra runtime package is needed. Check which branch Render follows.
4. Sign in and check Settings → Test connection, Overview, Campaigns and one existing campaign. Verify templates and scheduled notifications before sending. If anything fails, revert the code commit and investigate before resuming sends. Do not resend queued campaigns during a rollback.
5. Read [TRACKING.md](TRACKING.md) before interpreting results. Device events, Firebase delivery and label-filtered GA4 events are separate. No live sends, private keys or database snapshots are bundled.

## One-time upgrade from an older tracking installation

1. Extract the ZIP. The root contains `package.json`, `app/` and `supabase/`. Upload the **contents** to the target branch or copy them into your local checkout, review the diff, commit and push. Uploading the unopened ZIP stores an archive. GitHub will not unpack it. The package excludes dependencies, build output and Supabase CLI project state. If the branch already tracks `supabase/.temp`, remove those cached files separately with `git rm -r --cached --ignore-unmatch supabase/.temp` in your checkout.
2. Back up the database, keep the original encryption key, pause scheduled processing and wait for in-progress sends to finish. If GitHub automatically publishes your web app, stage the changes on a separate branch until the database and worker are ready.
3. For an existing installation with `firebase_apps.topic`, `messages.analytics_label` and the tracking tables, run **`supabase/migrations/20261223090000_campaigns.sql`** in the Supabase SQL Editor. The migration installs queue functions, templates, request keys and audit logging. It restricts direct client access to apps and campaigns. Dashboard access uses the server database connection. Check any separate clients before upgrading. Do not replay all historical migrations.
4. From the extracted project, use the Supabase CLI to deploy the worker and its shared module. Confirm the project reference before deploying.

```sh
supabase functions deploy process-scheduled-fcm --project-ref YOUR_PROJECT_REF
```

5. Deploy the web app with Node 22.18+ or Node 24. Verify environment variables below, then resume the one-minute Cron schedule. Existing Vault secrets can stay in place. The new `cron-setup.sql` sets a 95-second HTTP timeout. For an existing job, run only the section starting with `select cron.unschedule` to update it after checking the Vault entries.
6. n8n starts **disabled**. Set up network restrictions below before enabling the webhook. Validate with a dry run from the n8n host.
7. Before a broadcast, test one registered device on a staging project and schedule a staging topic. Verify the worker log, Campaigns and actual receipt. A campaign may be accepted with no subscribers. A restored or rolled-back deployment must keep Cron paused until you reconcile queued messages to prevent unintended repeats.

## Fresh Supabase installation

Run `supabase/schema.sql`, then enable `pg_cron` and `pg_net` in Supabase and run `supabase/migrations/20261223090000_campaigns.sql`. For public notification image uploads also run `supabase/migrations/20260930_notification_image_storage.sql` once. The other migrations describe older installations.

Set the server environment and worker secrets. Deploy the worker as above. Edit a **private copy** of `supabase/cron-setup.sql` with your project reference and a long random secret matching `FCM_CRON_SECRET`. Execute that copy in SQL Editor. The SQL stores the scheduled request URL and secret in Vault. The worker validates its bearer secret directly. Keep the secret out of source control.

## Configuration

| Web server variable | Purpose |
| --- | --- |
| `EMAIL`, `PASSWORD` | Single dashboard login. Use a long random password. Rotating it invalidates sessions. |
| `DATABASE_URL` | PostgreSQL connection for the server role with access to the public schema and queue functions. Use the Supabase session or transaction pooler as appropriate. |
| `DATABASE_CA_PEM` | Trusted database CA if the server certificate needs it. Remote TLS verification is enabled. Use PEM with real newlines or escaped `\n`. |
| `ENCRYPTION_SECRET_KEY` | Existing 64-hex-character AES-256-GCM key. The worker must use exactly the same key. |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Server-side image uploads. Uploaded images are public. |
| `NEXT_PUBLIC_EMAIL` | Optional visible login prefill. Never expose passwords, keys or service accounts through public variables. |
| `CRON_SECRET` | Optional separate bearer secret for the alternative server cron route. Leave unset when using only Supabase Cron. |

The Supabase function needs `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `ENCRYPTION_SECRET_KEY` and `FCM_CRON_SECRET`. Supabase normally supplies its URL and service key. The worker also recognizes the older `CRON_SECRET` name first. Avoid conflicting values.

For a fresh installation generate two independent secrets, one for encryption and one for Cron, by running this command twice. Store them in separate secret manager entries. Never rotate an existing encryption key without migrating encrypted app credentials.

```sh
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Use the Apps page to add Firebase credentials and a subscribed topic. The service account needs permission to send through FCM HTTP v1. Its JSON is encrypted in PostgreSQL. Keep deployed apps on HTTPS. Limit access to the dashboard and login endpoint at the hosting firewall. Restrict request size and rate at the network edge.

## Local development and verification

```sh
npm ci
npm test
npm run build
npm start
```

For development, place local settings in `.env.local` and run `npm run dev`. The production build can run without real credentials. Runtime operations need the database and server environment. Run `tests/queue.sql` only in a **disposable** initialized PostgreSQL database with no active jobs. Its fixtures run in a rolled-back transaction.

## Compose and delivery

- Select active apps and check their topics. The preview uses the first selected app. Android and iOS layouts are illustrative. A device test uses Firebase Admin SDK and one registration token. It sends immediately, even if the campaign is scheduled. The tool never stores a token list. It clears the test token after use, including invalid tokens.
- Save templates by name. Replacing one requires confirmation. Duplicate a campaign from its report to copy its content and currently active apps. Review the topics again. Scheduling and idempotency keys are reset.
- HTTPS image URLs and app links are validated. The 2,048-byte topic check includes the serialized payload. A deep link travels as `data.deep_link` and opens only if the receiving app already handles it. Platform-specific image presentation can require existing mobile support.
- Scheduling defaults to Asia/Karachi. Each occurrence stores an absolute instant and the chosen time zone. Daily, weekly and monthly schedules preserve local wall time. Skipped dates such as February 31 are omitted. Ambiguous or nonexistent daylight saving times are rejected. Cancel individual pending occurrences in Campaigns. Canceling a retry cannot retract accepted requests.
- Limits per submission are 100 apps, 366 times and 1,000 app/time combinations. New campaign submissions share a per-owner rolling limit of 10 requests and 1,000 combinations per minute. Tests have a separate five-per-minute limit.
- Topic sends use HTTP v1 for both the web app and Edge worker. PostgreSQL leases and row locks coordinate workers. The web handler attempts immediate sends and returns remaining work to the queue. Cron processes due work every minute. Disabled or removed apps fail without sending. App removal retains past target results.
- HTTP 429, 500 and 503 are eligible for up to three total attempts with backoff, jitter and Retry-After. A worker that stops responding can be reclaimed after ten minutes. Interrupted attempts and transport timeouts are recorded as failures with unknown outcomes. Check Firebase before manually duplicating them. No sender can guarantee exactly-once device delivery.

## n8n without webhook credentials

`POST /api/integrations/n8n/send` returns 403 by default. Choose one deployment mode.

- **IP allowlist**. Put a trusted reverse proxy in front of the origin. Block direct origin traffic, strip client-supplied forwarding headers and overwrite `X-Real-IP` with the verified source address. Set `N8N_TRUST_PROXY=true` and `N8N_ALLOWED_IPS` to comma-separated exact IP addresses. No CIDR or forwarded chains. Never trust a browser-provided address.
- **Private ingress**. Only when an external firewall, VPN or platform routing rule already restricts this route to n8n, set `N8N_PRIVATE_NETWORK=true`. This setting delegates all filtering to the network and bypasses the application IP check. Never use it on a publicly reachable route.

The n8n page provides a copyable URL, JSON, cURL, a validation-only webhook test and recent execution events. A browser test may receive 403 if only the n8n server is allowed. Keep the allowlist narrow. Blocked network requests are visible at the ingress. Application logs cover requests that pass the network guard.

```json
{
  "appIds": ["REPLACE_WITH_APP_UUID"],
  "title": "New update available!",
  "body": "Explore the latest improvements.",
  "action": "send_now",
  "dryRun": true
}
```

Use `Content-Type: application/json`. Set `dryRun` to false only when ready. For scheduled sends use `"action": "schedule"` with `scheduledAt` as a future ISO timestamp with offset or an array of instants. Optional fields include `imageUrl`, `deepLink` and `timeZone`. The timestamp determines delivery. Topics are taken from each app configuration.

Send a stable `Idempotency-Key` such as `campaign-{{$execution.id}}` per logical request. Retrying the same key returns the existing campaigns. Different content under the same key returns 409. Without a key the server suppresses equivalent requests for five minutes. A 201 indicates creation. Inspect `status` and per-target results for actual FCM acceptance. A 429 calls for a later retry with the same key.

## Reporting scope

Overview shows completed campaigns and one terminal result per app target. The acceptance percentage uses accepted divided by accepted plus failed. Failed includes local validation, authorization and uncertain transport outcomes. Pending sends, device tests and repeated attempts are excluded. Topic acceptance gives no device count. The overview offers 7, 14, 30 and 90 day UTC ranges. Campaigns provides search, status filters and a CSV export.

The selected Firebase project is checked automatically with its stored account. No generated metrics are used. Missing permissions, opt-in, reporting delays or insufficient traffic can leave reports empty.

- [FCM Data API](https://firebase.google.com/docs/cloud-messaging/understand-delivery) uses Firebase Management API discovery and delivery data for Android registrations. The dashboard checks up to 12 apps and the first response page per app. Delivery percentages use Google's eligible sample. Campaign views require an exact analytics label.
- [Analytics Data API](https://developers.google.com/analytics/devguides/reporting/data/v1/rest/v1beta/properties/runReport) uses Firebase analyticsDetails and read access to the linked GA4 property. Existing notification events for the past seven days are property-wide. They are never assigned to a campaign by inference.
- [BigQuery](https://cloud.google.com/bigquery/docs/reference/rest/v2/jobs/query) checks for the standard `firebase_messaging.data` export. A query runs only after confirmation, with a 100 MB billed-byte ceiling. Grant dataset read and query-job permissions if required. The report reads the latest seven UTC partitions and up to 100 event/label groups. Delivery rows require existing export support. Queries can incur charges.

The dashboard reads device reports from the existing event endpoint. New client instrumentation may be needed for device engagement metrics. The optional GA4 daily export query matches the campaign label exactly. See [TRACKING.md](TRACKING.md).

## Backups and operations

Enable managed database backups or point-in-time recovery in your hosting account. An optional `scripts/backup.sh` makes an encrypted public-schema snapshot on a trusted host. Install compatible `pg_dump`, `pg_restore` and `age`. Set `PGHOST`, `PGUSER`, `PGDATABASE`, `PGPASSFILE`, `PGSSLROOTCERT` as needed, `BACKUP_DIR` outside the checkout and `BACKUP_RECIPIENT` to an age public recipient. Run `bash scripts/backup.sh` from a daily timer. Retain protected copies off-host. No backup schedule is enabled by a GitHub upload.

The snapshot excludes Storage objects, Vault, authentication, Cron configuration and cluster roles. Back those up separately and retain the encryption key and age identity outside the database. Practice restoring into an isolated project with outbound delivery blocked. Decrypt with `age --decrypt`, restore with `pg_restore --no-owner --no-privileges`, reapply the campaign migration for grants and review pending campaigns before enabling Cron. Keep a rollback snapshot and the previous worker and web release together.
