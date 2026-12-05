import { createServer, request } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = fileURLToPath(new URL("../build/client/", import.meta.url));
const port = Number(process.env.PORT || 4313);
const mime = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".json": "application/json",
};
try {
  await stat(path.join(root, "index.html"));
} catch {
  console.error("请先执行 pnpm --filter @meetpal/mobile-web build");
  process.exit(1);
}
createServer(async (req, res) => {
  if (req.url.startsWith("/api/")) {
    const upstream = request(
      {
        hostname: "127.0.0.1",
        port: 4310,
        path: req.url,
        method: req.method,
        headers: { ...req.headers, host: "127.0.0.1:4310" },
      },
      (reply) => {
        res.writeHead(reply.statusCode, reply.headers);
        reply.pipe(res);
      },
    );
    upstream.on("error", () => {
      if (!res.headersSent)
        res.writeHead(502, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ message: "API暂时无法连接。" }));
    });
    req.pipe(upstream);
    return;
  }
  try {
    const pathname = decodeURIComponent(
      new URL(req.url, "http://localhost").pathname,
    );
    const target = path.resolve(root, `.${pathname}`);
    if (
      target !== path.resolve(root) &&
      !target.startsWith(path.resolve(root) + path.sep)
    ) {
      res.writeHead(403).end();
      return;
    }
    let file = target;
    try {
      if (!(await stat(file)).isFile()) file = path.join(root, "index.html");
    } catch {
      if (path.extname(pathname)) {
        res.writeHead(404).end();
        return;
      }
      file = path.join(root, "index.html");
    }
    const body = await readFile(file);
    res
      .writeHead(200, {
        "Content-Type": mime[path.extname(file)] || "application/octet-stream",
        "Cache-Control": "no-cache",
      })
      .end(body);
  } catch {
    res.writeHead(400).end("Bad request");
  }
}).listen(port, "127.0.0.1", () =>
  console.log(`老友来客户端预览：http://127.0.0.1:${port}`),
);
