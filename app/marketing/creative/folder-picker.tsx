"use client";

import { useState } from "react";
import { Field } from "../components";

export function FolderPicker({ onPick }: { onPick: (file: File | null) => void }) {
  const [files, setFiles] = useState<File[]>([]);
  const [choice, setChoice] = useState("");
  const [summary, setSummary] = useState("");
  return <>
    <Field label="Thư mục trên máy">
      <input type="file" {...{ webkitdirectory: "" }} multiple onChange={event => {
        const all = Array.from(event.currentTarget.files ?? []);
        const images = all.filter(file => ["image/png", "image/jpeg"].includes(file.type)
          && file.size > 0 && file.size <= 8388608 && !file.webkitRelativePath.split("/").some(part => part.startsWith(".")))
          .sort((a, b) => a.webkitRelativePath.localeCompare(b.webkitRelativePath, "vi", { numeric: true }));
        setFiles(images);
        setChoice("");
        onPick(null);
        setSummary(`Có ${images.length} ảnh phù hợp trong ${all.length} tệp. Chỉ ảnh bạn chọn và xác nhận mới được tải lên.`);
      }} />
    </Field>
    <p role="status" className="mk-muted">{summary}</p>
    {files.length > 0 && <Field label="Ảnh trong thư mục">
      <select required value={choice} onChange={event => {
        const index = event.currentTarget.value;
        setChoice(index);
        onPick(index === "" ? null : files[Number(index)]);
      }}>
        <option value="">Chọn một ảnh</option>
        {files.map((file, index) => <option key={index} value={index}>{file.webkitRelativePath}</option>)}
      </select>
    </Field>}
  </>;
}
