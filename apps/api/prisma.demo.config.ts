import { defineConfig } from "prisma/config";

const url = process.env.MEETPAL_DEMO_DATABASE_URL;
if (!url?.startsWith("file:")) throw new Error("演示数据库地址必须是本地 SQLite 文件。");

export default defineConfig({
  schema: "prisma/schema.sqlite.prisma",
  datasource: { url },
});
