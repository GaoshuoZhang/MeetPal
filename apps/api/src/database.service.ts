import { Injectable, OnModuleDestroy } from "@nestjs/common";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { PrismaClient } from "./generated/prisma/client";
import { databaseUrl } from "./local-config";

@Injectable()
export class DatabaseService implements OnModuleDestroy {
  private readonly client: PrismaClient;

  constructor() {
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
