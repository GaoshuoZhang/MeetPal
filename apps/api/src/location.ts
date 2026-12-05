import { isIP } from "node:net";
import {
  nextDates,
  compareStartTimes,
  timestamp,
  type Database,
  type Region,
  supportedCity,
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
export async function locate(
  db: Database,
  input: {
    coordinates?: Coordinates;
    rawCoordinates?: Coordinates;
    scope?: Region[];
    approximateCoordinates?: Coordinates;
    city?: string;
    locatedCity?: string;
  },
) {
  const coords = input.coordinates;
  const automaticCity =
    input.locatedCity === "海外" ? "海外" : supportedCity(input.locatedCity);
  const manualCity = supportedCity(input.city);
  const city = coords ? automaticCity : manualCity || automaticCity;
  db.geo = {
    mode: coords ? "precise" : manualCity ? "manual" : city ? "ip" : "none",
    city,
    scope: input.scope,
  };
  db.location = coords ? "normal" : city ? "ip" : "none";
  const reference = coords || input.approximateCoordinates;
  const all: {
    id: string;
    distance: number;
    starts: number;
    inCity: boolean;
    cities: string[];
  }[] = [];
  const available = new Set<string>();
  const cityDistances = new Map<string, number>();

  for (const item of [...db.teams, ...db.activities]) {
    if (item.hidden || ("status" in item && item.status !== "open")) continue;
    const origin = item.placeLocation;
    const destination =
      "destination" in item && item.destination
        ? item.destinationLocation
        : undefined;
    if (!origin && !destination) continue;
    const itemCities = [origin, destination].flatMap((place) =>
      place && supportedCity(place.city) ? [supportedCity(place.city)!] : [],
    );
    itemCities.forEach((name) => available.add(name));
    // Joined teams remain available under My Teams, not in the discovery feed.
    if ("members" in item && item.members[db.identity]) continue;
    const start = timestamp(
      "date" in item
        ? item.date
        : nextDates(item.cycle, item.time, db.now, 1)[0],
      item.time,
    );
    const from =
      reference && origin
        ? distance(
            origin.coordinateSystem === "wgs84"
              ? input.rawCoordinates || reference
              : reference,
            origin,
          )
        : Infinity;
    const to =
      reference && destination
        ? distance(
            destination.coordinateSystem === "wgs84"
              ? input.rawCoordinates || reference
              : reference,
            destination,
          )
        : Infinity;
    const nearest = Math.min(from, to);
    for (const [place, meters] of [
      [origin, from],
      [destination, to],
    ] as const) {
      const name = place && supportedCity(place.city);
      if (name && Number.isFinite(meters))
        cityDistances.set(
          name,
          Math.min(cityDistances.get(name) ?? Infinity, meters),
        );
    }
    item.distance = coords ? nearest : 0;
    if (coords && "hostId" in item)
      item.nearby = to < from ? "destination" : "origin";
    all.push({
      id: item.id,
      distance: nearest,
      starts: start,
      inCity: !!city && itemCities.includes(city),
      cities: itemCities,
    });
  }
  db.availableCities = [...available].sort((a, b) =>
    a.localeCompare(b, "zh-CN"),
  );
  const sameCity = all.filter((item) => item.inCity);
  const nearestCity = [...cityDistances].sort(
    (a, b) => a[1] - b[1] || a[0].localeCompare(b[0], "zh-CN"),
  )[0]?.[0];
  const fallback = sameCity.length === 0 && !!nearestCity;
  db.discoveryCity = sameCity.length
    ? city
    : fallback
      ? nearestCity
      : undefined;
  db.discoveryFallback = fallback ? "nearest" : undefined;
  const selected = fallback
    ? all.filter((item) => item.cities.includes(nearestCity!))
    : city
      ? sameCity
      : coords
        ? all.filter((item) => item.distance <= 30_000)
        : [];
  const byDistance = !!coords && fallback;
  selected.sort(
    (a, b) =>
      (byDistance
        ? a.distance - b.distance
        : compareStartTimes(a.starts, b.starts, Date.parse(db.now))) ||
      compareStartTimes(a.starts, b.starts, Date.parse(db.now)) ||
      a.id.localeCompare(b.id),
  );
  db.discoveryIds = selected.map((item) => item.id);
}
