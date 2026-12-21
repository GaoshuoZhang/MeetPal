import { VoicesController } from "./voices.controller";
import { AiController } from "./ai.controller";
import { ActivityRolloverService } from "./activity-rollover.service";
import { CoversController } from "./covers.controller";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { GeoController } from "./geo.controller";
import { DraftsController } from "./drafts.controller";
import "reflect-metadata";
import {
  Body,
  Controller,
  Get,
  Post,
  Req,
  Res,
  Inject,
  Module,
  ServiceUnavailableException,
  UnauthorizedException,
  Catch,
  HttpException,
  type ExceptionFilter,
  type ArgumentsHost,
} from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { Request, Response, NextFunction } from "express";
import { ZodError } from "zod";
import { DatabaseService } from "./database.service";
import { ApplicationService } from "./application.service";
import {
  actor,
  verifyPassword,
  newSession,
  logout,
  requireSameOrigin,
  rateLimit,
} from "./auth";
import { credentials } from "./validation";
import { ResidentsController } from "./residents.controller";
import { AccountController } from "./account.controller";
import { ResourcesController } from "./resources.controller";

function errorBody(
  status: number,
  message: string,
  details?: unknown,
  code?: string,
) {
  const codes: Record<number, string> = {
    400: "VALIDATION_ERROR",
    401: "UNAUTHENTICATED",
    403: "FORBIDDEN",
    404: "NOT_FOUND",
    409: "CONFLICT",
    422: "UNPROCESSABLE_CONTENT",
    429: "RATE_LIMITED",
    503: "SERVICE_UNAVAILABLE",
  };
  return {
    error: {
      code: code || codes[status] || "INTERNAL_ERROR",
      message,
      ...(details ? { details } : {}),
    },
    message,
  };
}
@Catch()
class ApiErrors implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<Response>();
    if (error instanceof ZodError)
      return response.status(400).json(
        errorBody(400, "请检查填写的内容，再试一次。", {
          fields: error.issues.map((i) => i.path.join(".")),
        }),
      );
    if (error instanceof HttpException)
      return response
        .status(error.getStatus())
        .json(
          errorBody(
            error.getStatus(),
            error.message,
            undefined,
            typeof error.getResponse() === "object"
              ? (error.getResponse() as { code?: string }).code
              : undefined,
          ),
        );
    if ((error as { code?: string })?.code === "P2002")
      return response
        .status(409)
        .json(errorBody(409, "该账号或名称已经存在，请换一个。"));
    console.error(
      "API request failed",
      error instanceof Error ? error.name : "UnknownError",
    );
    response.status(503).json(errorBody(503, "服务暂时繁忙，请稍后重试。"));
  }
}
@Controller()
class ApiController {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(ApplicationService)
    private readonly application: ApplicationService,
  ) {}
  @Get("health") async health() {
    try {
      await this.database.ping();
      return { status: "ok", database: "up" };
    } catch {
      throw new ServiceUnavailableException("数据库暂不可用");
    }
  }
  @Post("ops/auth/login") async adminLogin(
    @Body() body: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.authenticateAdmin(body, req, res);
  }
  private async authenticateAdmin(raw: unknown, req: Request, res: Response) {
    rateLimit(`login:${req.ip}`, 60);
    const input = credentials.parse(raw);
    rateLimit(`account-login:${req.ip}:${input.username.toLowerCase()}`, 8);
    const user = await this.database.client.user.findUnique({
      where: { username: input.username },
    });
    if (
      !user ||
      user.disabled ||
      user.role !== "admin" ||
      !(await verifyPassword(input.password, user.passwordHash))
    )
      throw new UnauthorizedException("账号或密码不正确，或账号已暂停。");
    await logout(this.database.client, req, res, true);
    await newSession(this.database.client, res, user.id, true);
    return { id: user.id, name: user.name };
  }
  @Post("auth/logout") async signOut(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    return logout(this.database.client, req, res, false);
  }
  @Post("ops/auth/logout") async adminSignOut(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    return logout(this.database.client, req, res, true);
  }
  @Get("ops/auth/session") async adminSession(@Req() req: Request) {
    const user = (await actor(this.database.client, req, true))!;
    return { id: user.id, name: user.name };
  }
  @Post("snapshot") async snapshot(@Req() req: Request, @Body() raw: unknown) {
    const user = await actor(this.database.client, req, false, false);
    return this.application.snapshot(user?.id || "", raw, req.ip || "");
  }
  @Post("commands") async command(@Req() req: Request, @Body() raw: unknown) {
    const user = (await actor(this.database.client, req))!;
    rateLimit(`command:${user.id}`, 120);
    return this.application.command(user.id, raw);
  }
  @Get("ops/state") async operations(@Req() req: Request) {
    await actor(this.database.client, req, true);
    return this.application.operations();
  }
  @Post("ops/actions") async operate(
    @Req() req: Request,
    @Body() raw: unknown,
  ) {
    const user = (await actor(this.database.client, req, true))!;
    return this.application.operate(user.id, raw);
  }
}
@Module({
  controllers: [
    GeoController,
    CoversController,
    VoicesController,
    AiController,
    DraftsController,
    ApiController,
    ResourcesController,
    AccountController,
    ResidentsController,
  ],
  providers: [DatabaseService, ApplicationService, ActivityRolloverService],
})
class AppModule {}
async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule,
    process.env.MEETPAL_DEMO === "1" ? { logger: ["warn", "error"] } : {});
  app.useBodyParser("json", { limit: "3mb" });
  app.setGlobalPrefix("api/v1");
  if (process.env.TRUST_PROXY === "loopback")
    app.getHttpAdapter().getInstance().set("trust proxy", "loopback");
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    try {
      requireSameOrigin(req);
      next();
    } catch {
      res.status(403).json(errorBody(403, "请重新打开页面后再试。"));
    }
  });
  app.useGlobalFilters(new ApiErrors());
  app.enableShutdownHooks();
  const port = process.env.MEETPAL_DEMO === "1" ? Number(process.env.MEETPAL_DEMO_API_PORT || 14310) : 4310;
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid demo API port.");
  await app.listen(port, "127.0.0.1");
}
void bootstrap();
