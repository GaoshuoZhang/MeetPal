import { lazy, Suspense, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Alert, Button, ConfigProvider } from "antd";
import zhCN from "antd/locale/zh_CN";
import { api, ApiError } from "./api";
import Login from "./login";
import "./styles.css";
const Workbench = lazy(() => import("./workbench"));
function App() {
  const [authorized, setAuthorized] = useState<{ name: string } | false>(),
    [error, setError] = useState("");
  async function session() {
    setError("");
    try {
      const user = await api<{name:string}>("/auth/session");
      setAuthorized(user);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) setAuthorized(false);
      else setError((e as Error).message);
    }
  }
  useEffect(() => {
    void session();
  }, []);
  if (error)
    return (
      <main className="boot">
        <Alert type="error" title={error} />
        <Button onClick={() => void session()}>重新连接</Button>
      </main>
    );
  if (authorized === false) return <Login done={() => void session()} />;
  return (
    <Suspense
      fallback={
        <main className="boot" role="status">
          正在打开工作台…
        </main>
      }
    >
      {authorized ? (
        <Workbench initialSession={authorized} onSignedOut={() => setAuthorized(false)} />
      ) : (
        <main className="boot" role="status">
          正在确认登录状态…
        </main>
      )}
    </Suspense>
  );
}
createRoot(document.getElementById("root")!).render(
  <ConfigProvider locale={zhCN}>
    <App />
  </ConfigProvider>,
);
