import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const root = new URL("../apps/api/prisma/", import.meta.url);
const original = (await readFile(fileURLToPath(new URL("schema.prisma", root)), "utf8"))
  .replace(/\r\n/g, "\n")
  .replace('output = "../src/generated/prisma"', 'output = "../src/generated/sqlite"')
  .replace('provider = "mysql"', 'provider = "sqlite"')
  .replace(/\s+@db\.(?:VarChar\(\d+\)|Text|LongBlob)/g, "");
const demo = (await readFile(fileURLToPath(new URL("schema.sqlite.prisma", root)), "utf8")).replace(/\r\n/g, "\n");
if (original !== demo) {
  console.error("演示数据库结构与项目主结构不一致，请先同步 schema.sqlite.prisma。");
  process.exitCode = 1;
}
