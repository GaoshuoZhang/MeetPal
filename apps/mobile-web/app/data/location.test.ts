import { test } from "node:test";
import assert from "node:assert/strict";
import { currentPosition } from "./location.ts";
import { locatedCity, supportedCity } from "@meetpal/domain";

const coordinates = { latitude: 20.1, longitude: 110.4 };
const reverse = "api.bigdatacloud.net";

test("location names follow the mainland / Hong Kong / Macao / Taiwan / overseas scope", () => {
  const cases = [
    [{ countryCode: "CN", city: "海口" }, "海口市"],
    [{ countryCode: "CN", city: "北京市" }, "北京市"],
    [
      {
        countryCode: "CN",
        city: "龙华区",
        administrativeNames: ["海南省", "海口市"],
      },
      "海口市",
    ],
    [{ countryCode: "HK", city: "Kowloon" }, "香港"],
    [{ countryCode: "MO", city: "Taipa" }, "澳门"],
    [{ countryCode: "TW", city: "臺北市" }, "台湾"],
    [{ countryCode: "CN", region: "香港特别行政区", city: "九龙" }, "香港"],
    [{ countryCode: "CN", region: "臺灣省", city: "臺北市" }, "台湾"],
    [{ countryCode: "JP", city: "東京都" }, "海外"],
    [{ countryCode: "JP", city: "横滨市" }, "海外"],
    [{ countryCode: "US", city: "海口市" }, "海外"],
    [{ countryCode: "SG" }, "海外"],
    [{ countryCode: "CN", city: "未知名称", region: "海南省" }, undefined],
    [{ city: "東京都" }, undefined],
  ] as const;
  for (const [input, expected] of cases) {
    assert.equal(
      locatedCity({
        ...input,
        ...("administrativeNames" in input
          ? { administrativeNames: [...input.administrativeNames] }
          : {}),
      }),
      expected,
    );
  }
  assert.equal(supportedCity("海外"), undefined);
  assert.equal(supportedCity("东京"), undefined);
  assert.equal(supportedCity("澳門"), "澳门");
});

test("IP provider's overseas response becomes the overseas label", async (t) => {
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ success: true, country_code: "JP", city: "東京都" }),
  );
  assert.deepEqual(await currentPosition(), { locatedCity: "海外" });
});

for (const outcome of [
  "granted",
  "denied",
  "unavailable",
  "timeout",
  "unsupported",
] as const) {
  test(`location permission: ${outcome}`, async (t) => {
    const descriptor = Object.getOwnPropertyDescriptor(
      globalThis,
      "navigator",
    )!;
    let options: PositionOptions | undefined;
    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value:
        outcome === "unsupported"
          ? {}
          : {
              geolocation: {
                getCurrentPosition(
                  success: PositionCallback,
                  failure: PositionErrorCallback,
                  input: PositionOptions,
                ) {
                  options = input;
                  if (outcome === "granted")
                    success({ coords: coordinates } as GeolocationPosition);
                  else
                    failure({
                      code: { denied: 1, unavailable: 2, timeout: 3 }[outcome],
                    } as GeolocationPositionError);
                },
              },
            },
    });
    t.after(() => Object.defineProperty(globalThis, "navigator", descriptor));
    const urls: URL[] = [];
    t.mock.method(
      globalThis,
      "fetch",
      async (input: string, init: RequestInit) => {
        const url = new URL(input);
        urls.push(url);
        assert.equal(init.credentials, "omit");
        return Response.json(
          url.host === reverse
            ? { city: "海口市" }
            : { success: true, city: "三亚市" },
        );
      },
    );
    const result = await currentPosition();
    if (outcome === "granted") {
      assert.deepEqual(result, { coordinates, locatedCity: "海口市" });
      assert.equal(urls[0].host, reverse);
      assert.equal(urls[0].searchParams.get("latitude"), "20.1");
      assert.equal(options?.enableHighAccuracy, true);
      assert.equal(options?.maximumAge, 0);
    } else {
      assert.deepEqual(result, { locatedCity: "三亚市" });
      assert.equal(urls[0].host, "ipwho.is");
      assert(!urls[0].searchParams.has("latitude"));
    }
    assert.equal(urls.length, 1);
  });
}

test("blocked first IP provider falls back without inventing GPS coordinates", async (t) => {
  t.mock.method(globalThis, "fetch", async (url: string) => {
    if (url.includes("ipwho.is")) throw new TypeError("CORS blocked");
    assert(!new URL(url).searchParams.has("latitude"));
    return Response.json({ city: " 海口市 ", latitude: 20, longitude: 110 });
  });
  assert.deepEqual(await currentPosition(), {
    locatedCity: "海口市",
    approximateCoordinates: { latitude: 20, longitude: 110 },
  });
});

test("malformed or failed city responses remain unknown", async (t) => {
  t.mock.method(globalThis, "fetch", async (url: string) =>
    Response.json(
      url.includes("ipwho.is")
        ? { success: false, city: "不可信城市" }
        : { city: { name: "海口市" } },
    ),
  );
  assert.deepEqual(await currentPosition(), { locatedCity: undefined });
});

test("GPS reverse lookup failure retains precision and never substitutes IP coordinates", async (t) => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "navigator")!;
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      geolocation: {
        getCurrentPosition: (success: PositionCallback) =>
          success({ coords: coordinates } as GeolocationPosition),
      },
    },
  });
  t.after(() => Object.defineProperty(globalThis, "navigator", descriptor));
  const fetch = t.mock.method(globalThis, "fetch", async () => {
    throw new Error("timeout");
  });
  assert.deepEqual(await currentPosition(), {
    coordinates,
    locatedCity: undefined,
  });
  assert.equal(fetch.mock.callCount(), 1);
});
