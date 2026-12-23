"use client";
import { useState, useEffect } from "react";
import {
  Header,
  Sync,
  CampaignTable,
  Notice,
  useFeed,
} from "@/components/Insights";
import type { Message } from "@/types/database";
import { Download, ChevronLeft, ChevronRight, Search } from "lucide-react";
import Link from "next/link";
export function HistoryClient({ scheduled = false }: { scheduled?: boolean }) {
  const [q, type] = useState(""),
    [search, find] = useState(""),
    [page, go] = useState(1),
    [size, resize] = useState("10"),
    [status, filter] = useState(scheduled ? "scheduled" : "");
  useEffect(() => {
    const t = setTimeout(() => {
      go(1);
      find(q.trim());
    }, 250);
    return () => clearTimeout(t);
  }, [q]);
  const url = new URLSearchParams({
    status,
    q: search,
    page: String(page),
    pageSize: size,
  });
  const {
    data: d,
    at,
    error,
    refresh,
  } = useFeed<{
    messages: Message[];
    page: number;
    totalPages: number;
    total: number;
  }>("/api/messages?" + url, 15000);
  return (
    <div className="stack">
      <Header
        title={scheduled ? "Scheduled" : "Campaigns"}
        subtitle={
          scheduled
            ? "Upcoming notifications and retries, in delivery order."
            : "Open a campaign to see its results or send a copy."
        }
      >
        {scheduled ? (
          <Link className="action" href="/compose">
            New notification
          </Link>
        ) : (
          <a className="quiet" href="/api/export">
            <Download size={15} />
            Export all CSV
          </a>
        )}
      </Header>
      <section className="panel">
        <div className="between flow inset">
          <label className="search">
            <Search size={16} />
            <input
              aria-label="Search campaigns"
              value={q}
              placeholder="Search title or message"
              onChange={(e) => type(e.target.value)}
            />
          </label>
          <div className="controls">
            {!scheduled && (
              <select
                aria-label="Filter status"
                value={status}
                onChange={(e) => {
                  filter(e.target.value);
                  go(1);
                }}
              >
                <option value="">All statuses</option>
                {[
                  "sent",
                  "scheduled",
                  "sending",
                  "partial_failure",
                  "failed",
                  "draft",
                  "canceled",
                ].map((x) => (
                  <option key={x} value={x}>
                    {x[0].toUpperCase() + x.slice(1).replace("_", " ")}
                  </option>
                ))}
              </select>
            )}
            <Sync at={at} refresh={refresh} />
          </div>
        </div>
        <Notice error={error} loading={!d} retry={refresh} />
        {d && (
          <>
            <CampaignTable
              scheduled={scheduled}
              rows={d.messages}
              empty={
                scheduled
                  ? "No upcoming sends match this view."
                  : "No campaigns match this view."
              }
            />
            <div className="inset between flow">
              <small>
                {d.total} results · Page {d.page} of {d.totalPages}
              </small>
              <div className="controls">
                <select
                  aria-label="Page size"
                  value={size}
                  onChange={(e) => {
                    resize(e.target.value);
                    go(1);
                  }}
                >
                  {[10, 25, 50, 100].map((x) => (
                    <option key={x} value={x}>
                      {x} per page
                    </option>
                  ))}
                </select>
                <button
                  className="quiet"
                  aria-label="Previous"
                  disabled={d.page === 1}
                  onClick={() => go(d.page - 1)}
                >
                  <ChevronLeft size={15} />
                </button>
                <button
                  className="quiet"
                  aria-label="Next"
                  disabled={d.page >= d.totalPages}
                  onClick={() => go(d.page + 1)}
                >
                  <ChevronRight size={15} />
                </button>
              </div>
            </div>
          </>
        )}
      </section>
      <small>
        Device events are counted once per installation and campaign target. A
        dash indicates unavailable data.
      </small>
    </div>
  );
}
