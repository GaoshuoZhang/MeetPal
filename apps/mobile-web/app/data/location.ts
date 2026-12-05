import { locatedCity as resolveCity } from "@meetpal/domain";

export type Coordinates = { latitude: number; longitude: number };
export type LocatedPosition = {
  coordinates?: Coordinates;
  approximateCoordinates?: Coordinates;
  locatedCity?: string;
};

function approximatePosition(
  data: Record<string, unknown>,
): Coordinates | undefined {
  const { latitude, longitude } = data;
  return typeof latitude === "number" &&
    Number.isFinite(latitude) &&
    Math.abs(latitude) <= 90 &&
    typeof longitude === "number" &&
    Number.isFinite(longitude) &&
    Math.abs(longitude) <= 180
    ? { latitude, longitude }
    : undefined;
}

async function readLocation(url: string): Promise<Record<string, unknown>> {
  try {
    const response = await fetch(url, {
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal: AbortSignal.timeout(4000),
    });
    if (!response.ok) return {};
    const data: unknown = await response.json();
    return data && typeof data === "object" && !Array.isArray(data)
      ? (data as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

async function reverseLocation(
  coordinates?: Coordinates,
): Promise<LocatedPosition> {
  const url = new URL(
    "https://api.bigdatacloud.net/data/reverse-geocode-client",
  );
  url.searchParams.set("localityLanguage", "zh");
  if (coordinates) {
    url.searchParams.set("latitude", String(coordinates.latitude));
    url.searchParams.set("longitude", String(coordinates.longitude));
  }
  const data = await readLocation(url.href);
  const info = data.localityInfo;
  const administrative =
    info && typeof info === "object" && "administrative" in info
      ? info.administrative
      : undefined;
  const administrativeNames = Array.isArray(administrative)
    ? administrative.flatMap((item: unknown) =>
        item && typeof item === "object" && "name" in item ? [item.name] : [],
      )
    : [];
  const city = data.error
    ? undefined
    : resolveCity({
        countryCode: data.countryCode,
        city: data.city,
        region: data.principalSubdivision,
        administrativeNames,
      });
  return {
    locatedCity: city,
    ...(!coordinates && city
      ? { approximateCoordinates: approximatePosition(data) }
      : {}),
  };
}

export async function currentPosition(): Promise<LocatedPosition> {
  let coordinates: Coordinates | undefined;
  if (navigator.geolocation) {
    try {
      coordinates = await new Promise<Coordinates>((resolve, reject) =>
        navigator.geolocation.getCurrentPosition(
          ({ coords }) =>
            resolve({ latitude: coords.latitude, longitude: coords.longitude }),
          reject,
          { enableHighAccuracy: true, timeout: 7000, maximumAge: 0 },
        ),
      );
    } catch {
      // Denial, timeout and unavailable GPS all use city-level IP location.
    }
  }
  if (coordinates) {
    // This endpoint must be called on the consenting device with fresh GPS
    // coordinates, before sending those coordinates to our server.
    return { coordinates, ...(await reverseLocation(coordinates)) };
  }
  // Call from the browser: localhost/proxies otherwise expose the API server's
  // address, not the visitor's internet exit address. Never infer GPS from IP.
  const data = await readLocation("https://ipwho.is/?lang=zh-CN");
  const locatedCity =
    data.success === true
      ? resolveCity({
          countryCode: data.country_code,
          city: data.city,
          region: data.region,
        })
      : undefined;
  return locatedCity
    ? {
        locatedCity,
        ...(approximatePosition(data)
          ? { approximateCoordinates: approximatePosition(data) }
          : {}),
      }
    : reverseLocation();
}
