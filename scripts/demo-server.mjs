import { createServer, request as httpRequest } from "node:http";
import { spawn } from "node:child_process";
import { createReadStream, promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const apiPort = 14310;
const services = [
  { name: "居民客户端", port: 14311, dir: path.join(root, "apps/mobile-web/build/client"), defaultCity: true },
  { name: "运营后台", port: 14312, dir: path.join(root, "apps/operations/dist"), defaultCity: false },
];
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".ico": "image/x-icon", ".woff2": "font/woff2", ".woff": "font/woff", ".ttf": "font/ttf" };
const servers = [];
let api;
let shuttingDown = false;

function proxy(req, res) {
  const upstream = httpRequest({ hostname: "127.0.0.1", port: apiPort, path: req.url, method: req.method, headers: req.headers }, incoming => {
    res.writeHead(incoming.statusCode || 502, incoming.headers);
    incoming.pipe(res);
  });
  upstream.on("error", () => { if (!res.headersSent) res.writeHead(502, { "Content-Type": "text/plain; charset=utf-8" }); res.end("演示接口暂时不可用，请查看启动窗口。"); });
  req.pipe(upstream);
}
async function serve(req, res, service) {
  let pathname;
  try { pathname = decodeURIComponent(new URL(req.url || "/", "http://127.0.0.1").pathname); }
  catch { res.writeHead(400).end(); return; }
  if (pathname === "/api" || pathname.startsWith("/api/")) { proxy(req, res); return; }
  if (pathname.includes("\\") || pathname.includes("\0")) { res.writeHead(400).end(); return; }
  if (pathname.split("/").some(part => part.startsWith("."))) { res.writeHead(404).end(); return; }
  let target = path.resolve(service.dir, `.${pathname}`);
  const relative = path.relative(service.dir, target);
  if (relative.startsWith("..") || path.isAbsolute(relative)) { res.writeHead(403).end(); return; }
  try {
    const stat = await fs.stat(target);
    if (stat.isDirectory()) target = path.join(target, "index.html");
    else if (!stat.isFile()) { res.writeHead(404).end(); return; }
  } catch {
    if (path.extname(pathname)) { res.writeHead(404).end(); return; }
    target = path.join(service.dir, "index.html");
  }
  try {
    const type = mime[path.extname(target).toLowerCase()] || "application/octet-stream";
    res.writeHead(200, { "Content-Type": type, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
    if (service.defaultCity && path.basename(target) === "index.html") {
      const html = await fs.readFile(target, "utf8");
      const script = `<script>try{if(!localStorage.getItem('meetpal-city')&&!localStorage.getItem('meetpal-last-located-city'))localStorage.setItem('meetpal-city','海口市')}catch{}</script>`;
      res.end(html.replace("</head>", `${script}</head>`));
    } else createReadStream(target).on("error", () => res.destroy()).pipe(res);
  } catch { if (!res.headersSent) res.writeHead(500); res.end(); }
}
function listen(server, port) {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => { server.removeListener("error", reject); resolve(); });
  });
}
function health() {
  return new Promise(resolve => {
    const req = httpRequest({ hostname: "127.0.0.1", port: apiPort, path: "/api/v1/health", timeout: 1500 }, response => {
      let body = "";
      response.on("data", chunk => { body += chunk; });
      response.on("end", () => { try { const data = JSON.parse(body); resolve(response.statusCode === 200 && data.database === "up"); } catch { resolve(false); } });
    });
    req.on("timeout", () => req.destroy()); req.on("error", () => resolve(false)); req.end();
  });
}
function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const server of servers) server.close();
  if (api && !api.killed) api.kill();
  process.exitCode = code;
}
async function main() {
  for (const service of services) {
    await fs.access(path.join(service.dir, "index.html"));
    const server = createServer((req, res) => { void serve(req, res, service); });
    servers.push(server);
    await listen(server, service.port);
  }
  api = spawn(process.execPath, ["dist/main.js"], {
    cwd: path.join(root, "apps/api"), env: { ...process.env, MEETPAL_DEMO: "1", MEETPAL_DEMO_API_PORT: String(apiPort) },
    stdio: ["ignore", "pipe", "pipe"], windowsHide: true,
  });
  api.stdout.on("data", chunk => process.stdout.write(chunk));
  api.stderr.on("data", chunk => process.stderr.write(chunk));
  api.on("error", error => { console.error("演示接口启动失败：", error.message); shutdown(1); });
  api.on("exit", code => { if (!shuttingDown) { console.error(`演示接口已退出（${code}）。`); shutdown(1); } });
  let ready = false;
  for (let attempt = 0; attempt < 60 && !shuttingDown; attempt++) {
    if (await health()) { ready = true; break; }
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  if (!ready) throw new Error("演示接口或数据库未能就绪，请查看上方错误。");
  console.log("\n演示已启动（仅本机访问）");
  console.log("居民客户端：http://127.0.0.1:14311");
  console.log("运营后台：  http://127.0.0.1:14312");
  console.log("演示管理员：admin / MeetPalDemo2026!");
  console.log("关闭此窗口或按 Ctrl+C 结束演示。\n");
  if (process.platform === "win32" && process.env.MEETPAL_DEMO_NO_BROWSER !== "1") {
    for (const url of ["http://127.0.0.1:14311", "http://127.0.0.1:14312"]) {
      const browser = spawn("rundll32.exe", ["url.dll,FileProtocolHandler", url], { stdio: "ignore", windowsHide: true });
      browser.on("error", () => {});
    }
  }
}
process.on("SIGINT", () => shutdown());
process.on("SIGTERM", () => shutdown());
process.on("exit", () => { if (api && !api.killed) api.kill(); });
main().catch(error => { console.error("演示启动失败：", error.message); shutdown(1); });
