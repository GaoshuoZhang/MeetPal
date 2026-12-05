import { z } from "zod";
import { createHash } from "node:crypto";
import { isIP } from "node:net";
import {
  nextDates,
  timestamp,
  type Database,
  type Place,
  supportedCity,
  locatedCity,
} from "@meetpal/domain";
type Coordinates = { latitude: number; longitude: number };
export function distance(a: Coordinates, b: Coordinates) {
  const rad = (n: number) => (n * Math.PI) / 180;
  const lat = rad(b.latitude - a.latitude),
    lng = rad(b.longitude - a.longitude);
  const h =
    Math.sin(lat / 2) ** 2 +
    Math.cos(rad(a.latitude)) *
      Math.cos(rad(b.latitude)) *
      Math.sin(lng / 2) ** 2;
  return Math.round(6371000 * 2 * Math.asin(Math.min(1, Math.sqrt(h))));
}
const cities = new Map<string, { city?: string; expires: number }>();
export function publicIp(ip: string) {
  if (!isIP(ip)) return false;
  if (ip.includes(":")) return !/^(::|fc|fd|fe[89ab]|ff)/i.test(ip);
  const [a, b] = ip.split(".").map(Number);
  return (
    a !== 0 &&
    a !== 10 &&
    a !== 127 &&
    a < 224 &&
    !(a === 169 && b === 254) &&
    !(a === 172 && b >= 16 && b <= 31) &&
    !(a === 192 && b === 168) &&
    !(a === 100 && b >= 64 && b <= 127)
  );
}
async function ipCity(raw: string) {
  const ip = raw.replace(/^::ffff:/, "");
  if (!publicIp(ip)) return undefined;
  const key = createHash("sha256").update(ip).digest("hex");
  const cached = cities.get(key);
  if (cached && cached.expires > Date.now()) return cached.city;
  let city: string | undefined;
  try {
    const template =
      process.env.GEOIP_URL_TEMPLATE ||
      (process.env.NODE_ENV !== "production"
        ? "https://ipwho.is/{ip}?lang=zh-CN"
        : "");
    if (!template) return undefined;
    const response = await fetch(
      template.replace("{ip}", encodeURIComponent(ip)),
      { signal: AbortSignal.timeout(2500) },
    );
    const result = z
      .object({
        success: z.boolean().optional(),
        city: z.string().trim().min(1).max(80).optional(),
        country_code: z.string().optional(),
        region: z.string().optional(),
      })
      .parse(await response.json());
    if (response.ok && result.success !== false)
      city = locatedCity({
        countryCode: result.country_code,
        city: result.city,
        region: result.region,
      });
  } catch {
    /* Location failure must not prevent personal records from loading. */
  }
  if (cities.size >= 2000) cities.clear();
  cities.set(key, { city, expires: Date.now() + 3600_000 });
  return city;
}
const cityKey = (s: string) => supportedCity(s) || s;

function nearbyCity(coords: Coordinates, places: Place[]) {
  // The place catalogue identifies supported local areas; it is not a global
  // reverse geocoder. Leave the city unknown outside a nearby, unambiguous area.
  const local = places.filter(
    (place) => place.active && distance(coords, place) <= 3000,
  );
  const names = new Map(
    local.map((place) => [cityKey(place.city), supportedCity(place.city)]),
  );
  return names.size === 1 ? [...names.values()][0] : undefined;
}
export async function locate(
  db: Database,
  places: Place[],
  input: {
    coordinates?: Coordinates;
    approximateCoordinates?: Coordinates;
    city?: string;
    locatedCity?: string;
  },
  ip: string,
) {
  const coords = input.coordinates;
  const automaticCity =
    input.locatedCity === "海外" ? "海外" : supportedCity(input.locatedCity);
  const manualCity = supportedCity(input.city);
  const city = coords
    ? automaticCity || nearbyCity(coords, places)
    : manualCity || automaticCity || (await ipCity(ip));
  db.geo = {
    mode: coords ? "precise" : manualCity ? "manual" : city ? "ip" : "none",
    city,
  };
  db.location = coords ? "normal" : city ? "ip" : "none";
  const reference = coords || input.approximateCoordinates;
  const all: {
    id: string;
    distance: number;
    starts: number;
    inCity: boolean;
  }[] = [];
  const available = new Set<string>();
  const placeMap = new Map(places.map((p) => [p.name, p]));
  for (const item of [...db.teams, ...db.activities]) {
    if (item.hidden || ("status" in item && item.status !== "open")) continue;
    const origin = placeMap.get(item.place);
    const destination =
      "destination" in item && item.destination
        ? placeMap.get(item.destination)
        : undefined;
    if (!origin && !destination) continue;
    const itemCities = [origin, destination].flatMap((place) =>
      place && supportedCity(place.city) ? [supportedCity(place.city)!] : [],
    );
    itemCities.forEach((name) => available.add(name));
    const start = timestamp(
      "date" in item
        ? item.date
        : nextDates(item.cycle, item.time, db.now, 1)[0],
      item.time,
    );
    const from = reference && origin ? distance(reference, origin) : Infinity;
    const to =
      reference && destination ? distance(reference, destination) : Infinity;
    const nearest = Math.min(from, to);
    item.distance = coords ? nearest : 0;
    if (coords && "hostId" in item)
      item.nearby = to < from ? "destination" : "origin";
    all.push({
      id: item.id,
      distance: nearest,
      starts: start,
      inCity: !!city && itemCities.includes(city),
    });
  }
  db.availableCities = [...available].sort((a, b) =>
    a.localeCompare(b, "zh-CN"),
  );
  const sameCity = all.filter((item) => item.inCity);
  const fallback = !!city && sameCity.length === 0 && all.length > 0;
  db.discoveryFallback = fallback
    ? reference
      ? "nearest"
      : "time"
    : undefined;
  const selected = fallback
    ? all
    : city
      ? sameCity
      : coords
        ? all.filter((item) => item.distance <= 30_000)
        : [];
  const byDistance = !!coords || (fallback && !!reference);
  selected.sort(
    (a, b) =>
      (byDistance
        ? a.distance - b.distance
        : Math.abs(a.starts - Date.parse(db.now)) -
          Math.abs(b.starts - Date.parse(db.now))) ||
      a.starts - b.starts ||
      a.id.localeCompare(b.id),
  );
  db.discoveryIds = (fallback ? selected.slice(0, 30) : selected).map(
    (item) => item.id,
  );
}
