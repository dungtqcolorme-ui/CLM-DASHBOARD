"use client";

import { useEffect, useRef, useState } from "react";
import type { TimelineClip, VideoProject, VideoSource, VideoTimeline, VideoWorkspace } from "@/lib/marketing/video-types";
import { importSrt, exportSrt } from "./subtitles";
import { checkReview, recordReview, reviewLimit } from "./review-recording";
import type { VideoAPI } from "./sources";

export function ImportSubtitles({clip,timeline,edit}: {clip: TimelineClip; timeline: VideoTimeline; edit: (t: VideoTimeline)=>void}) {
  const [message,setMessage] = useState("");
  const [file,setFile] = useState<File|null>(null);
  const [busy,setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const pending = useRef<AbortController|null>(null);
  useEffect(()=>()=>pending.current?.abort(),[timeline,clip]);
  async function read(source: File) {
    const guard = new AbortController();
    pending.current = guard;
    setBusy(true);
    try {
      if (source.size > 524288) throw Error("Tệp SRT vượt 512 KiB.");
      const content = new TextDecoder("utf-8",{fatal:true}).decode(await source.arrayBuffer());
      if (guard.signal.aborted) return;
      const cues = importSrt(content,clip,timeline.captions);
      edit({...timeline,captions:[...timeline.captions,...cues]});
      setMessage("Đã thêm " + cues.length + " phụ đề. Hãy đối chiếu với lời nói thật.");
      if (input.current) input.current.value="";
      setFile(null);
    } catch (err) {
      setMessage(err instanceof TypeError ? "Hãy lưu tệp SRT ở dạng UTF-8." : (err as Error).message);
    } finally { setBusy(false); }
  }
  return <div className="mk-stack">
    <p className="mk-muted">Dùng SRT theo thời gian video nguồn. CLM chỉ lấy phần thuộc clip đã chọn và giữ nguyên phụ đề cũ.</p>
    <div className="mk-actions">
      <input ref={input} type="file" aria-label="Tệp phụ đề SRT" accept=".srt" disabled={busy} onChange={e=>{setFile(e.target.files?.[0]??null);setMessage("");}}/>
      <button type="button" disabled={!file||busy} onClick={()=>file && void read(file)}>Nhập SRT vào clip</button>
    </div>
    {message && <p role="status">{message}</p>}
  </div>;
}

export function ReviewTools({project,sources,api}:{project:VideoProject;sources:VideoSource[];api:VideoAPI}) {
  const [message,setMessage] = useState("");
  const [busy,setBusy] = useState(false);
  const active = useRef<AbortController|null>(null);
  useEffect(()=>()=>active.current?.abort(),[project.id,project.version,api.request]);
  const limit = reviewLimit(project);
  async function save(kind: "webm"|"srt") {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    const signal = AbortSignal.any([controller.signal,AbortSignal.timeout(300000)]);
    setBusy(true);
    setMessage("Đang đối chiếu quyền và phiên bản…");
    async function check() {
      const live: VideoWorkspace = await (await api.request("/api/marketing/video",{signal})).json();
      signal.throwIfAborted();
      return checkReview(project,sources,live);
    }
    try {
      const verified = await check();
      const blob = kind === "srt"
        ? new Blob([exportSrt(project.timeline.captions)],{type:"application/x-subrip;charset=utf-8"})
        : await recordReview(project,verified,api.request,signal,setMessage);
      if (kind === "webm") await check();
      signal.throwIfAborted();
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = "CLM-"+project.id+"-v"+project.version+"."+kind;
      link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),30000);
      setMessage("Đã tạo tệp " + kind.toUpperCase() + " cho phiên bản " + project.version + ".");
    } catch (error) {
      setMessage(controller.signal.aborted ? "Đã hủy xuất." : signal.aborted ? "Xuất quá thời gian cho phép." :
        error instanceof Error && error.name==="Error" ? error.message : "Không thể xuất. Hãy kiểm tra quyền, tệp nguồn và trình duyệt.");
    } finally {
      active.current=null;
      setBusy(false);
    }
  }
  return <section className="mk-phase-card">
    <h3>Tải bản xem lại · v{project.version}</h3>
    <p className="mk-muted">{limit || "WebM gồm các lớp video, chữ, hình và âm thanh. Giữ tab mở khi ghi. Cạnh dài 1280 px, tối đa 256 MiB nguồn. Tải phụ đề riêng dưới dạng SRT."}</p>
    <div className="mk-actions">
      <button type="button" disabled={busy||!!limit} onClick={()=>void save("webm")}>Tải video WebM</button>
      {!!project.timeline.captions.length && <button type="button" disabled={busy} onClick={()=>void save("srt")}>Tải phụ đề SRT</button>}
      {busy && <button type="button" onClick={()=>active.current?.abort()}>Hủy xuất</button>}
    </div>
    {message && <p role="status">{message}</p>}
  </section>;
}
