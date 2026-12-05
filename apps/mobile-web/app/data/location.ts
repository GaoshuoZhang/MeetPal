import { request } from "./api";
import type { Region } from "@meetpal/domain";
export type Coordinates = { latitude: number; longitude: number };
export type LocatedPosition = {
  coordinates?: Coordinates;
  rawCoordinates?: Coordinates;
  approximateCoordinates?: Coordinates;
  locatedCity?: string;
  scope?: Region[];
};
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
      /* Denied or unavailable: fall back to the visitor's public IP. */
    }
  }
  if (coordinates)
    return request<LocatedPosition>("/geo/location", { coordinates });
  // Prefer the address observed by our API. A separate international IP echo
  // service may take a different route through the visitor's proxy.
  let peerLocation: LocatedPosition | undefined;
  let peerError: unknown;
  try {
    peerLocation = await request<LocatedPosition>("/geo/location", {});
    if (peerLocation.locatedCity) return peerLocation;
  } catch (error) {
    peerError = error;
  }
  // Local/LAN development only exposes a private peer address. Discover the
  // browser's public exit as a fallback, never the API server's public address.
  let ip: string | undefined;
  try {
    const response = await fetch("https://api.ipify.org?format=json", {
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal: AbortSignal.timeout(4000),
    });
    const data: unknown = response.ok ? await response.json() : undefined;
    if (
      data &&
      typeof data === "object" &&
      "ip" in data &&
      typeof data.ip === "string" &&
      /^\d{1,3}(\.\d{1,3}){3}$/.test(data.ip) &&
      data.ip.split(".").every((part) => Number(part) <= 255)
    )
      ip = data.ip;
  } catch {
    /* Keep the unresolved result if no visitor address is available. */
  }
  if (ip) return request<LocatedPosition>("/geo/location", { ip });
  if (peerLocation) return peerLocation;
  throw peerError;
}
