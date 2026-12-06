import { test } from "node:test";
import assert from "node:assert/strict";
import { currentPosition } from "./location.ts";
import { locatedCity, supportedCity } from "@meetpal/domain";

const coordinates = { latitude: 20.1, longitude: 110.4 };

test("a pending mobile permission prompt falls back to IP after seven seconds", async (t) => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "navigator")!;
  let lateSuccess: PositionCallback | undefined;
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { geolocation: { getCurrentPosition(success: PositionCallback) { lateSuccess = success; } } },
  });
  t.after(() => Object.defineProperty(globalThis, "navigator", descriptor));
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let requests = 0;
  t.mock.method(globalThis, "fetch", async (_path: string, init?: RequestInit) => {
    requests++;
    assert.equal(init?.body, "{}");
    return Response.json({ locatedCity: "海口市", scope: [] });
  });
  const pending = currentPosition();
  t.mock.timers.tick(6999);
  assert.equal(requests, 0);
  t.mock.timers.tick(1);
  assert.equal((await pending).locatedCity, "海口市");
  lateSuccess!({ coords: coordinates } as GeolocationPosition);
  await Promise.resolve();
  assert.equal(requests, 1);
});

for (const outcome of ["failed", "empty"] as const) {
  test(`GPS lookup ${outcome} still falls back to visitor IP`, async (t) => {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, "navigator")!;
    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: { geolocation: { getCurrentPosition(success: PositionCallback) { success({ coords: coordinates } as GeolocationPosition); } } },
    });
    t.after(() => Object.defineProperty(globalThis, "navigator", descriptor));
    const bodies: unknown[] = [];
    t.mock.method(globalThis, "fetch", async (_path: string, init?: RequestInit) => {
      const body = JSON.parse(init?.body as string);
      bodies.push(body);
      if (body.coordinates) return outcome === "failed"
        ? Response.json({ message: "provider unavailable" }, { status: 503 })
        : Response.json({ scope: [] });
      return Response.json({ locatedCity: "海口市", scope: [] });
    });
    assert.equal((await currentPosition()).locatedCity, "海口市");
    assert.deepEqual(bodies, [{ coordinates }, {}]);
  });
}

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

for (const outcome of [
  "granted",
  "denied",
  "unavailable",
  "timeout",
  "unsupported",
] as const) {
  test(`location permission routes through server: ${outcome}`, async (t) => {
    const descriptor = Object.getOwnPropertyDescriptor(
      globalThis,
      "navigator",
    )!;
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
                  options: PositionOptions,
                ) {
                  assert.equal(options.enableHighAccuracy, true);
                  if (outcome === "granted")
                    success({ coords: coordinates } as GeolocationPosition);
                  else failure({ code: 1 } as GeolocationPositionError);
                },
              },
            },
    });
    t.after(() => Object.defineProperty(globalThis, "navigator", descriptor));
    const calls: string[] = [];
    t.mock.method(
      globalThis,
      "fetch",
      async (path: string, init?: RequestInit) => {
        calls.push(path);
        if (path.includes("ipify")) return Response.json({ ip: "36.101.1.1" });
        assert.equal(path, "/api/v1/geo/location");
        if (outcome !== "granted" && init?.body === "{}")
          return Response.json({ scope: [] });
        assert.deepEqual(
          JSON.parse(init?.body as string),
          outcome === "granted" ? { coordinates } : { ip: "36.101.1.1" },
        );
        return Response.json(
          outcome === "granted"
            ? { coordinates, locatedCity: "海口市", scope: [] }
            : { locatedCity: "海口市", scope: [] },
        );
      },
    );
    const result = await currentPosition();
    assert.equal(result.locatedCity, "海口市");
    assert.equal(!!result.coordinates, outcome === "granted");
    assert.equal(calls.length, outcome === "granted" ? 1 : 3);
  });
}
test("public IP discovery failure never sends invented coordinates or a server IP", async (t) => {
  t.mock.method(
    globalThis,
    "fetch",
    async (path: string, init?: RequestInit) => {
      if (path.includes("ipify")) throw new Error("blocked");
      assert.deepEqual(JSON.parse(init?.body as string), {});
      return Response.json({ scope: [] });
    },
  );
  assert.deepEqual(await currentPosition(), { scope: [] });
});

for (const city of ["海口市", "海外"]) {
  test(`use the API-observed visitor address before an international echo: ${city}`, async (t) => {
    const descriptor = Object.getOwnPropertyDescriptor(
      globalThis,
      "navigator",
    )!;
    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: {},
    });
    t.after(() => Object.defineProperty(globalThis, "navigator", descriptor));
    let count = 0;
    t.mock.method(
      globalThis,
      "fetch",
      async (path: string, init?: RequestInit) => {
        count++;
        assert.equal(
          path,
          "/api/v1/geo/location",
          "do not replace a known visitor location with a proxy echo",
        );
        assert.deepEqual(JSON.parse(init?.body as string), {});
        return Response.json({ locatedCity: city, scope: [] });
      },
    );
    assert.equal((await currentPosition()).locatedCity, city);
    assert.equal(count, 1);
  });
}

test("unavailable peer lookup still falls back to browser exit address", async (t) => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "navigator")!;
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {},
  });
  t.after(() => Object.defineProperty(globalThis, "navigator", descriptor));
  t.mock.method(
    globalThis,
    "fetch",
    async (path: string, init?: RequestInit) => {
      if (path.includes("ipify")) return Response.json({ ip: "36.101.1.1" });
      if (init?.body === "{}")
        return Response.json({ message: "unavailable" }, { status: 503 });
      assert.deepEqual(JSON.parse(init?.body as string), { ip: "36.101.1.1" });
      return Response.json({ locatedCity: "海口市", scope: [] });
    },
  );
  assert.equal((await currentPosition()).locatedCity, "海口市");
});
