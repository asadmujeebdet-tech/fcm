"use client";
import { Header, Notice, useFeed } from "@/components/Insights";
import { ArrowUpRight, Bookmark, Trash2 } from "lucide-react";
import { api } from "@/lib/client";
import Link from "next/link";
export default function Page() {
  const { data, error, refresh } =
    useFeed<{ id: string; name: string; title: string; body: string }[]>(
      "/api/templates",
    );
  async function remove(id: string) {
    if (confirm("Delete this template?"))
      try {
        await api("/api/templates?id=" + id, "DELETE");
        refresh();
      } catch (e) {
        alert((e as Error).message);
      }
  }
  return (
    <div className="stack">
      <Header
        title="Templates"
        subtitle="Reuse saved content with a new audience and schedule."
      >
        <Link className="action" href="/compose?draft=template">
          Create template
        </Link>
      </Header>
      <Notice error={error} retry={refresh} loading={!data} />
      {!data?.length && data && (
        <div className="panel placeholder">
          Write a notification and choose Save template to add it here.
        </div>
      )}
      <div className="templates">
        {data?.map((t) => (
          <article key={t.id} className="panel inset">
            <h2 className="inline">
              <Bookmark size={15} />
              {t.name}
            </h2>
            <div className="pushcard">
              <strong>{t.title}</strong>
              <p>{t.body}</p>
            </div>
            <div className="between">
              <Link className="textlink" href={"/compose?template=" + t.id}>
                Use template <ArrowUpRight size={14} />
              </Link>
              <button
                className="quiet"
                aria-label={"Delete " + t.name}
                onClick={() => remove(t.id)}
              >
                <Trash2 size={14} />
              </button>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
