import type { TimelineClip, TimelineOverlay, VideoProject, VideoSource, VideoWorkspace } from "@/lib/marketing/video-types";
import { videoPreflight } from "@/lib/marketing/video-domain";
import { activeClips, clipEnd, sourceTime } from "./timeline-model";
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
  for (const lane of [t.clips,t.audio]) {
    if (lane.some(c => activeClips(lane,c.start).length > 5))
      return "Hỗ trợ tối đa 5 clip hình và 5 clip âm thanh cùng lúc.";
  }
  return "";
}

function paintOverlay(ctx: CanvasRenderingContext2D, layer: TimelineOverlay, time: number) {
  if (time < layer.start || time >= layer.end) return;
  const entry = Math.min(1,(time-layer.start)/0.3);
  ctx.save();
  ctx.translate(layer.x,layer.y);
  if (layer.animation === "slide") ctx.translate((1-entry)*layer.width/2,0);
  if (layer.animation === "scale") {
    ctx.translate(layer.width/2,layer.height/2);
    ctx.scale(entry,entry);
    ctx.translate(-layer.width/2,-layer.height/2);
  }
  ctx.globalAlpha = layer.opacity * (layer.animation === "fade" ? entry : 1);
  ctx.fillStyle = layer.fill;
  if (layer.type === "shape") ctx.fillRect(0,0,layer.width,layer.height);
  else {
    ctx.beginPath();
    ctx.rect(0,0,layer.width,layer.height);
    ctx.clip();
    ctx.font = layer.font_size + "px " + getComputedStyle(document.body).fontFamily;
    ctx.textBaseline = "top";
    let y = 0;
    for (const paragraph of layer.text.split(/\r?\n/)) {
      let line = "";
      for (const word of paragraph.split(/(\s+)/)) {
        if (line && ctx.measureText(line+word).width > layer.width) {
          ctx.fillText(line,0,y);
          y += layer.font_size*1.3;
          line = "";
        }
        line += word;
      }
      ctx.fillText(line,0,y);
      y += layer.font_size*1.3;
      if (y >= layer.height) break;
    }
  }
  ctx.restore();
}

type Layer = { player: HTMLMediaElement; gain: GainNode; node: MediaElementAudioSourceNode };

function release(layer: Layer) {
  layer.player.pause();
  layer.node.disconnect();
  layer.gain.disconnect();
  layer.player.removeAttribute("src");
  layer.player.load();
}

function drawClip(ctx: CanvasRenderingContext2D, player: HTMLVideoElement, clip: TimelineClip, time: number) {
  const {width,height} = ctx.canvas;
  const blend = clip.transition_duration ? Math.min(1,(time-clip.start)/clip.transition_duration) : 1;
  const ratio = (clip.fit === "cover" ? Math.max : Math.min)(width/player.videoWidth,height/player.videoHeight);
  const w = player.videoWidth*ratio, h = player.videoHeight*ratio;
  ctx.save();
  if (clip.transition === "dissolve") ctx.globalAlpha = blend;
  if (clip.transition === "slide") ctx.translate((1-blend)*width,0);
  ctx.beginPath();
  ctx.rect(0,0,width,height);
  ctx.clip();
  ctx.drawImage(player,(width-w)*clip.position_x,(height-h)*clip.position_y,w,h);
  ctx.restore();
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
  const layers = new Map<string,Layer>();
  const chunks: Blob[] = [];
  let recorder: MediaRecorder | undefined;
  const all = [...t.clips,...t.audio];
  const boundaries = [...new Set([0,t.duration,...all.flatMap(c=>[c.start,clipEnd(c)])])]
    .filter(time=>time<=t.duration).sort((a,b)=>a-b);
  const wait = (player: HTMLMediaElement,event: string) => new Promise<void>((resolve,reject) => {
    signal.throwIfAborted();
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
    for (let index=0; index<boundaries.length-1; index++) {
      signal.throwIfAborted();
      const start = boundaries[index], end = boundaries[index+1];
      const video = activeClips(t.clips,start);
      const active = [...video,...activeClips(t.audio,start)];
      // Exclude decoder setup from the recorded timeline. Reuse continuing layers.
      if (rec.state === "recording") rec.pause();
      for (const [id,layer] of layers) {
        layer.player.pause();
        if (!active.some(c=>c.id===id)) {
          release(layer);
          layers.delete(id);
        }
      }
      await Promise.all(active.map(async clip => {
        let layer = layers.get(clip.id);
        if (!layer) {
          const player = document.createElement(video.includes(clip) ? "video" : "audio");
          if (player instanceof HTMLVideoElement) player.playsInline = true;
          const node = audio.createMediaElementSource(player), gain = audio.createGain();
          node.connect(gain).connect(output);
          layer = {player,gain,node};
          layers.set(clip.id,layer);
          const loaded = wait(player,"loadeddata");
          player.src = urls.get(clip.source_id)!;
          await loaded;
          if (player.duration+0.05 < clip.out_point) throw Error("Tệp nguồn ngắn hơn đoạn đã chọn.");
        }
        const position = sourceTime(clip,start);
        if (Math.abs(layer.player.currentTime-position)>0.008) {
          const seeked = wait(layer.player,"seeked");
          layer.player.currentTime = position;
          await seeked;
        }
        layer.gain.gain.value = 0;
      }));
      signal.throwIfAborted();
      await Promise.all(active.map(c=>layers.get(c.id)!.player.play()));
      if (rec.state === "inactive") rec.start();
      else rec.resume();
      const begin = performance.now();
      while (true) {
        signal.throwIfAborted();
        if (document.hidden || rec.state === "inactive") throw Error("Hãy giữ tab video mở khi xuất.");
        const time = start+(performance.now()-begin)/1000;
        if (time >= end) break;
        ctx.fillStyle = "#151721";
        ctx.fillRect(0,0,canvas.width,canvas.height);
        for (const clip of active) {
          const {player,gain} = layers.get(clip.id)!;
          if (player.error || player.readyState < 2) throw Error("Không thể phát một lớp nguồn.");
          gain.gain.value = clip.muted ? 0 : clip.volume * Math.min(1,
            clip.fade_in ? (time-clip.start)/clip.fade_in : 1,
            clip.fade_out ? (clipEnd(clip)-time)/clip.fade_out : 1);
          if (player instanceof HTMLVideoElement) drawClip(ctx,player,clip,time);
        }
        ctx.save();
        ctx.scale(canvas.width/t.width,canvas.height/t.height);
        for (const overlay of t.overlays) paintOverlay(ctx,overlay,time);
        ctx.restore();
        progress("Đang ghi WebM · " + Math.floor(100*time/t.duration) + "%");
        await new Promise(resolve => setTimeout(resolve,Math.min(32,(end-time)*1000)));
      }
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
    layers.forEach(release);
    urls.forEach(url=>URL.revokeObjectURL(url));
    await audio.close();
  }
}
