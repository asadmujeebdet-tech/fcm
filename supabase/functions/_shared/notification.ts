// Shared by the browser size check, Next.js sender and Supabase Edge worker.
export type Content = {
  title: string;
  body: string;
  image?: string | null;
  link?: string | null;
};
export type Job = {
  id: string;
  user_id: string;
  lease: string;
  analytics_label: string;
  notification_title: string | null;
  notification_body: string | null;
  notification_image: string | null;
  deep_link: string | null;
};
export type Destination = {
  id: string;
  app_id: string | null;
  topic_snapshot: string | null;
};
export type Project = {
  user_id: string;
  project_id: string;
  topic: string;
  is_active: boolean;
};
export function payload(
  content: Content,
  topic: string,
  label = "msg-" + "0".repeat(32),
  id = "0".repeat(36),
) {
  return {
    message: {
      topic,
      data: {
        analytics_label: label,
        target_id: id,
        analytics_target_id: id,
        ...(content.link ? { deep_link: content.link } : {}),
      },
      fcm_options: { analytics_label: label },
      android: { priority: "HIGH" },
      notification: {
        title: content.title,
        body: content.body,
        ...(content.image ? { image: content.image } : {}),
      },
    },
  };
}
export function bytes(value: unknown) {
  return new TextEncoder().encode(JSON.stringify(value)).byteLength;
}
export function validUrl(raw: string, deep = false) {
  if (!raw) return true;
  try {
    const u = new URL(raw);
    return (
      !/\s/.test(raw) &&
      !!u.hostname &&
      !u.username &&
      !u.password &&
      (u.protocol === "https:" ||
        (deep &&
          /^[a-z][a-z0-9+.\-]*:\/\//i.test(raw) &&
          ![
            "file:",
            "data:",
            "javascript:",
            "http:",
            "blob:",
            "ftp:",
            "intent:",
            "vbscript:",
            "about:",
          ].includes(u.protocol)))
    );
  } catch {
    return false;
  }
}
export function retryDelay(
  status: number,
  attempt: number,
  header: string | null,
) {
  if (![429, 500, 503].includes(status) || attempt >= 3) return null;
  const seconds =
    header && /^\d+$/.test(header)
      ? Number(header)
      : Math.ceil((Date.parse(header || "") - Date.now()) / 1000);
  if (seconds > 2147483647) return null;
  return Math.max(
    60 * 2 ** (attempt - 1) + Math.floor(Math.random() * 15),
    seconds || 0,
  );
}
type Outcome = {
  fcm_id: string | null;
  reason: string | null;
  delay_seconds: number | null;
};
export async function deliver<T extends Project>(
  job: Job,
  target: Destination,
  app: T | undefined,
  attempt: number,
  authorize: (app: T) => Promise<string>,
): Promise<Outcome> {
  const fail = (reason: string, delay_seconds: number | null = null) => ({
    fcm_id: null,
    reason,
    delay_seconds,
  });
  if (!app || !app.is_active || app.user_id !== job.user_id)
    return fail("App removed or inactive.");
  const topic = (target.topic_snapshot ?? app.topic)
    .trim()
    .replace(/^\/topics\//, "");
  if (!/^[a-zA-Z0-9_.~%\-]{1,900}$/.test(topic))
    return fail("Missing or invalid topic.");
  const body = payload(
    {
      title: job.notification_title ?? "",
      body: job.notification_body ?? "",
      image: job.notification_image,
      link: job.deep_link,
    },
    topic,
    job.analytics_label,
    target.id,
  );
  if (bytes(body) > 2048) return fail("Topic payload exceeds 2048 bytes.");
  let token: string;
  try {
    token = await authorize(app);
  } catch {
    return fail(
      "Firebase authorization failed. Check credentials and project permissions.",
    );
  }
  try {
    const response = await fetch(
      "https://fcm.googleapis.com/v1/projects/" +
        encodeURIComponent(app.project_id) +
        "/messages:send",
      {
        method: "POST",
        headers: {
          Authorization: "Bearer " + token,
          "Content-Type": "application/json",
        },
        signal: AbortSignal.timeout(15000),
        body: JSON.stringify(body),
      },
    );
    const json = await response.json().catch(() => null);
    if (!response.ok)
      return fail(
        "FCM HTTP " +
          response.status +
          " · " +
          (json?.error?.status || "Request rejected"),
        retryDelay(
          response.status,
          attempt,
          response.headers.get("retry-after"),
        ),
      );
    if (typeof json?.name === "string" && json.name)
      return { fcm_id: json.name, reason: null, delay_seconds: null };
  } catch {
    /* A timeout can occur after the request was accepted. */
  }
  return fail("Outcome unknown. Check Firebase before resending.");
}
