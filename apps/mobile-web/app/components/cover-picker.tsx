import { useId, useRef, useState } from "react";
import { request } from "../data/api";

async function photoData(file: File) {
  if (file.size > 20 * 1024 * 1024) throw new Error("请选择不超过20MB的照片。");
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error("请选择 JPG、PNG 或 WebP 照片。");
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    try { await img.decode(); } catch { throw new Error("无法读取照片，请换一张 JPG、PNG 或 WebP 图片。"); }
    const ratio = Math.min(1, 1600 / img.naturalWidth, 1200 / img.naturalHeight);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.naturalWidth * ratio));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * ratio));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("浏览器暂不支持处理照片，请更换浏览器后重试。");
    context.fillStyle = "#fffcf7";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", .85).split(",")[1];
  } finally { URL.revokeObjectURL(url); }
}

export function CoverPicker({ value, onChange, onBusyChange, disabled = false }: {
  value?: string;
  onChange: (value: string) => void | Promise<unknown>;
  onBusyChange?: (busy: boolean) => void;
  disabled?: boolean;
}) {
  const id = useId(), input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const lock = useRef(false);
  async function change(file?: File) {
    if (lock.current || disabled) return;
    lock.current = true;
    setBusy(true); onBusyChange?.(true); setError("");
    try {
      const cover = file ? (await request<{cover: string}>("/covers", { image: await photoData(file) })).cover : "";
      await onChange(cover);
    } catch (e) { setError(e instanceof Error ? e.message : "照片未保存，请重试。"); }
    finally { lock.current = false; setBusy(false); onBusyChange?.(false); if (input.current) input.current.value = ""; }
  }
  return <section className="cover-picker" aria-labelledby={`${id}-title`}>
    <h3 id={`${id}-title`}>封面照片（选填）</h3>
    <p className="muted" id={`${id}-hint`}>建议上传4:3横图，也支持竖图。不上传则显示示意图。</p>
    {value && <img className="cover-preview" src={value} alt="已选择的封面照片" />}
    <input ref={input} id={id} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" tabIndex={-1}
      disabled={busy || disabled} aria-label="选择封面照片" aria-describedby={`${id}-hint`}
      onChange={(event) => { const file = event.target.files?.[0]; if (file) void change(file); }} />
    <div className="actions">
      <button type="button" className="btn secondary" disabled={busy || disabled} onClick={() => input.current?.click()}>{busy ? "正在保存照片…" : value ? "更换封面照片" : "上传封面照片"}</button>
      {value && <button type="button" className="inline-control" disabled={busy || disabled} onClick={() => void change()}>恢复示意图</button>}
    </div>
    {busy && <p role="status">正在处理照片，请稍候。</p>}
    {error && <p className="notice" role="alert">{error}</p>}
  </section>;
}
