import type { TimelineCaption, TimelineClip } from "@/lib/marketing/video-types";

function seconds(value: string) {
  const match = /^(\d{2}):([0-5]\d):([0-5]\d)[,.](\d{3})$/.exec(value);
  if (!match) throw Error("Mốc thời gian SRT không hợp lệ.");
  return +match[1] * 3600 + +match[2] * 60 + +match[3] + +match[4] / 1000;
}

export function importSrt(text: string, clip: TimelineClip, existing: TimelineCaption[]) {
  if (clip.locked) throw Error("Mở khóa clip trước khi nhập.");
  const cues: TimelineCaption[] = [];
  const blocks = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").trim().split(/\n[ \t]*\n+/);
  for (const block of blocks) {
    const lines = block.trim().split("\n");
    if (/^\d+$/.test(lines[0])) lines.shift();
    const range = lines.shift()?.trim().split(/\s+-->\s+/);
    const content = lines.join("\n").trim();
    if (range?.length !== 2 || !content || content.length > 1000 || content.includes("\0")) throw Error("Kiểm tra lại nội dung và định dạng SRT.");
    const from = seconds(range[0]), to = seconds(range[1]);
    if (to <= from) throw Error("Phụ đề phải kết thúc sau khi bắt đầu.");
    if (to <= clip.in_point || from >= clip.out_point) continue;
    const start = Math.max(clip.start, Number((clip.start + Math.max(from, clip.in_point) - clip.in_point).toFixed(6)));
    const end = Math.min(clip.start + clip.out_point - clip.in_point, Number((clip.start + to - clip.in_point).toFixed(6)));
    if (end <= start || Math.round(end * 1000) <= Math.round(start * 1000)) continue;
    if (existing.length + cues.length >= 200) throw Error("Timeline chỉ hỗ trợ tối đa 200 phụ đề.");
    if ([...existing, ...cues].some(c => c.source_id === clip.source_id && c.start < end - 1e-7 && c.end > start + 1e-7))
      throw Error("Phụ đề bị chồng thời gian trên cùng nguồn. Chưa thêm dòng nào.");
    cues.push({id: crypto.randomUUID(), source_id: clip.source_id, text: content, start, end, manually_verified: false, locked: false});
  }
  if (!cues.length) throw Error("Không có phụ đề nằm trong đoạn đã chọn.");
  return cues.sort((a,b) => a.start - b.start);
}

function stamp(value: number) {
  return new Date(Math.round(value * 1000)).toISOString().slice(11,23).replace(".", ",");
}

export function exportSrt(captions: TimelineCaption[]) {
  if (!captions.length || captions.some(c => !c.manually_verified || !c.text.trim() || Math.round(c.start*1000) >= Math.round(c.end*1000)))
    throw Error("Kiểm tra nội dung và thời gian từng phụ đề trước khi tải.");
  return [...captions].sort((a,b) => a.start-b.start).map((c,i) =>
    (i+1) + "\r\n" + stamp(c.start) + " --> " + stamp(c.end) + "\r\n" +
    c.text.trim().replace(/\r\n?/g,"\n").replace(/\n\s*\n/g,"\n").replace(/\n/g,"\r\n")
  ).join("\r\n\r\n") + "\r\n";
}
