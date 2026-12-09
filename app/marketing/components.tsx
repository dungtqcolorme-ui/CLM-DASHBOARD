"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import type { ContentInput, MarketingCampaign, MarketingContent, MarketingCommand } from "@/lib/marketing/types";
import { Icon, MarketingError, useMarketing } from "./workspace";
import { canAdoptServerDraft } from "./knowledge/draft-refresh";
import { discardDraftIfUnchanged, readDraft, useMountedEditor } from "./draft-cache";
import { utcToVietnamLocal, vietnamLocalToUtc } from "@/lib/marketing/domain";

export const labels: Record<string, string> = { draft: "Bản nháp", pending_activation: "Chờ kích hoạt", active: "Đang hoạt động", paused: "Tạm dừng", emergency_hold: "Dừng khẩn cấp", completed: "Đã hoàn thành", archived: "Đã lưu trữ", in_review: "Đang chờ duyệt", changes_requested: "Cần chỉnh sửa", approved: "Đã duyệt", scheduled: "Meta đã xác nhận lịch", published: "Đã xuất bản", failed: "Xuất bản lỗi", cancelled: "Đã hủy", not_started: "Chưa bắt đầu", writing: "Đang viết", designing: "Đang thiết kế", editing: "Đang biên tập", ready: "Sẵn sàng", seasonal: "Theo mùa", always_on: "Duy trì liên tục" };
export const lines = ["ColorMAP", "Sharing", "Meme", "InsideME"] as const;
export function Badge({ status }: { status: string }) { return <span className={`mk-badge mk-status-${status}`}>{labels[status] || status}</span>; }
export function PageHeader({ title, description, action, eyebrow }: { title: string; description: string; action?: ReactNode; eyebrow?: string }) { return <div className="mk-page-head"><div>{eyebrow && <span className="mk-eyebrow">{eyebrow}</span>}<h1>{title}</h1><p>{description}</p></div>{action && <div className="mk-actions">{action}</div>}</div>; }
export function Panel({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) { return <section className="mk-panel"><div className="mk-panel-head"><h2>{title}</h2>{action}</div><div className="mk-panel-body">{children}</div></section>; }
export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) { return <div className="mk-empty"><Icon /><h2>{title}</h2>{children && <p>{children}</p>}{action}</div>; }
export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) { return <label className="mk-field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>; }
export function dateTime(value: string | null) { return value ? new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(value)) : "Chưa đặt"; }
export const localDateTime = utcToVietnamLocal;
export const utcDateTime = vietnamLocalToUtc;

export function CampaignRows({ campaigns }: { campaigns: MarketingCampaign[] }) {
  const { data, href } = useMarketing();
  const byCampaign = new Map<string, { total: number; ready: number }>();
  for (const item of data.contentItems) {
    const counts = byCampaign.get(item.campaign_id) ?? { total: 0, ready: 0 };
    counts.total += 1;
    if (item.production_status === "ready") counts.ready += 1;
    byCampaign.set(item.campaign_id, counts);
  }
  const teamNames = new Map(data.teams.map(team => [team.id, team.name]));
  if (!campaigns.length) return <Empty title="Chưa có Campaign phù hợp">Tạo Campaign đầu tiên hoặc thay đổi bộ lọc để xem công việc của team.</Empty>;
  return <div className="mk-table-wrap"><table className="mk-table"><thead><tr><th>Campaign</th><th>Team / Loại</th><th>Trạng thái</th><th>Nội dung</th><th>Thời gian</th></tr></thead><tbody>{campaigns.map((c) => { const counts = byCampaign.get(c.id); return <tr key={c.id}><td><Link className="mk-title-link" href={href(`/marketing/campaigns/${c.id}`)}>{c.name}</Link><small>{c.objective || "Chưa ghi mục tiêu"}</small></td><td>{teamNames.get(c.team_id) || "Team"}<small>{labels[c.kind]}</small></td><td><Badge status={c.status} /></td><td>{counts?.total ?? 0} bài<small>{counts?.ready ?? 0} sẵn sàng sản xuất</small></td><td>{c.start_date || "Chưa đặt"}<small>đến {c.end_date || "chưa đặt"}</small></td></tr>; })}</tbody></table></div>;
}

export function ContentRows({ items }: { items: MarketingContent[] }) { const { data, href } = useMarketing(); const names = new Map(data.campaigns.map(c => [c.id,c.name])); if (!items.length) return <Empty title="Chưa có nội dung">Bản nháp được tạo trong Campaign hoặc Creative Studio sẽ xuất hiện tại đây.</Empty>; return <div className="mk-table-wrap"><table className="mk-table"><thead><tr><th>Nội dung</th><th>Sản xuất</th><th>Xuất bản</th><th>Lịch đề xuất · giờ VN</th></tr></thead><tbody>{items.map((i) => <tr key={i.id}><td><Link className="mk-title-link" href={href(`/marketing/studio?content=${i.id}&campaign=${i.campaign_id}`)}>{i.title}</Link><small>{i.content_line} · {names.get(i.campaign_id) || "Campaign"}</small></td><td><Badge status={i.production_status} /></td><td><Badge status={i.publishing_status} /></td><td>{dateTime(i.proposed_publish_at)}<small>Chỉ là kế hoạch trong ứng dụng</small></td></tr>)}</tbody></table></div>; }

export function CommandButton({ command, children, primary = false }: { command: MarketingCommand; children: ReactNode; primary?: boolean }) { const { command: run, data } = useMarketing(); const [pending, setPending] = useState(false); const [error, setError] = useState(""); return <div className="mk-inline-action"><button type="button" className={primary ? "mk-primary" : ""} disabled={pending} onClick={async () => { setPending(true); setError(""); try { if (["submit_activation", "activate_campaign"].includes(command.action) && "id" in command && sessionStorage.getItem(`clm-marketing-plan-${data.profile.id}-${command.id}`)) throw new Error("Content Plan còn thay đổi chưa lưu. Mở Content Plan để lưu hoặc xử lý xung đột trước khi gửi/kích hoạt."); await run(command); } catch (e) { setError(e instanceof Error ? e.message : "Không thể thực hiện."); } finally { setPending(false); } }}>{pending ? "Đang xử lý…" : children}</button>{error && <small className="mk-error" role="alert">{error}</small>}</div>; }



export function Capability({ name, title, children }: { name: "meta" | "drive" | "agent" | "render"; title?: string; children?: ReactNode }) { const { data } = useMarketing(); const cap = data.capabilities[name]; return <div className="mk-capability"><span className="mk-connection">{name === "meta" ? "Chưa bật xuất bản" : cap.status === "not_connected" ? "Chưa kết nối" : "Chưa cấu hình"}</span><h3>{title || cap.label}</h3><p>{cap.detail}</p>{children}</div>; }

export function ContentEditor({ item, campaignId, onSaved }: { item?: MarketingContent; campaignId?: string; onSaved?: (id: string) => void }) {
  const { data, selected, canWrite, command, refresh } = useMarketing();
  const mounted = useMountedEditor();
  const draftKey = `clm-marketing-content-${data.profile.id}-${item?.id || campaignId || selected || "new"}`;
  const initial: ContentInput = { campaign_id: item?.campaign_id || campaignId || selected || "", title: item?.title || "", caption: item?.caption || "", content_line: item?.content_line || "Sharing", assignee_id: item?.assignee_id || null, production_status: item?.production_status || "not_started", production_due_at: item?.production_due_at || null, review_due_at: item?.review_due_at || null, proposed_publish_at: item?.proposed_publish_at || null };
  const [form, setForm] = useState(initial); const [version, setVersion] = useState(item?.version || 0); const [dirty, setDirty] = useState(false); const [pending, setPending] = useState(false); const [message, setMessage] = useState(""); const [conflict, setConflict] = useState(false);
  // Adopt server content changes only when no caption draft is being edited or saved.
  useEffect(() => {
    if (item && !pending && canAdoptServerDraft(item.version, version, dirty, readDraft(draftKey))) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setForm({ campaign_id: item.campaign_id, title: item.title, caption: item.caption, content_line: item.content_line, assignee_id: item.assignee_id, production_status: item.production_status, production_due_at: item.production_due_at, review_due_at: item.review_due_at, proposed_publish_at: item.proposed_publish_at });
      setVersion(item.version);
    }
  }, [item, dirty, pending, draftKey, version]);
  const currentCampaign = data.campaigns.find((c) => c.id === (item?.campaign_id || form.campaign_id));
  const editable = canWrite && (!currentCampaign || ["draft", "active"].includes(currentCampaign.status)) && (!item || ["draft", "changes_requested"].includes(item.publishing_status));
  const update = <K extends keyof ContentInput>(key: K, value: ContentInput[K]) => { const next = { ...form, [key]: value }; setForm(next); setDirty(true); setMessage("Chưa lưu · bản nháp được giữ trong phiên này"); try { sessionStorage.setItem(draftKey, JSON.stringify({ form: next, version })); } catch { /* Editor remains usable without storage. */ } };
  // Restore an external, per-user browser draft after the editor mounts.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { try { const saved = sessionStorage.getItem(draftKey); if (saved) { const parsed = JSON.parse(saved); setForm(parsed.form); setVersion(parsed.version); setDirty(true); setMessage("Đã khôi phục thay đổi chưa lưu từ phiên này."); } } catch { /* Ignore invalid local drafts. */ } }, [draftKey]);
  useEffect(() => { const warn = (e: BeforeUnloadEvent) => { if (dirty) { e.preventDefault(); e.returnValue = ""; } }; window.addEventListener("beforeunload", warn); return () => window.removeEventListener("beforeunload", warn); }, [dirty]);
  const save = async () => { const savingDraft = readDraft(draftKey); setPending(true); setMessage(""); try { const { campaign_id, ...changes } = form; const result = await command<MarketingContent>(item ? { action: "update_content", id: item.id, expected_version: version, ...changes } : { action: "create_content", campaign_id, ...changes }); if (!mounted.current) return; setVersion(result.version); setDirty(false); setConflict(false); setMessage(`Đã lưu phiên bản ${result.version}`); discardDraftIfUnchanged(draftKey, savingDraft); onSaved?.(result.id); } catch (e) { if (!mounted.current) return; setMessage(e instanceof Error ? e.message : "Không thể lưu."); setConflict(e instanceof MarketingError && e.status === 409); } finally { if (mounted.current) setPending(false); } };
  return <form className="mk-form" onSubmit={(e) => { e.preventDefault(); void save(); }}><fieldset disabled={!editable || pending}>
    {!item && <Field label="Campaign"><select required value={form.campaign_id} onChange={(e) => update("campaign_id", e.target.value)}><option value="">Chọn Campaign</option>{data.campaigns.filter((c) => ["draft", "active"].includes(c.status)).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>}
    <Field label="Tên nội dung"><input required maxLength={180} value={form.title} onChange={(e) => update("title", e.target.value)} /></Field>
    <div className="mk-form-grid"><Field label="Tuyến bài"><select value={form.content_line} onChange={(e) => update("content_line", e.target.value as ContentInput["content_line"])}>{lines.map((line) => <option key={line}>{line}</option>)}</select></Field><Field label="Tiến độ sản xuất"><select value={form.production_status} onChange={(e) => update("production_status", e.target.value as ContentInput["production_status"])}>{["not_started", "writing", "designing", "editing", "ready"].map((s) => <option key={s} value={s}>{labels[s]}</option>)}</select></Field></div>
    <Field label="Caption" hint="Bản nháp văn bản; thiết kế ảnh được lưu riêng trong Creative Workbench."><textarea className="mk-caption" rows={10} maxLength={12000} value={form.caption} onChange={(e) => update("caption", e.target.value)} /></Field>
    <Field label="Người phụ trách (UUID)" hint="Để trống nếu chưa phân công. Người phụ trách phải thuộc team của Campaign."><input value={form.assignee_id || ""} placeholder="UUID tài khoản trong team" pattern="[0-9a-fA-F-]{36}" onChange={(e) => update("assignee_id", e.target.value || null)} /></Field>
    <div className="mk-form-grid">{([["production_due_at", "Hạn sản xuất"], ["review_due_at", "Hạn gửi duyệt"], ["proposed_publish_at", "Giờ đăng đề xuất"]] as const).map(([key, label]) => <Field key={key} label={`${label} · giờ Việt Nam`}><input type="datetime-local" value={localDateTime(form[key])} onChange={(e) => update(key, utcDateTime(e.target.value))} /></Field>)}</div>
    {canWrite && <button type="submit" className="mk-primary" disabled={!editable || pending || (!!item && !dirty)}>{pending ? "Đang lưu…" : item ? "Lưu thay đổi" : "Tạo bản nháp"}</button>}
  </fieldset><div className={conflict ? "mk-notice mk-error" : "mk-save-state"} role="status">{message}{conflict && <><p>Phiên bản trên máy chủ đã thay đổi. Nội dung của bạn vẫn được giữ. Sao chép trước khi tải lại phiên bản mới.</p><button type="button" onClick={() => void navigator.clipboard.writeText(JSON.stringify(form, null, 2)).then(() => setMessage("Đã sao chép nội dung chưa lưu."), () => setMessage("Không thể truy cập clipboard. Bạn có thể chọn và sao chép trực tiếp nội dung."))}>Sao chép thay đổi</button><button type="button" onClick={() => void refresh().then(() => setMessage("Đã tải phiên bản mới. Sao chép thay đổi nếu cần trước khi dùng phiên bản máy chủ."), (e) => setMessage(e instanceof Error ? e.message : "Không tải được phiên bản mới."))}>Lấy phiên bản mới</button><button type="button" disabled={!item || item.version === version} onClick={() => { if (item) { setForm(initial); setVersion(item.version); setDirty(false); setConflict(false); setMessage("Đã dùng phiên bản mới từ máy chủ."); try { sessionStorage.removeItem(draftKey); } catch { /* Optional storage. */ } } }}>Dùng phiên bản máy chủ v{item?.version}</button></>}</div>{!editable && <p className="mk-muted">{!canWrite ? "Bạn có quyền xem nội dung." : "Nội dung hoặc Campaign đang khóa. Chỉ sửa bản nháp/cần chỉnh sửa trong Campaign Bản nháp/Đang hoạt động."}</p>}{item && !dirty && editable && form.caption.trim() && <CommandButton primary command={{ action: "submit_review", id: item.id, expected_version: version }}>Gửi duyệt</CommandButton>}{dirty && <p className="mk-muted">Lưu nội dung trước khi gửi duyệt.</p>}</form>;
}
