"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getSupabaseClient } from "@/lib/supabaseClient";
import type { readMetaPagePosts } from "@/lib/marketing/meta-page.mjs";
import type { readMarketingReadiness } from "@/lib/marketing/readiness";
import { dateTime, Panel } from "./components";

type Readiness = Awaited<ReturnType<typeof readMarketingReadiness>>;
const labels = {
  meta: "Đăng bài lên Meta · Chưa bật",
  publisher: "Lịch đăng · Chưa có worker hoạt động",
  drive: "Google Drive · Chưa có OAuth riêng",
  agent: "Nghiên cứu Internet · Chưa cấu hình",
  render: "Video · Chưa có worker render",
};

const scopeLabels = {
  unconfigured: "Chưa đủ cấu hình để kiểm tra quyền đăng bài.",
  unknown: "Chưa xác minh được quyền đăng bài. Hãy kiểm tra ứng dụng Meta và token của Page.",
  invalid: "Token không hợp lệ hoặc đã hết hạn.",
  missing: "Token thiếu quyền pages_manage_posts.",
  wrong_page: "Quyền đăng bài không khớp với Page đã chọn.",
  listed: "Token có quyền pages_manage_posts. Vẫn cần xác minh vai trò trên Page và thử đăng trên Page thử nghiệm.",
};

export function ReadinessPanel() {
  const [result, setResult] = useState<Readiness>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function check() {
    setPending(true);
    setError("");
    setResult(undefined);
    try {
      const { data } = await getSupabaseClient().auth.getSession();
      if (!data.session) throw new Error("Phiên đăng nhập đã hết hạn.");
      const response = await fetch("/api/marketing/readiness", {
        headers: { Authorization: `Bearer ${data.session.access_token}` },
        cache: "no-store",
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Không thể kiểm tra cấu hình.");
      setResult(body);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Không thể kiểm tra cấu hình.");
    } finally {
      setPending(false);
    }
  }

  return <Panel title="Trạng thái triển khai · Admin">
    <p className="mk-muted">Đối chiếu deployment, migration và các mục cấu hình cần thiết cho tích hợp.</p>
    <button disabled={pending} onClick={() => void check()}>{pending ? "Đang kiểm tra…" : "Kiểm tra trạng thái"}</button>
    {error && <p role="alert">{error}</p>}
    {result && <div role="status" className="mk-stack">
      <p>{result.schema === "current" ? "Đã nhận diện migration Marketing" : "Cần kiểm tra migration Marketing"} · {result.expectedMigration}</p>
      <p className="mk-muted">
        Môi trường {result.deployment?.environment ?? "chưa xác định"}
        {" · "}Commit {result.deployment?.revision ?? "chưa xác định"}
        {" · "}Supabase {result.deployment?.databaseProjectRef ?? "chưa xác định"}
      </p>
      {result.liveMetaRequested && <p className="mk-notice">Đã đặt cờ Meta live. Bộ kết nối đã xác minh vẫn cần được cấu hình.</p>}
      <ul>{(Object.keys(labels) as Array<keyof typeof labels>).map((key) => <li key={key}>
        {labels[key]}
        {key === "meta" && <p className="mk-muted">{scopeLabels[result.integrations.meta.publishScope] ?? scopeLabels.unknown}</p>}
        {result.integrations[key].missingSettings.length > 0 && <small> · Thiếu {result.integrations[key].missingSettings.join(", ")}</small>}
      </li>)}</ul>
    </div>}
  </Panel>;
}

export function MetaPagePreview() {
  const [result, setResult] = useState<Awaited<ReturnType<typeof readMetaPagePosts>>>();
  const [pending, setPending] = useState(true);
  const [error, setError] = useState("");
  const activeRequest = useRef<AbortController | null>(null);

  const loadPosts = useCallback(async (after?: string) => {
    activeRequest.current?.abort();
    const controller = new AbortController();
    activeRequest.current = controller;
    try {
      const { data } = await getSupabaseClient().auth.getSession();
      if (controller.signal.aborted) return;
      if (!data.session) throw new Error("Phiên đăng nhập đã hết hạn.");
      const query = after ? `?${new URLSearchParams({ after })}` : "";
      const response = await fetch(`/api/marketing/meta/published-posts${query}`, {
        headers: { Authorization: `Bearer ${data.session.access_token}` },
        cache: "no-store",
        signal: controller.signal,
      });
      const body = await response.json();
      if (controller.signal.aborted) return;
      if (!response.ok) throw new Error(body.error || "Không thể đọc bài đã đăng.");
      setResult(body);
    } catch (failure) {
      if (controller.signal.aborted) return;
      setResult(undefined);
      setError(failure instanceof Error ? failure.message : "Không thể đọc bài đã đăng.");
    } finally {
      if (!controller.signal.aborted) setPending(false);
    }
  }, []);

  useEffect(() => {
    // Skip work for an effect disposed before its first request (Strict Mode).
    let disposed = false;
    void Promise.resolve().then(() => { if (!disposed) void loadPosts(); });
    return () => { disposed = true; activeRequest.current?.abort(); };
  }, [loadPosts]);

  function refresh(after?: string) {
    setPending(true);
    setError("");
    if (!after) setResult(undefined);
    void loadPosts(after);
  }

  return <section className="mk-stack" aria-labelledby="mk-meta-preview">
    <h3 id="mk-meta-preview">Kết nối Meta</h3>
    <p role="status">{pending ? "Đang kiểm tra quyền đọc Meta…" : result ? "Đã kết nối đọc bài Meta" : "Không thể kết nối đọc bài Meta"}</p>
    <p className="mk-muted">Đọc bài đã đăng từ Page. Đăng bài tự động chưa bật.</p>
    <div><button type="button" disabled={pending} onClick={() => refresh()}>Kiểm tra và xem bài Meta</button></div>
    {error && <p role="alert">{error} Hãy kiểm tra cấu hình hoặc quyền của token rồi thử lại.</p>}
    {result && <div className="mk-stack">
      <p role="status"><strong>{result.page.page_name}</strong> · Page ID {result.page.page_id} · {result.posts.length} bài</p>
      <details className="mk-details"><summary>Bài đã đăng trên Meta ({result.posts.length})</summary>
      {result.posts.length > 0 ? <ul className="mk-stack">{result.posts.map((post) => <li key={post.id}>
        <small className="mk-muted"><time dateTime={post.created_at}>{dateTime(post.created_at)}</time> · {post.id}</small>
        <p>{post.excerpt || "Không có trích đoạn."}</p>
      </li>)}</ul> : <p className="mk-muted">Meta chưa trả bài cho lượt đọc này.</p>}
      {result.next && <div><button type="button" disabled={pending} onClick={() => refresh(result.next ?? undefined)}>Trang bài kế tiếp</button></div>}
      </details>
    </div>}
  </section>;
}
