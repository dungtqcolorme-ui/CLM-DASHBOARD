"use client";
import {useEffect,useMemo,useRef,useState} from 'react';
import {FolderPicker} from './folder-picker';
import {Field,Panel} from '../components';
import {useMarketing} from '../workspace';
import type {CreativeAsset,CreativeTemplate} from '@/lib/marketing/creative-types';
import {decodeImage,useCreative,type CreativeController} from './use-creative';
import { createCalendarThumbnailQueue } from "@/lib/marketing/calendar-thumbnail-queue";
/* Private blob previews cannot use the public image optimizer. */
/* eslint-disable @next/next/no-img-element */
const previewQueue = createCalendarThumbnailQueue();
export function AssetPreview({asset,c}:{asset:CreativeAsset;c:CreativeController}) {
  const frame = useRef<HTMLDivElement>(null);
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const { request } = c;
  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    const abort = new AbortController();
    let object = "";
    const render = () => void previewQueue.run(abort.signal, async () => {
      setError("");
      const response = await request(`/api/marketing/creative/file?size=thumbnail&id=${asset.id}`, {signal: abort.signal});
      const blob = await response.blob();
      if (abort.signal.aborted) return;
      object = URL.createObjectURL(blob);
      setUrl(object);
    }).catch(error => { if (!abort.signal.aborted) setError(error.message); });
    const Observer = element.ownerDocument.defaultView?.IntersectionObserver;
    const observer = Observer ? new Observer(entries => {
      if (entries.some(entry => entry.isIntersecting)) { observer?.disconnect(); render(); }
    }) : null;
    if (observer) observer.observe(element); else render();
    return () => { observer?.disconnect(); abort.abort(); if (object) URL.revokeObjectURL(object); };
  }, [asset.id, asset.version, request, attempt]);
  return <div className="mk-asset-preview" ref={frame}>{url
    ? <img src={url} alt={asset.title} width={asset.width} height={asset.height} decoding="async" />
    : error ? <><small>{error}</small><button onClick={() => setAttempt(n => n + 1)}>Tải lại ảnh thu nhỏ</button></> : <small>Ảnh thu nhỏ</small>}</div>;
}
export function Templates({c,onApply}:{c:CreativeController;onApply?:(t:CreativeTemplate)=>void}){const {data,canWrite,manager}=useMarketing();const [reason,setReason]=useState(''),[message,setMessage]=useState('');return <Panel title="Templates"><p>Mẫu cá nhân giữ riêng tư. Mẫu chia sẻ cần người có quyền duyệt. Áp dụng thay toàn bộ scene, giữ caption.</p><Field label="Lý do duyệt template"><input value={reason} onChange={e=>setReason(e.target.value)}/></Field>{c.data?.templates.map(t=><article className="mk-panel" key={t.id}><strong>{t.title}</strong><p>{t.scope} · {t.status} · v{t.version}</p>{canWrite&&onApply&&<button onClick={()=>onApply(t)}>Áp dụng {t.title}</button>}{canWrite&&t.scope!=='personal'&&t.creator_id===data.profile.id&&['draft','rejected'].includes(t.status)&&<button onClick={()=>void c.command({action:'submit_template',id:t.id,expected_version:t.version}).then(()=>setMessage('Đã gửi duyệt template.'),e=>setMessage(e.message))}>Gửi duyệt template</button>}{manager&&t.status==='pending'&&(['approve','reject'] as const).map(decision=><button key={decision} disabled={!reason.trim()} onClick={()=>void c.command({action:'review_template',id:t.id,expected_version:t.version,decision,reason}).then(()=>setMessage('Đã cập nhật template.'),e=>setMessage(e.message))}>{decision==='approve'?'Duyệt template':'Từ chối template'}</button>)}</article>)}<p role="status">{message}</p></Panel>;}
export function AssetLibrary({folder=false}:{folder?:boolean}={}){const c=useCreative();const {data,selected,canWrite,manager}=useMarketing();const [query,setQuery]=useState(''),[rights,setRights]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);const [file,setFile]=useState<File|null>(null),[title,setTitle]=useState(''),[author,setAuthor]=useState(''),[provenance,setProvenance]=useState(''),[tags,setTags]=useState(''),[reason,setReason]=useState('');const campaign=data.campaigns.find(x=>x.id===selected);const [team,setTeam]=useState(campaign?.team_id||data.teams[0]?.id||'');
 const [limit,setLimit]=useState(24);
 const matches=(c.data?.assets ?? []).filter(a=>(!selected||!a.campaign_id||a.campaign_id===selected)&&(!rights||a.rights===rights)&&`${a.title} ${a.tags.join(' ')}`.toLowerCase().includes(query.toLowerCase()));
 const digestCounts=useMemo(()=>{
   const counts=new Map<string,number>();
   for(const asset of c.data?.assets ?? []) counts.set(asset.reported_sha256,(counts.get(asset.reported_sha256)??0)+1);
   return counts;
 },[c.data?.assets]);
 return <>{folder&&!canWrite&&<p>Bạn cần quyền chỉnh sửa để nhập ảnh.</p>}{canWrite && <details className="mk-details mk-upload" open={folder || undefined}><summary>{folder?"Chọn ảnh từ thư mục":"Upload ảnh gốc"}</summary><p>PNG/JPEG tối đa 8 MiB. Upload không tự cấp quyền sử dụng Facebook.</p>{canWrite&&<form className="mk-form" onSubmit={async e=>{e.preventDefault();if(!file)return;setBusy(true);try{if(!['image/png','image/jpeg'].includes(file.type)||file.size>8388608)throw Error('Chỉ PNG/JPEG tối đa 8 MiB.');const bitmap=await decodeImage(file);const width=bitmap.width,height=bitmap.height;bitmap.close();const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer())),v=>v.toString(16).padStart(2,'0')).join('');const reserved=await c.command<CreativeAsset>({action:'reserve_asset',team_id:campaign?.team_id||team,campaign_id:campaign?.id||null,title,filename:file.name,mime_type:file.type as 'image/png'|'image/jpeg',byte_size:file.size,width,height,reported_sha256:digest,provenance,author,event:'',tags:tags.split(',').map(x=>x.trim()).filter(Boolean)});await c.request(`/api/marketing/creative/upload?reservation=${reserved.id}`,{method:'POST',headers:{'Content-Type':file.type},body:file});await c.refresh();setMessage('Đã upload ảnh. Cần người duyệt quyền.');}catch(error){setMessage(error instanceof Error?error.message:'Upload thất bại.');}finally{setBusy(false);}}}><fieldset disabled={busy}><Field label="Team ảnh"><select value={campaign?.team_id||team} disabled={!!campaign} onChange={e=>setTeam(e.target.value)}>{data.teams.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></Field>{folder?<FolderPicker onPick={next=>{setFile(next);setMessage('');setTitle(next?.name.replace(/\.[^.]+$/,'').slice(0,180)??'');setProvenance('');}}/>:<Field label="File ảnh"><input required type="file" accept="image/png,image/jpeg" onChange={e=>setFile(e.target.files?.[0]||null)}/></Field>}<Field label="Tiêu đề ảnh"><input required maxLength={180} value={title} onChange={e=>setTitle(e.target.value)}/></Field><Field label="Tác giả ảnh"><input required maxLength={200} value={author} onChange={e=>setAuthor(e.target.value)}/></Field><Field label="Nguồn và bằng chứng quyền"><textarea required maxLength={2000} value={provenance} onChange={e=>setProvenance(e.target.value)}/></Field><Field label="Tags ảnh (phân cách bằng dấu phẩy)"><input value={tags} onChange={e=>setTags(e.target.value)}/></Field><button disabled={busy || (folder && !file)} type="submit">{busy?'Đang upload…':'Upload ảnh chờ duyệt'}</button></fieldset></form>}</details>}{c.error&&<p role="alert">{c.error}</p>}<Panel title="Tài nguyên và quyền"><div className="mk-filters"><Field label="Tìm ảnh / tag"><input value={query} onChange={e=>{setQuery(e.target.value);setLimit(24);}}/></Field><Field label="Lọc quyền ảnh"><select value={rights} onChange={e=>{setRights(e.target.value);setLimit(24);}}><option value="">Tất cả quyền</option>{['needs_review','approved','internal_only','revoked'].map(x=><option key={x}>{x}</option>)}</select></Field>{manager&&<Field label="Lý do review quyền ảnh"><input value={reason} maxLength={2000} onChange={e=>setReason(e.target.value)}/></Field>}</div><div className="mk-asset-grid">{matches.slice(0,limit).map(a=><article className="mk-asset-card" key={a.id}>{a.status==='ready'&&a.rights!=='revoked'&&<AssetPreview key={a.id+"/"+a.version} asset={a} c={c}/>}<h3>{a.title}</h3><p>{a.rights} · {a.status} · v{a.version} · {a.width}×{a.height}</p><p>{a.author} · {a.provenance}</p><p>{a.tags.join(', ')} · {a.allowed_channels.join(', ')||'Chưa cấp kênh'} · {a.valid_until||'Chưa đặt hạn'}</p>{(digestCounts.get(a.reported_sha256)||0)>1&&<p>Digest trùng (chỉ gợi ý; không xác minh quyền hoặc tính toàn vẹn).</p>}{manager&&(['approved','internal_only','revoked','needs_review'] as const).map(right=><button key={right} disabled={!reason.trim()||a.status!=='ready'} onClick={()=>void c.command({action:'review_asset',id:a.id,expected_version:a.version,rights:right,reason,allowed_channels:right==='approved'?['facebook','internal']:right==='internal_only'?['internal']:[],valid_until:null}).then(()=>setMessage('Đã cập nhật quyền ảnh.'),e=>setMessage(e.message))}>{right==='approved'?'Duyệt quyền Facebook':right==='revoked'?'Thu hồi ảnh':right==='internal_only'?'Chỉ dùng nội bộ':'Yêu cầu review lại'}</button>)}</article>)}</div>{matches.length>limit&&<button onClick={()=>setLimit(n=>n+24)}>Xem thêm ảnh ({matches.length-limit})</button>}{c.data&&!matches.length&&<p>Không có ảnh phù hợp.</p>}<p role="status">{message}</p></Panel></>;}
export function TemplateLibrary(){const c=useCreative();return <>{c.error&&<p role="alert">{c.error}</p>}<Templates c={c}/></>;}
