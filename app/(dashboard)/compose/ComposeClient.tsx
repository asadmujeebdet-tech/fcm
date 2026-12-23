"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Bell,
  CalendarClock,
  Send,
  Upload,
  Trash2,
  Smartphone,
  Bookmark,
  Check,
  Wifi,
  BatteryFull,
} from "lucide-react";
import { api } from "@/lib/client";
import { schedule, type Repeat } from "@/lib/schedule";
import {
  payload,
  bytes,
  validUrl,
} from "@/supabase/functions/_shared/notification";
import type { FirebaseAppPublic as App, MessageTarget } from "@/types/database";

type Draft = { title: string; body: string; image: string; link: string };
type Template = Draft & { id: string; name: string };
const blank = { title: "", body: "", image: "", link: "" };
const zones = [
  ...new Set(["Asia/Karachi", "UTC", ...Intl.supportedValuesOf("timeZone")]),
];
export function ComposeClient({
  copy,
  template,
  drafting,
}: {
  copy?: string;
  template?: string;
  drafting?: boolean;
}) {
  const router = useRouter();
  const [apps, setApps] = useState<App[]>([]),
    [ids, select] = useState<string[]>([]),
    [search, filter] = useState("");
  const [draft, write] = useState(blank),
    [templates, list] = useState<Template[]>([]),
    [current, choose] = useState(""),
    [name, rename] = useState("");
  const [zone, setZone] = useState("Asia/Karachi"),
    [date, setDate] = useState(""),
    [end, setEnd] = useState(""),
    [time, setTime] = useState(""),
    [repeat, setRepeat] = useState<Repeat>("once"),
    [later, setLater] = useState(false);
  const [platform, switchOS] = useState("Android"),
    [imageError, broken] = useState(""),
    [token, setToken] = useState(""),
    [device, pick] = useState("");
  const [busy, wait] = useState("Loading"),
    [error, fail] = useState(""),
    [note, tell] = useState("");
  const dialog = useRef<HTMLDialogElement>(null),
    [mode, show] = useState(""),
    file = useRef<HTMLInputElement>(null);
  const key = useRef({ data: "", id: "" });
  useEffect(() => {
    let live = true;
    Promise.all([
      api("/api/apps"),
      api("/api/templates"),
      copy ? api("/api/messages/" + encodeURIComponent(copy)) : null,
    ])
      .then(([data, saved, previous]) => {
        if (!live) return;
        const active: App[] = data.apps.filter((a: App) => a.is_active);
        setApps(active);
        list(saved);
        if (template && !previous) {
          const t = saved.find((item: Template) => item.id === template);
          if (!t) throw Error("Template no longer available.");
          choose(t.id);
          write({
            title: t.title,
            body: t.body,
            image: t.image || "",
            link: t.link || "",
          });
        }
        if (previous) {
          const m = previous.message;
          write({
            title: m.notification_title ?? "",
            body: m.notification_body ?? "",
            image: m.notification_image ?? "",
            link: m.deep_link ?? "",
          });
          const selected = active.filter((a) =>
            previous.targets.some((t: MessageTarget) => t.app_id === a.id),
          );
          select(selected.map((a) => a.id));
          tell(
            "Copied content and active apps. Review the current topics and choose a new delivery time.",
          );
        }
      })
      .catch((e) => {
        if (live) fail(e.message);
      })
      .finally(() => {
        if (live) wait("");
      });
    return () => {
      live = false;
    };
  }, [copy, template]);
  const chosen = apps.filter((a) => ids.includes(a.id));
  const filtered = apps.filter((a) =>
    (a.name + " " + a.topic).toLowerCase().includes(search.toLowerCase()),
  );
  const delivery = useMemo(
    () => schedule(date, time, end, repeat, zone),
    [date, time, end, repeat, zone],
  );
  const length = Math.max(
    ...(chosen.length ? chosen.map((a) => a.topic) : [""]).map((t) =>
      bytes(payload(draft, t)),
    ),
  );
  const ready =
    draft.title.trim() &&
    draft.body.trim() &&
    validUrl(draft.image) &&
    validUrl(draft.link, true) &&
    !busy;
  const valid =
    ready &&
    ids.length &&
    chosen.every((a) => a.topic) &&
    length <= 2048 &&
    (!later || delivery.times.length);
  const selected = templates.find((t) => t.id === current);
  function edit(k: keyof Draft, v: string) {
    write({ ...draft, [k]: v });
    tell("");
    if (k === "image") broken("");
  }
  function open(which: string) {
    show(which);
    fail("");
    tell("");
    rename(selected?.name ?? "");
    pick(chosen[0]?.id ?? apps[0]?.id ?? "");
    dialog.current?.showModal();
  }
  async function run(label: string, fn: () => Promise<void>) {
    if (busy) return;
    wait(label);
    fail("");
    tell("");
    try {
      await fn();
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait("");
    }
  }
  async function confirm() {
    dialog.current?.close();
    await run(mode, async () => {
      if (mode === "Save template") {
        const found = templates.find((t) => t.name === name.trim());
        if (
          found &&
          !window.confirm("Replace the saved template “" + found.name + "”?")
        )
          return;
        const saved = await api("/api/templates", "POST", { name, ...draft });
        list(await api("/api/templates"));
        choose(saved.id);
        tell("Template saved.");
        return;
      }
      if (mode === "Send test") {
        try {
          await api("/api/test-device", "POST", {
            ...draft,
            token,
            appId: device,
          });
          tell("FCM accepted the device test.");
        } finally {
          setToken("");
        }
        return;
      }
      const request = {
        appIds: ids,
        action: later ? "schedule" : "send_now",
        notificationTitle: draft.title,
        notificationBody: draft.body,
        notificationImage: draft.image,
        deepLink: draft.link,
        ...(later ? { scheduledAt: delivery.times, timeZone: zone } : {}),
      };
      const data = JSON.stringify(request);
      if (key.current.data !== data)
        key.current = { id: crypto.randomUUID(), data };
      try {
        const response = await api("/api/messages", "POST", {
          ...request,
          idempotencyKey: key.current.id,
        });
        router.push(later ? "/scheduled" : "/history/" + response.messageId);
      } catch (e) {
        throw Error(
          (e as Error).message + " Check Campaigns before sending again.",
        );
      }
    });
  }
  function upload(image: File) {
    run("Uploading", async () => {
      const form = new FormData();
      form.append("file", image);
      const r = await fetch("/api/uploads/notification-image", {
        method: "POST",
        body: form,
      });
      const j = await r.json();
      if (!r.ok) throw Error(j.error);
      edit("image", j.url);
    });
  }
  const os = platform === "Android";
  const summary = later
    ? date +
      " · " +
      time +
      " · " +
      zone +
      " · " +
      delivery.times.length +
      " occurrence(s)"
    : "Immediately";
  return (
    <div className="studio">
      <header className="studio-head">
        <div>
          <h1>{drafting ? "Create template" : "Create notification"}</h1>
          <p>
            {drafting
              ? "Enter a title and message, then select Save template. No audience is required."
              : "Send to subscribers of each selected app’s topic."}
          </p>
        </div>
        <button
          className="tool"
          onClick={() => open("Send test")}
          disabled={!ready || !apps.length}
        >
          <Smartphone size={16} />
          Send test
        </button>
      </header>
      {(error || note || busy) && (
        <div role="status" className={"notice " + (error ? "bad" : "")}>
          {error || busy || note}
        </div>
      )}
      <div className="studio-grid">
        <fieldset disabled={!!busy} className="min-w-0 space-y-4">
          <section className="box space-y-4" hidden={drafting}>
            <div className="line">
              <h2>Audience</h2>
              <small>{ids.length} selected</small>
            </div>
            {!apps.length && !busy ? (
              <p>
                <Link href="/apps" className="text-ax-blue">
                  Add or activate an app
                </Link>{" "}
                to get started.
              </p>
            ) : (
              <>
                <div className="line">
                  <input
                    aria-label="Search apps"
                    placeholder="Search apps or topics"
                    value={search}
                    onChange={(e) => filter(e.target.value)}
                  />
                  <button
                    className="tool"
                    onClick={() =>
                      select(
                        ids.length === apps.length ? [] : apps.map((a) => a.id),
                      )
                    }
                  >
                    {ids.length === apps.length ? "Clear" : "Select all"}
                  </button>
                </div>
                <div className="audience">
                  {filtered.map((a) => (
                    <label
                      key={a.id}
                      className={ids.includes(a.id) ? "chosen" : ""}
                    >
                      <input
                        type="checkbox"
                        checked={ids.includes(a.id)}
                        onChange={(e) =>
                          select(
                            e.target.checked
                              ? [...ids, a.id]
                              : ids.filter((id) => id !== a.id),
                          )
                        }
                      />
                      <span className="truncate">
                        {a.name}
                        <small className="block truncate">
                          {a.topic || "Set a topic in Apps"}
                        </small>
                      </span>
                    </label>
                  ))}
                  {!filtered.length && <p>No matching apps</p>}
                </div>
              </>
            )}
          </section>
          <section className="box space-y-4">
            <div className="line">
              <h2>Notification</h2>
              <button
                className={drafting ? "primary" : "tool"}
                disabled={!ready}
                onClick={() => open("Save template")}
              >
                <Bookmark size={15} />
                Save template
              </button>
            </div>
            {templates.length > 0 && (
              <div className="line">
                <select
                  aria-label="Saved templates"
                  value={current}
                  onChange={(e) => {
                    const t = templates.find((x) => x.id === e.target.value);
                    choose(e.target.value);
                    if (t)
                      write({
                        title: t.title,
                        body: t.body,
                        image: t.image || "",
                        link: t.link || "",
                      });
                  }}
                >
                  <option value="">Use a saved template</option>
                  {templates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
                {selected && (
                  <button
                    className="tool"
                    aria-label="Delete template"
                    onClick={() => {
                      if (window.confirm("Delete this template?"))
                        run("Deleting", async () => {
                          await api("/api/templates?id=" + current, "DELETE");
                          list(templates.filter((t) => t.id !== current));
                          choose("");
                        });
                    }}
                  >
                    <Trash2 size={15} />
                  </button>
                )}
              </div>
            )}
            <label>
              <span className="line">
                Title<small>{draft.title.length} / 150</small>
              </span>
              <input
                aria-label="Title"
                maxLength={150}
                placeholder="New update available!"
                value={draft.title}
                onChange={(e) => edit("title", e.target.value)}
              />
            </label>
            <label>
              <span className="line">
                Message<small>{draft.body.length} / 1,500</small>
              </span>
              <textarea
                aria-label="Message"
                rows={3}
                maxLength={1500}
                placeholder="Explore our latest features and improvements."
                value={draft.body}
                onChange={(e) => edit("body", e.target.value)}
              />
            </label>
            <div>
              <label htmlFor="image">
                Image URL <small>Optional</small>
              </label>
              <div className="line">
                <input
                  id="image"
                  placeholder="https://…"
                  value={draft.image}
                  onChange={(e) => edit("image", e.target.value.trim())}
                />
                <input
                  type="file"
                  hidden
                  ref={file}
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) upload(f);
                    e.target.value = "";
                  }}
                />
                <button className="tool" onClick={() => file.current?.click()}>
                  <Upload size={15} />
                  Upload
                </button>
              </div>
              {!validUrl(draft.image) ? (
                <small className="bad">Use an HTTPS image URL.</small>
              ) : (
                draft.image &&
                imageError === draft.image && (
                  <small className="bad">
                    Preview unavailable. Check that the image is public.
                  </small>
                )
              )}
            </div>
            <label>
              Deep link <small>Optional</small>
              <input
                value={draft.link}
                placeholder="myapp://updates"
                onChange={(e) => edit("link", e.target.value.trim())}
              />
            </label>
            {!validUrl(draft.link, true) ? (
              <small className="bad">Enter an HTTPS URL or app scheme.</small>
            ) : (
              draft.link && <p>The app must handle the deep_link data field.</p>
            )}
            <p className={length > 2048 ? "bad" : ""}>
              {length.toLocaleString()} / 2,048 bytes per topic request
            </p>
          </section>
          <section hidden={drafting} className="box space-y-4">
            <h2>Delivery</h2>
            <div className="switch">
              <button aria-pressed={!later} onClick={() => setLater(false)}>
                Send now
              </button>
              <button aria-pressed={later} onClick={() => setLater(true)}>
                Schedule
              </button>
            </div>
            {later && (
              <>
                <div className="fields">
                  <label>
                    Time zone
                    <select
                      aria-label="Time zone"
                      value={zone}
                      onChange={(e) => setZone(e.target.value)}
                    >
                      {zones.map((z) => (
                        <option key={z}>{z}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Repeat
                    <select
                      aria-label="Repeat"
                      value={repeat}
                      onChange={(e) => setRepeat(e.target.value as Repeat)}
                    >
                      {["once", "daily", "weekly", "monthly"].map((r) => (
                        <option value={r} key={r}>
                          {r[0].toUpperCase() + r.slice(1)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Date
                    <input
                      type="date"
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                    />
                  </label>
                  <label>
                    Time
                    <input
                      type="time"
                      value={time}
                      onChange={(e) => setTime(e.target.value)}
                    />
                  </label>
                  {repeat !== "once" && (
                    <label>
                      Through
                      <input
                        type="date"
                        min={date}
                        value={end}
                        onChange={(e) => setEnd(e.target.value)}
                      />
                    </label>
                  )}
                </div>
                {delivery.error ? (
                  <p className="bad">{delivery.error}</p>
                ) : (
                  !!delivery.times.length && <p>{summary}</p>
                )}
              </>
            )}
            <button
              className="primary w-full"
              disabled={!valid}
              onClick={() =>
                open(later ? "Schedule notification" : "Send notification")
              }
            >
              {later ? <CalendarClock size={16} /> : <Send size={16} />}Review{" "}
              {later ? "schedule" : "notification"}
            </button>
            {error && <p className="bad">{error}</p>}
          </section>
        </fieldset>
        <aside className="preview box space-y-4">
          <h2>Live preview</h2>
          <div className="switch">
            {["Android", "iOS"].map((p) => (
              <button
                key={p}
                aria-pressed={platform === p}
                onClick={() => switchOS(p)}
              >
                {p}
              </button>
            ))}
          </div>
          <div className={"device " + (os ? "android" : "ios")}>
            <div className="line">
              <b>9:41</b>
              <i />
              <span className="flex gap-1">
                <Wifi size={15} />
                <BatteryFull size={17} />
              </span>
            </div>
            <div className="clock">{os ? "09:41" : "9:41"}</div>
            <div className="text-center text-sm">
              {new Intl.DateTimeFormat("en-US", {
                timeZone: "Asia/Karachi",
                weekday: "long",
                month: "long",
                day: "numeric",
              }).format(new Date())}
            </div>
            <div className="push">
              {!os && (
                <span className="push-icon">
                  <Bell size={18} />
                </span>
              )}
              <div className="min-w-0 flex-1">
                <div className="line">
                  {os && <Bell size={14} />}
                  <span className="flex-1 truncate">
                    {chosen[0]?.name || "My Application"}
                  </span>
                  <span>now</span>
                </div>
                <strong>{draft.title || "Notification title"}</strong>
                <div className="push-body">
                  {draft.body || "Your message will appear here."}
                </div>
                {os &&
                  draft.image &&
                  validUrl(draft.image) &&
                  imageError !== draft.image && (
                    <img
                      alt=""
                      referrerPolicy="no-referrer"
                      src={draft.image}
                      onError={() => broken(draft.image)}
                    />
                  )}
              </div>
              {!os &&
                draft.image &&
                validUrl(draft.image) &&
                imageError !== draft.image && (
                  <img
                    alt=""
                    referrerPolicy="no-referrer"
                    src={draft.image}
                    onError={() => broken(draft.image)}
                  />
                )}
            </div>
          </div>
          <p>
            Preview for {chosen[0]?.name || "the first selected app"}.
            Appearance varies by device.
          </p>
        </aside>
      </div>
      <dialog ref={dialog} className="box" onClose={() => setToken("")}>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            confirm();
          }}
        >
          <h2>{mode}</h2>
          {mode === "Save template" ? (
            <label>
              Template name
              <input
                autoFocus
                required
                maxLength={80}
                value={name}
                onChange={(e) => rename(e.target.value)}
              />
            </label>
          ) : mode === "Send test" ? (
            <>
              <label>
                Application
                <select value={device} onChange={(e) => pick(e.target.value)}>
                  {apps.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Device registration token
                <input
                  type="password"
                  autoComplete="off"
                  required
                  minLength={20}
                  value={token}
                  onChange={(e) => setToken(e.target.value.trim())}
                />
              </label>
              <p>
                One real notification will be sent to this device now. The token
                is discarded.
              </p>
            </>
          ) : (
            <>
              <b className="block break-words">{draft.title}</b>
              <p>{summary}</p>
              <p>All subscribers of these topics will be targeted.</p>
              <ul className="max-h-44 overflow-auto">
                {chosen.map((a) => (
                  <li key={a.id} className="break-words">
                    {a.name} · {a.topic}
                  </li>
                ))}
              </ul>
              <p>
                {ids.length * (later ? delivery.times.length : 1)} topic
                requests. Device reach is unknown.
              </p>
            </>
          )}
          <div className="line">
            <button
              className="tool"
              type="button"
              onClick={() => dialog.current?.close()}
            >
              Cancel
            </button>
            <button className="primary" disabled={!!busy}>
              <Check size={16} />
              {mode}
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
