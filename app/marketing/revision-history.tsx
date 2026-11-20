"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { getSupabaseClient } from "@/lib/supabaseClient";
import type { MarketingRevision } from "@/lib/marketing/types";
import { useMarketing } from "./workspace";
import { phaseFiveScope } from "./video/access-scope";

type Props = {
  kind: MarketingRevision["entity_type"];
  id: string;
  version: number;
  label?: string;
  children?: (entry: MarketingRevision) => ReactNode;
};

export function RevisionHistory({ kind, id, version, label = "Lịch sử phiên bản", children }: Props) {
  const { data } = useMarketing();
  const [open, setOpen] = useState(false);
  return <details className="mk-details" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>{label}</summary>
    {open && <HistoryRows key={JSON.stringify([phaseFiveScope(data), kind, id, version])} kind={kind} id={id}>{children}</HistoryRows>}
  </details>;
}

function HistoryRows({ kind, id, children }: Pick<Props, "kind" | "id" | "children">) {
  const { data, invalidateAccess } = useMarketing();
  const userId = data.profile.id;
  const [page, setPage] = useState<{ before: number | null; attempt: number }>({ before: null, attempt: 0 });
  const [entries, setEntries] = useState<MarketingRevision[]>([]);
  const [next, setNext] = useState<number | null>(null);
  const [count, setCount] = useState(0);
  const [pending, setPending] = useState(true);
  const [error, setError] = useState("");
  const active = useRef(false);
  useEffect(() => {
    const controller = new AbortController();
    async function read() {
      const { data: auth } = await getSupabaseClient().auth.getSession();
      if (controller.signal.aborted) return;
      if (!auth.session || auth.session.user.id !== userId) {
        invalidateAccess("Phiên đăng nhập đã thay đổi.", 401);
        return;
      }
      const params = new URLSearchParams({ view: "history", kind, id });
      if (page.before !== null) params.set("before", String(page.before));
      const res = await fetch("/api/marketing?" + params, {
        signal: controller.signal, cache: "no-store", headers: { Authorization: "Bearer " + auth.session.access_token }
      });
      const body = await res.json();
      if (controller.signal.aborted) return;
      if (!res.ok) {
        if ([401,403].includes(res.status)) invalidateAccess(body.error, res.status);
        throw new Error(body.error || "Chưa tải được lịch sử.");
      }
      setEntries(previous => page.before === null ? body.rows : [...previous, ...body.rows]);
      if (page.before === null) setCount(body.count);
      setNext(body.nextBefore);
    }
    void read().catch(e => {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "Chưa tải được lịch sử.");
    }).finally(() => {
      if (!controller.signal.aborted) {active.current = false; setPending(false);}
    });
    return () => controller.abort();
  }, [id, kind, userId, page, invalidateAccess]);

  function load(before: number | null) {
    if (active.current) return;
    active.current = true;
    setPending(true);
    setError("");
    setPage(previous => ({before, attempt: previous.attempt + 1}));
  }
  return <>
    {entries.length > 0 && <><p>{entries.length} / {count} phiên bản</p><ol className="mk-history">
      {entries.map(entry => <li key={entry.id}>{children ? children(entry) : <details>
        <summary>v{entry.version} · {entry.action} · {new Date(entry.created_at).toLocaleString("vi-VN",{timeZone:"Asia/Ho_Chi_Minh"})}</summary>
        <small>Người thực hiện {entry.actor_id}</small><pre>{JSON.stringify(entry.snapshot, null, 2)}</pre>
      </details>}</li>)}
    </ol></>}
    {pending ? <p role="status">Đang tải lịch sử…</p> : error ? <><p role="alert">{error}</p><button onClick={() => load(page.before)}>Thử lại</button></>
      : next !== null ? <button onClick={() => load(next)}>Xem phiên bản cũ hơn</button>
      : entries.length === 0 && <p>Chưa có phiên bản được ghi nhận.</p>}
  </>;
}
