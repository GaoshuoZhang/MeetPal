import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Card, Tag } from "antd";

function App() {
  const [status, setStatus] = useState<"loading" | "online" | "offline">("loading");
  useEffect(() => {
    fetch("/api/v1/health", { signal: AbortSignal.timeout(4000) })
      .then((response) => setStatus(response.ok ? "online" : "offline"))
      .catch(() => setStatus("offline"));
  }, []);
  const labels = { loading: "连接中", online: "已连接", offline: "连接失败" };
  return (
    <main style={{ maxWidth: 760, margin: "64px auto", padding: "0 24px", fontFamily: "Work Sans, sans-serif" }}>
      <h1>我来 · 运营后台</h1>
      <Card title="开发环境">
        API 与数据库　<Tag color={status === "online" ? "green" : "default"} role="status">{labels[status]}</Tag>
      </Card>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
