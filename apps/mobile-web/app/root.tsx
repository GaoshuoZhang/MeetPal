import {
  Links,
  Meta,
  Scripts,
  isRouteErrorResponse,
  useRouteError,
} from "react-router";
import type { ReactNode } from "react";
import { ApiProvider } from "./data/store";
import Shell from "./components/shell";
import "./styles.css";

export function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-CN">
      <head>
        <meta charSet="utf-8" />
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1, viewport-fit=cover"
        />
        <meta name="theme-color" content="#FFFCF7" />
        <title>老友来</title>
        <link rel="icon" href="/images/logo.svg" type="image/svg+xml" />
        <Meta />
        <Links />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}
export function HydrateFallback() {
  return (
    <div className="loading-screen" role="status">
      <img src="/images/logo.svg" alt="" width="56" height="56" />
      <p>正在打开附近的邀约…</p>
    </div>
  );
}
export function ErrorBoundary() {
  const error = useRouteError();
  return (
    <main className="content-pad error-screen">
      <h1>
        {isRouteErrorResponse(error) && error.status === 404
          ? "这个页面找不到了"
          : "页面暂时没能打开"}
      </h1>
      <p>请重新打开，已提交的信息会保留。</p>
      <a className="btn" href="/">
        返回活动列表
      </a>
    </main>
  );
}
export default function App() {
  return (
    <ApiProvider>
      <Shell />
    </ApiProvider>
  );
}
