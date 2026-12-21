import {
  Body,
  Controller,
  Get,
  Inject,
  Post,
  Query,
  Req,
} from "@nestjs/common";
import type { Request } from "express";
import { z } from "zod";
import { DatabaseService } from "./database.service";
import { Amap } from "./amap";
import { rateLimit, actor } from "./auth";
import { locationInput, regions } from "./validation";
import { demoDistricts, demoSearch } from "./demo-places";

@Controller("geo")
export class GeoController {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}
  @Post("location") async location(@Req() req: Request, @Body() raw: unknown) {
    rateLimit(`geo:location:${req.ip}`, 60);
    const input = z
      .object({ coordinates: locationInput, ip: z.ipv4().optional() })
      .strict()
      .parse(raw);
    const provider = new Amap(this.db.client);
    return input.coordinates
      ? provider.gps(input.coordinates)
      : provider.ip(input.ip || req.ip || "");
  }
  @Get("districts") async districts(
    @Req() req: Request,
    @Query() raw: unknown,
  ) {
    await actor(this.db.client, req);
    rateLimit(`geo:districts:${req.ip}`, 180);
    const { parent } = z
      .object({
        parent: z
          .string()
          .regex(/^\d{6,12}$/)
          .default("100000"),
      })
      .strict()
      .parse(raw);
    return { data: process.env.MEETPAL_DEMO === "1" ? demoDistricts(parent) : await new Amap(this.db.client).districts(parent) };
  }
  @Post("search") async search(@Req() req: Request, @Body() raw: unknown) {
    const user = (await actor(this.db.client, req))!;
    rateLimit(`geo:search:${user.id}`, 60);
    const input = z
      .object({
        keywords: z.string().trim().min(1).max(80),
        scope: regions,
        page: z.number().int().min(1).max(20).default(1),
      })
      .strict()
      .parse(raw);
    if (process.env.MEETPAL_DEMO === "1") return demoSearch(input.keywords, input.scope, input.page);
    return new Amap(this.db.client).search(
      input.keywords,
      input.scope,
      input.page,
    );
  }
}
