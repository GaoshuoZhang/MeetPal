import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import path from "node:path";

// Read the project file explicitly; never print connection strings or secrets.
export function readDevConfig(root) {
  let source;
  try { source = readFileSync(path.join(root, ".env"), "utf8"); }
  catch { throw new Error("找不到项目根目录 .env。请参考 .env.example 创建并填写 MySQL 配置。"); }
  return parseDevConfig(source);
}

export function parseDevConfig(source) {
  const values = parseEnv(source);
  const looksPlaceholder = value => /^(?:replace-with-|your[_-]|change[_-]?me)/i.test(value || "");
  if (!/^[0-9a-f]{64}$/i.test(values.SYSTEM_CONFIG_KEY || ""))
    throw new Error(".env 中 SYSTEM_CONFIG_KEY 必须是原有的 64 位十六进制密钥。请保留数据库对应的密钥。");
  let url;
  if (values.DATABASE_URL) {
    try { url = new URL(values.DATABASE_URL); }
    catch { throw new Error(".env 中 DATABASE_URL 格式不正确，请检查 MySQL 连接配置。"); }
    if (url.protocol !== "mysql:" || !url.hostname || !url.username || !url.pathname.slice(1) || looksPlaceholder(url.password))
      throw new Error(".env 中 DATABASE_URL 必须包含有效的 MySQL 主机、账号和数据库。");
  } else {
    if (!values.MYSQL_PASSWORD || looksPlaceholder(values.MYSQL_PASSWORD))
      throw new Error(".env 缺少有效的 MYSQL_PASSWORD；也可以配置完整的 DATABASE_URL。");
    url = new URL("mysql://woolai@127.0.0.1:3307/woolai");
    url.password = values.MYSQL_PASSWORD;
  }
  let user, password;
  try { user = decodeURIComponent(url.username); password = decodeURIComponent(url.password); }
  catch { throw new Error(".env 中 DATABASE_URL 的账号或密码编码不正确。"); }
  const port = Number(url.port || 3306);
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error(".env 中 MySQL 端口不正确。");
  return { values, host: url.hostname, port, user, password, database: url.pathname.slice(1), managed: !values.DATABASE_URL };
}

export function devEnvironment(base, values) {
  const env = { ...base, ...values, NODE_ENV: "development", MEETPAL_DEMO: "0", APP_ORIGINS: "", TRUST_PROXY: "" };
  // An inherited DATABASE_URL must not silently override the project's .env.
  if (!values.DATABASE_URL) env.DATABASE_URL = "";
  delete env.MEETPAL_DEMO_DATABASE_URL;
  delete env.MEETPAL_DEMO_API_PORT;
  return env;
}
