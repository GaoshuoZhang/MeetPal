import { mainlandCities } from "./city-names";

export const supportedCities: readonly string[] = [
  ...mainlandCities,
  "香港",
  "澳门",
  "台湾",
];
const aliases = new Map<string, string>();
for (const city of supportedCities) {
  aliases.set(city, city);
  if (city.endsWith("市")) aliases.set(city.slice(0, -1), city);
}
for (const [alias, city] of [
  ["香港特别行政区", "香港"],
  ["香港特別行政區", "香港"],
  ["Hong Kong", "香港"],
  ["澳门特别行政区", "澳门"],
  ["澳門", "澳门"],
  ["澳門特別行政區", "澳门"],
  ["Macao", "澳门"],
  ["Macau", "澳门"],
  ["台湾省", "台湾"],
  ["臺灣", "台湾"],
  ["臺灣省", "台湾"],
  ["台灣", "台湾"],
  ["Taiwan", "台湾"],
])
  aliases.set(alias, city);

/** Canonical address-library names only. Overseas is a display state, not an address. */
export function supportedCity(value: unknown): string | undefined {
  return typeof value === "string" ? aliases.get(value.trim()) : undefined;
}

/** Interpret country/region before city, so overseas names cannot look domestic. */
export function locatedCity(data: {
  countryCode?: unknown;
  city?: unknown;
  region?: unknown;
  administrativeNames?: readonly unknown[];
}): string | undefined {
  const code =
    typeof data.countryCode === "string"
      ? data.countryCode.trim().toUpperCase()
      : "";
  const special: Record<string, string> = {
    HK: "香港",
    MO: "澳门",
    TW: "台湾",
  };
  if (special[code]) return special[code];
  if (code && code !== "CN" && /^[A-Z]{2}$/.test(code)) return "海外";
  // CN-coded providers may put Hong Kong / Macao / Taiwan in the region field.
  const region = supportedCity(data.region);
  if (region && ["香港", "澳门", "台湾"].includes(region)) return region;
  for (const value of [
    data.city,
    ...(data.administrativeNames || []),
    data.region,
  ]) {
    const city = supportedCity(value);
    if (city) return city;
  }
  // An unrecognised domestic result is unknown, never mislabeled as overseas.
  return undefined;
}
