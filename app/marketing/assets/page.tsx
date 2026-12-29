"use client";
import { useState } from "react";
import { PageHeader, Panel } from "../components";
import { AssetLibrary, TemplateLibrary } from "../creative/library";
import { BrandDna } from "../knowledge/dna";
export default function AssetsPage() {
  const [tab, setTab] = useState("assets");
  return <>
    <PageHeader title="Asset & Template Library" description="Quản lý tài nguyên, nguồn gốc, quyền sử dụng và lịch sử phiên bản." />
    <nav className="mk-tabs" aria-label="Thư viện tài nguyên">
      {[["assets", "Assets"], ["folders", "Drive Folders"], ["templates", "Templates"], ["brand", "Brand Kit"]].map(([key, label]) =>
        <button key={key} aria-current={tab === key ? "page" : undefined} onClick={() => setTab(key)}>{label}</button>)}
    </nav>
    {tab === "brand" ? <BrandDna /> : tab === "templates" ? <TemplateLibrary /> : tab === "folders" ?
      <Panel title="Nhập ảnh từ thư mục Google Drive">
        <p>Chọn thư mục Google Drive đã đồng bộ trên máy. CLM chỉ đọc danh sách tệp trên thiết bị và chưa tự đồng bộ với Drive trực tuyến.</p>
        <AssetLibrary key="folder" folder />
      </Panel> : <AssetLibrary key="assets" />}
  </>;
}
