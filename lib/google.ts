import { importPKCS8, SignJWT } from "jose";
import { decrypt } from "./encryption";
import type { FirebaseApp } from "@/types/database";
export function credentials(app: FirebaseApp) {
  const raw = JSON.parse(
    decrypt(
      app.service_account_encrypted,
      app.encryption_iv,
      app.encryption_tag,
    ),
  );
  if (raw.project_id !== app.project_id) throw Error("Project mismatch");
  return {
    projectId: app.project_id,
    privateKey: raw.private_key.replace(/\\n/g, "\n") as string,
    clientEmail: raw.client_email as string,
  };
}
export async function accessToken(
  app: FirebaseApp,
  scope = "https://www.googleapis.com/auth/firebase.messaging",
) {
  const { privateKey, clientEmail } = credentials(app);
  const url = "https://oauth2.googleapis.com/token";
  const assertion = await new SignJWT({ scope })
    .setProtectedHeader({ alg: "RS256", typ: "JWT" })
    .setIssuer(clientEmail)
    .setAudience(url)
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(await importPKCS8(privateKey, "RS256"));
  const r = await fetch(url, {
    method: "POST",
    cache: "no-store",
    signal: AbortSignal.timeout(9000),
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });
  const j = await r.json();
  if (!r.ok || !j?.access_token) throw Error("Authorization failed");
  return j.access_token as string;
}
