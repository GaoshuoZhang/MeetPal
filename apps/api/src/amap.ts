import {
  BadRequestException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { createHash } from "node:crypto";
import { z } from "zod";
import { locatedCity, type Region, type Venue } from "@meetpal/domain";
import { amapKey } from "./settings";
import type { PrismaClient } from "./generated/prisma/client";
import { publicIp } from "./location";

const optionalText = z
  .union([z.string(), z.array(z.unknown())])
  .optional()
  .transform((v) => (typeof v === "string" ? v : ""));
const envelope = z.object({ status: z.string() }).passthrough();
const point = z
  .string()
  .regex(/^-?\d+(\.\d+)?,-?\d+(\.\d+)?$/)
  .transform((s) => {
    const [longitude, latitude] = s.split(",").map(Number);
    return z
      .object({
        longitude: z.number().min(-180).max(180),
        latitude: z.number().min(-90).max(90),
      })
      .parse({ longitude, latitude });
  });
const address = z.object({
  province: optionalText,
  city: optionalText,
  district: optionalText,
  township: optionalText,
  adcode: optionalText,
  towncode: optionalText,
  country: optionalText,
});
const district = z.object({
  name: z.string().max(80),
  adcode: z.string(),
  level: z.enum(["country", "province", "city", "district", "street"]),
  districts: z.array(z.unknown()).optional(),
});
const serviceSlots = new Map<string, number>();
const cache = new Map<string, { expires: number; data: unknown }>();
export class Amap {
  constructor(private readonly client: PrismaClient) {}
  private async call(
    path: string,
    params: Record<string, string>,
    ttl = 0,
  ): Promise<Record<string, unknown>> {
    const key = await amapKey(this.client);
    const url = new URL(`https://restapi.amap.com/v3/${path}`);
    for (const [k, v] of Object.entries({ ...params, key, output: "JSON" }))
      url.searchParams.set(k, v);
    const cacheKey = createHash("sha256").update(url.href).digest("hex");
    const old = cache.get(cacheKey);
    if (old && old.expires > Date.now())
      return old.data as Record<string, unknown>;
    try {
      const service = createHash("sha256")
        .update(`${key}:${path}`)
        .digest("hex");
      const at = Math.max(Date.now(), serviceSlots.get(service) || 0);
      if (at - Date.now() > 8000) throw new Error("busy");
      serviceSlots.set(service, at + 550);
      if (at > Date.now())
        await new Promise((resolve) => setTimeout(resolve, at - Date.now()));
      let response = await fetch(url, { signal: AbortSignal.timeout(5000) });
      let result = envelope.parse(await response.json());
      if (["10014", "10020", "10021"].includes(String(result.infocode))) {
        await new Promise((resolve) => setTimeout(resolve, 1100));
        response = await fetch(url, { signal: AbortSignal.timeout(5000) });
        result = envelope.parse(await response.json());
      }
      if (!response.ok || result.status !== "1") {
        console.warn("AMap service error", path, result.infocode);
        throw new Error("provider unavailable");
      }
      if (ttl) {
        if (cache.size >= 2000) cache.clear();
        cache.set(cacheKey, { data: result, expires: Date.now() + ttl });
      }
      return result;
    } catch {
      throw new ServiceUnavailableException("暂时无法查询地点，请稍后再试。");
    }
  }
  async districts(parent = "100000"): Promise<Region[]> {
    const result = await this.call(
      "config/district",
      { keywords: parent, subdistrict: "1", extensions: "base" },
      86400000,
    );
    const roots = z.array(district).parse(result.districts);
    const root = roots.find((r) => r.adcode === parent) || roots[0];
    return (root?.districts || []).flatMap((raw) => {
      const d = district.parse(raw);
      return d.level === "country"
        ? []
        : [{ name: d.name, adcode: d.adcode, level: d.level }];
    });
  }
  async validateScope(scope: Region[]) {
    let parent = "100000";
    const normalized: Region[] = [];
    for (const r of scope) {
      const match = (await this.districts(parent)).find(
        (d) =>
          d.name === r.name && d.adcode === r.adcode && d.level === r.level,
      );
      if (!match)
        throw new BadRequestException("搜索范围已变化，请重新选择区域。");
      normalized.push(match);
      parent = match.adcode;
    }
    return normalized;
  }
  private async reverse(coords: { latitude: number; longitude: number }) {
    const result = await this.call(
      "geocode/regeo",
      {
        location: `${coords.longitude.toFixed(6)},${coords.latitude.toFixed(6)}`,
        extensions: "base",
      },
      3600000,
    );
    return z
      .object({ addressComponent: address, formatted_address: optionalText })
      .parse(result.regeocode);
  }
  private async scopeFor(a: z.infer<typeof address>) {
    const scope: Region[] = [];
    let parent = "100000";
    const names = [a.province, a.city, a.district, a.township].filter(Boolean);
    // Query actual children: municipalities and province-administered cities may skip levels.
    for (let level = 0; level < 4; level++) {
      const children = await this.districts(parent);
      const next = children.find(
        (d) =>
          names.includes(d.name) && !scope.some((r) => r.level === d.level),
      );
      if (!next) break;
      scope.push(next);
      if (next.level === "street") break;
      parent = next.adcode;
    }
    return scope;
  }
  async gps(raw: { latitude: number; longitude: number }) {
    const converted = await this.call("assistant/coordinate/convert", {
      locations: `${raw.longitude.toFixed(6)},${raw.latitude.toFixed(6)}`,
      coordsys: "gps",
    });
    const coordinates = point.parse(converted.locations);
    const result = await this.reverse(coordinates),
      a = result.addressComponent;
    const city = a.province
      ? locatedCity({
          countryCode: "CN",
          city: a.city || a.district,
          region: a.province,
        })
      : "海外";
    return {
      coordinates,
      rawCoordinates: raw,
      locatedCity: city,
      scope: a.province ? await this.scopeFor(a) : [],
    };
  }
  async ip(raw: string) {
    const ip = raw.replace(/^::ffff:/, "");
    if (!publicIp(ip)) return { scope: [] };
    // AMap supports mainland IPv4 only. Never omit ip: that would locate our server.
    if (!ip.includes(":")) {
      const result = await this.call("ip", { ip }, 600000);
      const a = z
        .object({
          province: optionalText,
          city: optionalText,
          adcode: optionalText,
          rectangle: optionalText,
        })
        .parse(result);
      if (a.province && !/香港|澳门|台湾/.test(a.province)) {
        const corners = a.rectangle.split(";").map((s) => point.safeParse(s));
        const approximateCoordinates =
          corners.length === 2 && corners.every((c) => c.success)
            ? {
                latitude:
                  (corners[0].data!.latitude + corners[1].data!.latitude) / 2,
                longitude:
                  (corners[0].data!.longitude + corners[1].data!.longitude) / 2,
              }
            : undefined;
        return {
          locatedCity: locatedCity({
            countryCode: "CN",
            city: a.city,
            region: a.province,
          }),
          approximateCoordinates,
          scope: await this.scopeFor({
            ...a,
            district: "",
            township: "",
            towncode: "",
            country: "中国",
          }),
        };
      }
    }
    // Only overseas / HK / MO / TW (or IPv6) classification uses the fallback provider.
    try {
      const response = await fetch(
        `https://ipwho.is/${encodeURIComponent(ip)}?lang=zh-CN`,
        { signal: AbortSignal.timeout(3500) },
      );
      const data = z
        .object({
          success: z.literal(true),
          country_code: z.string(),
          city: optionalText,
          region: optionalText,
          latitude: z.number(),
          longitude: z.number(),
        })
        .parse(await response.json());
      if (data.country_code === "CN") return { scope: [] }; // Do not mislabel a mainland IPv6 result as precise city location.
      return {
        locatedCity: locatedCity({
          countryCode: data.country_code,
          city: data.city,
          region: data.region,
        }),
        approximateCoordinates: {
          latitude: data.latitude,
          longitude: data.longitude,
        },
        scope: [],
      };
    } catch {
      return { scope: [] };
    }
  }
  async search(keywords: string, requestedScope: Region[], page: number) {
    const scope = await this.validateScope(requestedScope);
    const last = scope.at(-1),
      town = scope.find((r) => r.level === "street");
    const city = [...scope].reverse().find((r) => r.level !== "street")?.adcode;
    const result = await this.call(
      "place/text",
      {
        keywords,
        ...(city ? { city, citylimit: "true" } : {}),
        offset: "10",
        page: String(page),
        extensions: "all",
      },
      60000,
    );
    const pois = z
      .array(
        z.object({
          id: z.string(),
          name: z.string(),
          address: optionalText,
          location: point,
          pname: optionalText,
          cityname: optionalText,
          adname: optionalText,
          adcode: z.string(),
        }),
      )
      .parse(result.pois);
    const data: Venue[] = [];
    // Bounded concurrency: township has no unique POI city filter, so verify membership by reverse geocoding.
    for (let i = 0; i < pois.length; i += 3) {
      const batch = await Promise.all(
        pois.slice(i, i + 3).map(async (p) => {
          if (last?.level === "district" && p.adcode !== last.adcode) return;
          const province = scope.find((r) => r.level === "province");
          if (province && p.pname !== province.name) return;
          if (
            town &&
            (await this.reverse(p.location)).addressComponent.township !==
              town.name
          )
            return;
          const cityName = locatedCity({
            countryCode: "CN",
            city: p.cityname || p.adname,
            region: p.pname,
          });
          if (!cityName || cityName === "海外") return;
          return {
            id: p.id,
            name: p.name,
            address: [
              p.pname,
              p.cityname !== p.pname ? p.cityname : "",
              p.adname,
              p.address,
            ]
              .filter(Boolean)
              .join(""),
            city: cityName,
            province: p.pname,
            district: p.adname,
            township: town?.name,
            adcode: p.adcode,
            ...p.location,
            coordinateSystem: "gcj02" as const,
          };
        }),
      );
      data.push(...batch.filter((p): p is NonNullable<typeof p> => !!p));
    }
    return {
      data,
      nextPage: pois.length === 10 && page < 20 ? page + 1 : null,
    };
  }
}
