import "reflect-metadata";
import { Controller, Get, Inject, Module, ServiceUnavailableException } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { DatabaseService } from "./database.service";

@Controller("health")
class HealthController {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  @Get()
  async health() {
    try {
      await this.database.ping();
      return { status: "ok", database: "up" };
    } catch {
      throw new ServiceUnavailableException({ status: "unavailable", database: "down" });
    }
  }
}

@Module({ controllers: [HealthController], providers: [DatabaseService] })
class AppModule {}

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.setGlobalPrefix("api/v1");
  app.enableShutdownHooks();
  await app.listen(4310, "127.0.0.1");
}

void bootstrap();
