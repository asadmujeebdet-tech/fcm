import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import { importPKCS8, SignJWT } from "npm:jose@4.15.9";

type FirebaseApp = {
  user_id: string;
  id: string;
  name: string;
  project_id: string;
  topic: string;
  service_account_encrypted: string;
  encryption_iv: string;
  encryption_tag: string;
  is_active: boolean;
};

const FCM_SCOPE = "https://www.googleapis.com/auth/firebase.messaging";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
function env(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Missing Edge Function secret: ${name}`);
  return value;
}

function base64ToBytes(value: string) {
  const binary = atob(value);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function hexToBytes(hex: string) {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function cronSecret(): string {
  const value = Deno.env.get("CRON_SECRET") ?? Deno.env.get("FCM_CRON_SECRET");
  if (!value) {
    throw new Error(
      "Missing Edge Function secret: CRON_SECRET (or FCM_CRON_SECRET)",
    );
  }
  return value;
}

async function decryptServiceAccount(app: FirebaseApp) {
  const secretHex = env("ENCRYPTION_SECRET_KEY");
  if (!/^[0-9a-fA-F]{64}$/.test(secretHex)) {
    throw new Error("ENCRYPTION_SECRET_KEY must be a 64-character hex string.");
  }

  const key = await crypto.subtle.importKey(
    "raw",
    hexToBytes(secretHex),
    { name: "AES-GCM" },
    false,
    ["decrypt"],
  );

  const ciphertext = base64ToBytes(app.service_account_encrypted);
  const tag = base64ToBytes(app.encryption_tag);
  const combined = new Uint8Array(ciphertext.length + tag.length);
  combined.set(ciphertext);
  combined.set(tag, ciphertext.length);

  const plaintext = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: base64ToBytes(app.encryption_iv), tagLength: 128 },
    key,
    combined,
  );

  return JSON.parse(new TextDecoder().decode(plaintext)) as {
    project_id: string;
    client_email: string;
    private_key: string;
  };
}

async function getAccessToken(serviceAccount: {
  client_email: string;
  private_key: string;
}) {
  const privateKey = await importPKCS8(
    serviceAccount.private_key.replace(/\\n/g, "\n"),
    "RS256",
  );

  const assertion = await new SignJWT({ scope: FCM_SCOPE })
    .setProtectedHeader({ alg: "RS256", typ: "JWT" })
    .setIssuer(serviceAccount.client_email)
    .setAudience(GOOGLE_TOKEN_URL)
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(privateKey);

  const response = await fetch(GOOGLE_TOKEN_URL, {
    signal: AbortSignal.timeout(9_000),
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });

  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.access_token) {
    throw new Error(
      data?.error_description ||
        data?.error ||
        `Unable to obtain Firebase access token (HTTP ${response.status}).`,
    );
  }

  return data.access_token as string;
}

import {
  deliver,
  type Job,
  type Destination,
} from "../_shared/notification.ts";
async function authorize(app: FirebaseApp) {
  const account = await decryptServiceAccount(app);
  if (account.project_id !== app.project_id) throw Error("Project mismatch");
  return getAccessToken(account);
}
Deno.serve(async (request) => {
  if (request.method !== "POST") {
    return Response.json({ error: "Method not allowed." }, { status: 405 });
  }

  let expectedSecret: string;
  try {
    expectedSecret = cronSecret();
  } catch (error) {
    console.error("[SCHEDULER] CONFIG_ERROR", error);
    return Response.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "Not configured.",
      },
      { status: 500 },
    );
  }

  const authorization = request.headers.get("authorization") ?? "";

  if (authorization !== `Bearer ${expectedSecret}`) {
    return Response.json({ error: "Unauthorized." }, { status: 401 });
  }

  try {
    const supabaseUrl = env("SUPABASE_URL");
    const serviceRoleKey = env("SUPABASE_SERVICE_ROLE_KEY");

    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const deadline = Date.now() + 65000;
    let processed = 0;
    while (processed < 25 && Date.now() < deadline) {
      const { data, error } = await supabaseAdmin.rpc(
        "claim_scheduled_messages",
        { p_limit: 1 },
      );
      if (error) throw error;
      const job = data?.[0] as Job | undefined;
      if (!job) break;
      const targets = await supabaseAdmin
        .from("message_targets")
        .select("id,app_id,topic_snapshot")
        .eq("message_id", job.id)
        .eq("status", "pending")
        .order("id");
      if (targets.error) throw targets.error;
      const rows = (targets.data ?? []) as Destination[];
      const ids = rows.flatMap((t) => (t.app_id ? [t.app_id] : []));
      const apps = !ids.length
        ? { data: [], error: null }
        : await supabaseAdmin
            .from("firebase_apps")
            .select("*")
            .eq("user_id", job.user_id)
            .in("id", ids);
      if (apps.error) throw apps.error;
      const projects = new Map(
        (apps.data as FirebaseApp[]).map((a) => [a.id, a]),
      );
      const lease = { mid: job.id, worker: job.lease };
      for (let i = 0; i < rows.length && Date.now() < deadline; i += 4) {
        await Promise.all(
          rows.slice(i, i + 4).map(async (t) => {
            const args = { ...lease, tid: t.id };
            const started = await supabaseAdmin.rpc("start_fcm_target", args);
            if (started.error) throw started.error;
            if (!started.data) return;
            const result = await deliver(
              job,
              t,
              projects.get(t.app_id ?? ""),
              started.data,
              authorize,
            );
            const saved = await supabaseAdmin.rpc("finish_fcm_target", {
              ...args,
              attempt: started.data,
              ...result,
            });
            if (saved.error) throw saved.error;
          }),
        );
      }
      const done = await supabaseAdmin.rpc("finish_fcm_job", lease);
      if (done.error) throw done.error;
      processed++;
    }
    return Response.json({ success: true, processed });
  } catch {
    console.error(
      "Queue processor interrupted. The lease will expire automatically.",
    );
    return Response.json({ success: false }, { status: 500 });
  }
});
