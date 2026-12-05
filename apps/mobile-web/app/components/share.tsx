import { useState } from "react";
import { Notice } from "./ui";
export function ShareButton({ href, title }: { href: string; title: string }) {
  const [message, setMessage] = useState("");
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <>
      <button
        className="btn secondary"
        disabled={busy}
        onClick={async () => {
          const link = new URL(href, window.location.origin).href;
          setBusy(true);
          setMessage("");
          setUrl("");
          try {
            if (navigator.share) {
              try {
                await navigator.share({ title, url: link });
                setMessage("已完成分享。");
                return;
              } catch (error) {
                if (
                  error instanceof DOMException &&
                  error.name === "AbortError"
                )
                  return;
              }
            }
            try {
              await navigator.clipboard.writeText(link);
              setMessage("链接已复制，可以发给想一起参加的邻居。");
            } catch {
              setUrl(link);
            }
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? "正在分享…" : "分享邀约，邀邻居一起"}
      </button>
      <Notice>{message}</Notice>
      {url ? (
        <label className="field">
          长按或选中复制链接
          <input
            name="shareUrl"
            autoComplete="off"
            readOnly
            value={url}
            onFocus={(e) => e.target.select()}
          />
        </label>
      ) : null}
    </>
  );
}
