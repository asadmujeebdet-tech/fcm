import { isIP } from "node:net";
// The ingress must replace this header and be the only route to the origin.
export function n8nMode() {
  if (process.env.N8N_PRIVATE_NETWORK === "true") return "Private ingress";
  if (
    process.env.N8N_TRUST_PROXY === "true" &&
    process.env.N8N_ALLOWED_IPS?.split(",").some((ip) => isIP(ip.trim()))
  )
    return "IP allowlist";
  return "Disabled";
}
export function allowed(headers: Headers) {
  const mode = n8nMode();
  if (mode === "Private ingress") return true;
  const ip = headers.get("x-real-ip")?.trim() ?? "";
  return (
    mode === "IP allowlist" &&
    !!isIP(ip) &&
    !!process.env.N8N_ALLOWED_IPS?.split(",").some((x) => x.trim() === ip)
  );
}
