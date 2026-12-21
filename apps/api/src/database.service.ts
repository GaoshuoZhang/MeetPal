import { Injectable, OnModuleDestroy } from "@nestjs/common";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { PrismaClient } from "./generated/prisma/client";
import { databaseUrl } from "./local-config";

@Injectable()
export class DatabaseService implements OnModuleDestroy {
  readonly client: PrismaClient;

  constructor() {
    if (process.env.MEETPAL_DEMO === "1") {
      const url = process.env.MEETPAL_DEMO_DATABASE_URL;
      if (!url?.startsWith("file:")) throw new Error("演示模式需要本地 SQLite 数据库地址。");
      const { PrismaBetterSqlite3 } = require("@prisma/adapter-better-sqlite3") as typeof import("@prisma/adapter-better-sqlite3");
      const { PrismaClient: SqliteClient } = require("./generated/sqlite/client") as typeof import("./generated/prisma/client");
      this.client = new SqliteClient({ adapter: new PrismaBetterSqlite3({ url }) });
      return;
    }
    const url = databaseUrl();
    const adapter = new PrismaMariaDb({
      host: url.hostname,
      port: Number(url.port || 3306),
      user: decodeURIComponent(url.username),
      password: decodeURIComponent(url.password),
      database: url.pathname.slice(1),
      connectionLimit: 5,
      acquireTimeout: 3000,
      allowPublicKeyRetrieval: url.hostname === "127.0.0.1",
    });
    this.client = new PrismaClient({ adapter });
  }

  async ping() {
    await this.client.$queryRaw`SELECT 1`;
  }

  async onModuleDestroy() {
    await this.client.$disconnect();
  }
}
