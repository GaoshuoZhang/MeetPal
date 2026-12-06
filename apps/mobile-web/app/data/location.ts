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
      coordinates = await new Promise<Coordinates>((resolve, reject) => {
        // Permission prompts can outlive the browser's own position timeout.
        // Bound the entire wait so IP lookup can still proceed on mobile.
        const timer = setTimeout(() => reject(new Error("Location timed out")), 7000);
        const finish = (position?: GeolocationPosition) => {
          clearTimeout(timer);
          if (position)
            resolve({ latitude: position.coords.latitude, longitude: position.coords.longitude });
          else reject(new Error("Location unavailable"));
        };
        try {
          navigator.geolocation.getCurrentPosition(
            (position) => finish(position),
            () => finish(),
            { enableHighAccuracy: true, timeout: 7000, maximumAge: 0 },
          );
        } catch {
          finish();
        }
      });
    } catch {
      /* Denied or unavailable: fall back to the visitor's public IP. */
    }
  }
  if (coordinates) {
    try {
      const location = await request<LocatedPosition>("/geo/location", { coordinates });
      if (location.coordinates || location.locatedCity) return location;
    } catch {
      // A GPS fix is not enough: conversion/reverse geocoding can fail too.
      // Continue to IP lookup instead of leaving the city unresolved.
    }
  }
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
