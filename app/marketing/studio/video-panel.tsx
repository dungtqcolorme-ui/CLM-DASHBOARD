"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import type { MarketingContent } from "@/lib/marketing/types";
import { Panel } from "../components";
import { useMarketing } from "../workspace";

const VideoWorkspace = dynamic(() => import("../video/workbench"), {
  loading: () => <p role="status">Đang mở Video Studio…</p>,
});

export function VideoPanel({ item }: { item: MarketingContent }) {
  const { data, phaseFiveAccessVersion } = useMarketing();
  const [open, setOpen] = useState(false);
  return <Panel title="Video Timeline Studio" action={<button type="button" aria-expanded={open}
    onClick={() => setOpen(!open)}>{open ? "Đóng Video Studio" : "Mở Video Studio"}</button>}>
    {open ? <VideoWorkspace key={phaseFiveAccessVersion + "/" + item.id} item={item}
      userId={data.profile.id} accessVersion={phaseFiveAccessVersion} />
      : <p className="mk-muted">Tải nguồn riêng tư, duyệt quyền và biên tập timeline cho nội dung này.</p>}
  </Panel>;
}
