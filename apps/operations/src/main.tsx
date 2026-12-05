import { lazy, Suspense, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Alert, Button, ConfigProvider } from "antd";
import zhCN from "antd/locale/zh_CN";
import { api, ApiError } from "./api";
import Login from "./login";
import "./styles.css";
const Workbench = lazy(() => import("./workbench"));
function App() {
  const [authorized, setAuthorized] = useState<boolean>(),
    [error, setError] = useState("");
  async function session() {
    setError("");
    try {
      await api("/auth/session");
      setAuthorized(true);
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
  if (authorized === false) return <Login done={() => setAuthorized(true)} />;
  return (
    <Suspense
      fallback={
        <main className="boot" role="status">
          正在打开工作台…
        </main>
      }
    >
      {authorized ? (
        <Workbench onSignedOut={() => setAuthorized(false)} />
      ) : (
        <main className="boot" role="status">
          正在确认登录状态…
        </main>
      )}
    </Suspense>
  );
}
createRoot(document.getElementById("root")!).render(
  <ConfigProvider
    locale={zhCN}
    theme={{
      token: {
        colorPrimary: "#a94718",
        colorInfo: "#a94718",
        colorBgLayout: "#f6f5f2",
        borderRadius: 8,
        fontFamily: 'Inter, "PingFang SC", "Microsoft YaHei", sans-serif',
      },
      components: {
        Menu: { itemSelectedBg: "#fff0e6" },
        Table: { headerBg: "#faf8f5" },
      },
    }}
  >
    <App />
  </ConfigProvider>,
);
