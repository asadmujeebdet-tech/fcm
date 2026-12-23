export async function api(path: string, method = "GET", body?: unknown) {
  const result = await fetch(path, {
    method,
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await result.json().catch(() => null);
  if (!result.ok || !data)
    throw Error(
      data?.error || "Request failed. Check your connection and login.",
    );
  return data;
}
