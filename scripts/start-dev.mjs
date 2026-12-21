import { existsSync, readdirSync } from "node:fs";
import net from "node:net";
import { spawn, spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readDevConfig, devEnvironment } from "./dev-config.mjs";
import { stopProcessTree } from "./process-tree.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const corepack = path.join(path.dirname(process.execPath), "node_modules", "corepack", "dist", "corepack.js");
const systemEnv = { ...process.env, NODE_ENV: "development", COREPACK_ENABLE_DOWNLOAD_PROMPT: "0" };
let runner;
let stopping = false;
function run(command, args, env) {
  const result = spawnSync(command, args, { cwd: root, env, stdio: "inherit", windowsHide: true });
  if (result.error || result.status !== 0) throw new Error("依赖或服务准备失败，请查看上方提示。");
}
function portAvailable(port, host) {
  return new Promise(resolve => {
    const server = net.createServer();
    server.once("error", () => resolve(false));
    server.listen(port, host, () => server.close(() => resolve(true)));
  });
}
function reachable(host, port) {
  return new Promise(resolve => {
    const socket = net.createConnection({ host, port });
    let done = false;
    const finish = ok => { if (done) return; done = true; socket.destroy(); resolve(ok); };
    socket.setTimeout(2500); socket.once("connect", () => finish(true));
    socket.once("timeout", () => finish(false)); socket.once("error", () => finish(false));
  });
}
async function checkDatabase(config) {
  const requireApi = createRequire(path.join(root, "apps/api/package.json"));
  const { PrismaMariaDb } = requireApi("@prisma/adapter-mariadb");
  let adapter;
  try {
    adapter = await new PrismaMariaDb({
      host: config.host, port: config.port, user: config.user, password: config.password,
      database: config.database, connectionLimit: 1, acquireTimeout: 3000,
      allowPublicKeyRetrieval: config.host === "127.0.0.1",
    }).connect();
    await adapter.queryRaw({ sql: "SELECT 1", args: [], argTypes: [] });
  } catch {
    if (adapter) await adapter.dispose().catch(() => {});
    throw new Error("MySQL 连接或认证失败。请检查 .env 中的地址、账号、密码及数据库是否存在；脚本未修改数据库配置。");
  }
  try {
    const lock = await adapter.queryRaw({ sql: "SELECT id FROM MutationLock WHERE id = 1", args: [], argTypes: [] });
    if (!lock.rows.length) throw new Error("missing lock");
    const result = await adapter.queryRaw({ sql: "SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL", args: [], argTypes: [] });
    const applied = new Set(result.rows.map(row => String(row[0])));
    const required = readdirSync(path.join(root, "apps/api/prisma/migrations"), { withFileTypes: true })
      .filter(entry => entry.isDirectory()).map(entry => entry.name);
    if (required.some(name => !applied.has(name))) throw new Error("pending migration");
  } catch {
    throw new Error("MySQL 可连接，但数据库未初始化或迁移未完成。请先备份数据，再按 README 手动初始化或迁移。");
  } finally { await adapter.dispose().catch(() => {}); }
}
function shutdown() {
  if (stopping) return;
  stopping = true;
  stopProcessTree(runner);
}
async function main() {
  if (Number(process.versions.node.split(".")[0]) !== 24 || !existsSync(corepack))
    throw new Error("开发环境需要带 Corepack 的 Node.js 24，请先安装官方 Node.js 24。");
  const config = readDevConfig(root);
  for (const [port, host] of [[4310, "127.0.0.1"], [4311, "0.0.0.0"], [4312, "127.0.0.1"]]) {
    if (!await portAvailable(port, host))
      throw new Error(`端口 ${port} 已被占用。请先确认并关闭相应服务；脚本不会结束其他进程。`);
  }
  console.log("已读取 .env，正在检查依赖...");
  run(process.execPath, [corepack, "pnpm", "install", "--frozen-lockfile"], systemEnv);
  const env = devEnvironment(systemEnv, config.values);
  if (!await reachable(config.host, config.port)) {
    if (!config.managed)
      throw new Error(".env 指定的 MySQL 暂不可达，请检查数据库服务和网络；未自动更改外部数据库。");
    if (!config.values.MYSQL_ROOT_PASSWORD || /^(?:replace-with-|your[_-]|change[_-]?me)/i.test(config.values.MYSQL_ROOT_PASSWORD))
      throw new Error("本地 MySQL 未启动，且 .env 缺少有效的 MYSQL_ROOT_PASSWORD，无法启动项目数据库容器。");
    console.log("项目本地 MySQL 未运行，正在启动 Docker Compose 数据库...");
    run("docker", ["compose", "up", "-d", "--wait", "mysql"], env);
  }
  await checkDatabase(config);
  console.log("MySQL 连接和数据库迁移检查通过；未执行种子或迁移。");
  run(process.execPath, [corepack, "pnpm", "--filter", "@meetpal/domain", "build"], env);
  run(process.execPath, [corepack, "pnpm", "--filter", "@meetpal/api", "generate"], env);
  console.log("\n正在启动三端开发服务：");
  console.log("API：       http://127.0.0.1:4310/api/v1/health");
  console.log("居民客户端：http://127.0.0.1:4311");
  console.log("运营后台：  http://127.0.0.1:4312");
  console.log("保持窗口打开，按 Ctrl+C 结束服务。\n");
  runner = spawn(process.execPath, [corepack, "pnpm", "--parallel", "--filter", "./apps/*", "--filter", "@meetpal/domain", "run", "dev"], {
    cwd: root, env, stdio: "inherit", windowsHide: true,
  });
  runner.on("error", () => { console.error("开发服务启动失败。"); process.exitCode = 1; });
  runner.on("exit", (code, signal) => { if (!stopping && (code || signal)) process.exitCode = 1; });
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
process.on("exit", shutdown);
main().catch(error => { console.error(`\n启动失败：${error.message}`); process.exitCode = 1; });
