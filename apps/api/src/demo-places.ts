import { BadRequestException } from "@nestjs/common";
import type { Region, Venue } from "@meetpal/domain";
import fixture from "./seed-venues.json";

// Local-only fixture: the locations are the existing sample POIs, not a live map.
const cityCodes: Record<string, string> = {
  海口市: "460100", 三亚市: "460200", 儋州市: "460400", 文昌市: "469005",
  琼海市: "469002", 万宁市: "469006", 东方市: "469007", 五指山市: "469001",
};
const province: Region = { name: "海南省", adcode: "460000", level: "province" };
const cities: Region[] = Object.entries(cityCodes).map(([name, adcode]) => ({ name, adcode, level: "city" }));
const venues = Object.values(fixture.cities).flat() as Venue[];

export function demoDistricts(parent = "100000"): Region[] {
  if (parent === "100000") return [province];
  if (parent === "460000") return cities;
  const city = cities.find((item) => item.adcode === parent);
  if (!city) return [];
  const seen = new Set<string>();
  return venues.filter((item) => item.city === city.name && item.district && item.adcode !== parent)
    .flatMap((item) => {
      if (seen.has(item.adcode)) return [];
      seen.add(item.adcode);
      return [{ name: item.district!, adcode: item.adcode, level: "district" as const }];
    });
}

export function demoSearch(keywords: string, scope: Region[], page: number) {
  let parent = "100000";
  for (const region of scope) {
    if (!demoDistricts(parent).some((item) => item.adcode === region.adcode && item.name === region.name && item.level === region.level))
      throw new BadRequestException("演示范围已变化，请重新选择区域。");
    parent = region.adcode;
  }
  const city = scope.find((item) => item.level === "city");
  const district = scope.find((item) => item.level === "district");
  let query = keywords.trim().toLowerCase().replace(/^海南省/, "");
  const namedCity = cities.find((item) => query.startsWith(item.name));
  if (namedCity) query = query.slice(namedCity.name.length);
  const matches = venues.filter((item) => (!city || item.city === city.name) && (!namedCity || item.city === namedCity.name) && (!district || item.adcode === district.adcode) &&
    `${item.name} ${item.address} ${item.city}`.toLowerCase().includes(query));
  const data = matches.slice((page - 1) * 10, page * 10);
  return { data, nextPage: page * 10 < matches.length ? page + 1 : null };
}
