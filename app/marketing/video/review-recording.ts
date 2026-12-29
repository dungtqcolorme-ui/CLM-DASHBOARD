import type { VideoProject, VideoSource, VideoWorkspace } from "@/lib/marketing/video-types";
import { videoPreflight } from "@/lib/marketing/video-domain";
import { clipEnd } from "./timeline-model";
import type { VideoAPI } from "./sources";

export function checkReview(project: VideoProject, original: VideoSource[], live: VideoWorkspace) {
  const current = live.projects.find(p => p.id === project.id);
  if (!current || current.version !== project.version || current.team_id !== project.team_id ||
    current.campaign_id !== project.campaign_id || current.content_id !== project.content_id)
    throw Error("Phiên bản video đã thay đổi. Tải lại timeline.");
  const issue = videoPreflight(current, live.sources).find(i => i.severity === "blocker");
  if (issue) throw Error(issue.message);
  const ids = new Set([...current.timeline.clips,...current.timeline.audio].map(c => c.source_id));
  const sources = live.sources.filter(s => ids.has(s.id));
  if (sources.length !== ids.size || sources.some(s => !original.some(o => o.id === s.id && s.version === o.version && s.reported_sha256 === o.reported_sha256)))
    throw Error("Nguồn đã thay đổi. Vui lòng tải lại.");
  return sources;
}

export function reviewLimit({ timeline: t }: VideoProject) {
  if (!t.clips.length) return "Hãy thêm video trước khi xuất.";
  if (t.audio.length || t.overlays.length || t.clips.some(c => c.transition !== "cut" || c.track !== 0))
    return "WebM hỗ trợ một track video cắt thẳng, không có lớp phủ hoặc track âm thanh riêng.";
  const clips = [...t.clips].sort((a,b) => a.start - b.start);
  if (clips.some((c,i) => i && c.start < clipEnd(clips[i-1]))) return "Các clip không được chồng lên nhau.";
  return "";
}

export async function recordReview(project: VideoProject, sources: VideoSource[], request: VideoAPI["request"],
  signal: AbortSignal, progress: (message: string) => void) {
  const limit = reviewLimit(project);
  if (limit) throw Error(limit);
  if (typeof MediaRecorder === "undefined" || !MediaRecorder.isTypeSupported("video/webm;codecs=vp8,opus") ||
    !HTMLCanvasElement.prototype.captureStream || typeof AudioContext === "undefined")
    throw Error("Trình duyệt chưa hỗ trợ ghi WebM. Hãy dùng Chrome.");
  const t = project.timeline;
  const scale = 1280 / Math.max(t.width, t.height);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(t.width * scale / 2) * 2;
  canvas.height = Math.round(t.height * scale / 2) * 2;
  const ctx = canvas.getContext("2d", {alpha:false});
  if (!ctx) throw Error("Không thể tạo khung hình.");
  const audio = new AudioContext();
  const output = audio.createMediaStreamDestination();
  const stream = canvas.captureStream(25);
  stream.addTrack(output.stream.getAudioTracks()[0]);
  const urls = new Map<string,string>();
  const player = document.createElement("video");
  player.playsInline = true;
  const gain = audio.createGain();
  audio.createMediaElementSource(player).connect(gain).connect(output);
  const chunks: Blob[] = [];
  let recorder: MediaRecorder | undefined;
  const clips = [...t.clips].sort((a,b) => a.start - b.start);
  const wait = (event: string) => new Promise<void>((resolve,reject) => {
    const timeout = AbortSignal.any([signal,AbortSignal.timeout(12000)]);
    function finish() {
      player.removeEventListener(event,finish);
      player.removeEventListener("error",finish);
      timeout.removeEventListener("abort",finish);
      if (timeout.aborted || player.error) reject(Error("Không thể giải mã video nguồn."));
      else resolve();
    }
    player.addEventListener(event,finish);
    player.addEventListener("error",finish);
    timeout.addEventListener("abort",finish);
  });
  try {
    await audio.resume();
    if (sources.reduce((n,s)=>n+s.byte_size,0) > 256*1024*1024) throw Error("Tổng dung lượng nguồn vượt 256 MiB.");
    for (const s of sources) {
      signal.throwIfAborted();
      progress("Đang kiểm tra nguồn " + (urls.size+1) + "/" + sources.length);
      const signed = await (await request("/api/marketing/video/source?id="+encodeURIComponent(s.id),{signal})).json();
      if (signed.source_version !== s.version) throw Error("Quyền sử dụng đã thay đổi.");
      const response = await fetch(signed.url,{signal,cache:"no-store",credentials:"omit",redirect:"error",referrerPolicy:"no-referrer"});
      if (!response.ok) throw Error("Không tải được video nguồn.");
      const bytes = await response.arrayBuffer();
      const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)), b=>b.toString(16).padStart(2,"0")).join("");
      if (bytes.byteLength !== s.byte_size || hash !== s.reported_sha256) throw Error("Tệp nguồn không khớp với bản đã duyệt.");
      urls.set(s.id,URL.createObjectURL(new Blob([bytes],{type:s.mime_type})));
    }
    const rec = recorder = new MediaRecorder(stream,{mimeType:"video/webm;codecs=vp8,opus",videoBitsPerSecond:3000000});
    rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
    let previous = 0;
    for (const clip of [...clips,null]) {
      signal.throwIfAborted();
      if (rec.state === "recording") rec.pause();
      player.pause();
      if (clip) {
        const loaded = wait("loadeddata");
        player.src = urls.get(clip.source_id)!;
        await loaded;
        if (player.duration + 0.05 < clip.out_point) throw Error("Tệp nguồn ngắn hơn đoạn đã chọn.");
        if (clip.in_point > 0) {
          const seeked = wait("seeked");
          player.currentTime = clip.in_point;
          await seeked;
        }
      }
      const end = clip ? clipEnd(clip) : t.duration;
      if (end <= previous) continue;
      if (rec.state === "inactive") rec.start();
      else rec.resume();
      let started = false;
      const begin = performance.now();
      while (true) {
        signal.throwIfAborted();
        if (document.hidden || player.error || rec.state === "inactive") throw Error("Hãy giữ tab video mở khi xuất.");
        const time = previous + (performance.now()-begin)/1000;
        if (time >= end) break;
        ctx.fillStyle = "#000";
        ctx.fillRect(0,0,canvas.width,canvas.height);
        if (clip && time >= clip.start) {
          const elapsed = time - clip.start;
          gain.gain.value = clip.muted ? 0 : clip.volume * Math.min(1,clip.fade_in ? elapsed/clip.fade_in : 1,clip.fade_out ? (end-time)/clip.fade_out : 1);
          if (!started) { await player.play(); started = true; }
          const ratio = (clip.fit === "cover" ? Math.max : Math.min)(canvas.width/player.videoWidth,canvas.height/player.videoHeight);
          const w = player.videoWidth*ratio, h = player.videoHeight*ratio;
          ctx.drawImage(player,(canvas.width-w)*clip.position_x,(canvas.height-h)*clip.position_y,w,h);
        }
        progress("Đang ghi WebM · " + Math.floor(100*time/t.duration) + "%");
        await new Promise(resolve => setTimeout(resolve, 32));
      }
      previous = end;
    }
    await new Promise<void>((resolve,reject) => {
      rec.onstop = () => resolve();
      rec.onerror = () => reject(Error("Không thể hoàn tất WebM."));
      rec.stop();
    });
    if (!chunks.length) throw Error("Không ghi được video.");
    return new Blob(chunks,{type:"video/webm"});
  } finally {
    if (recorder && recorder.state !== "inactive") recorder.stop();
    stream.getTracks().forEach(track=>track.stop());
    player.pause();
    player.removeAttribute("src");
    player.load();
    urls.forEach(url=>URL.revokeObjectURL(url));
    await audio.close();
  }
}
