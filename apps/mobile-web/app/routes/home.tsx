import type { Route } from "./+types/home";

export function meta() {
  return [{ title: "我来 · 海南邻里约伴" }];
}

export async function loader() {
  try {
    const response = await fetch("http://127.0.0.1:4310/api/v1/health", {
      signal: AbortSignal.timeout(4000),
    });
    return { connected: response.ok };
  } catch {
    return { connected: false };
  }
}

export default function Home({ loaderData }: Route.ComponentProps) {
  return (
    <main className="mx-auto min-h-screen max-w-xl bg-stone-50 px-6 pt-16 text-stone-900">
      <header className="border-b border-teal-800 pb-5">
        <h1 className="text-4xl font-bold">我来</h1>
        <p className="mt-3 text-xl">海南邻里约伴</p>
      </header>
      <p className="mt-8 text-lg" role="status">
        {loaderData.connected ? "本地服务已连接" : "本地服务暂时无法连接"}
      </p>
    </main>
  );
}
