import { test } from "node:test";
import assert from "node:assert/strict";
import type { Database, Place } from "@meetpal/domain";
import { locate } from "../src/location";
import { snapshotInput, opsAction } from "../src/validation";

const state = () =>
  ({
    now: "2026-12-05T00:00:00Z",
    activities: [],
    teams: [],
  }) as unknown as Database;

function discoveryFixture() {
  const db = state();
  const places = [
    {
      name: "海口公园",
      city: "海口市",
      latitude: 20.03,
      longitude: 110.3,
      active: true,
    },
    {
      name: "三亚公园",
      city: "三亚市",
      latitude: 18.25,
      longitude: 109.5,
      active: true,
    },
    {
      name: "广州公园",
      city: "广州市",
      latitude: 23.13,
      longitude: 113.26,
      active: true,
    },
    {
      name: "深圳空地点",
      city: "深圳市",
      latitude: 22.5,
      longitude: 114,
      active: true,
    },
  ] as Place[];
  db.activities = [
    {
      id: "near",
      place: "海口公园",
      date: "2026-12-08",
      time: "09:00",
      status: "open",
      hostId: "u",
    },
    {
      id: "far",
      place: "广州公园",
      date: "2026-12-06",
      time: "09:00",
      status: "open",
      hostId: "u",
    },
    {
      id: "ended",
      place: "三亚公园",
      date: "2026-12-06",
      time: "09:00",
      status: "ended",
      hostId: "u",
    },
  ] as Database["activities"];
  return { db, places };
}

test("city choices follow visible invitations, not unused places or closed activities", async () => {
  const { db, places } = discoveryFixture();
  await locate(db, places, { city: "海口市" }, "127.0.0.1");
  assert.deepEqual(new Set(db.availableCities), new Set(["海口市", "广州市"]));
  db.activities[2].status = "open";
  await locate(db, places, { city: "海口市" }, "127.0.0.1");
  assert(db.availableCities?.includes("三亚市"));
  db.activities[2].hidden = true;
  await locate(db, places, { city: "海口市" }, "127.0.0.1");
  assert(!db.availableCities?.includes("三亚市"));
});

test("empty GPS city recommends closest invitations beyond the old 30km limit", async () => {
  const { db, places } = discoveryFixture();
  await locate(
    db,
    places,
    {
      locatedCity: "三亚市",
      coordinates: { latitude: 18.25, longitude: 109.5 },
    },
    "127.0.0.1",
  );
  assert.equal(db.discoveryFallback, "nearest");
  assert.deepEqual(db.discoveryIds, ["near", "far"]);
  assert(db.activities[0].distance > 30_000);
});

test("empty IP city uses approximate coordinates for ordering without exposing precise distances", async () => {
  const { db, places } = discoveryFixture();
  await locate(
    db,
    places,
    {
      locatedCity: "三亚市",
      approximateCoordinates: { latitude: 18.25, longitude: 109.5 },
    },
    "127.0.0.1",
  );
  assert.equal(db.geo?.mode, "ip");
  assert.equal(db.discoveryFallback, "nearest");
  assert.deepEqual(db.discoveryIds, ["near", "far"]);
  assert.equal(db.activities[0].distance, 0);
  await locate(db, places, { locatedCity: "三亚市" }, "127.0.0.1");
  assert.equal(db.discoveryFallback, "time");
  assert.deepEqual(db.discoveryIds, ["far", "near"]);
});

test("GPS city outside the catalogue is kept as precise location", async () => {
  const db = state();
  await locate(
    db,
    [],
    snapshotInput.parse({
      coordinates: { latitude: 20.1, longitude: 110.4 },
      locatedCity: "海口市",
    }),
    "127.0.0.1",
  );
  assert.deepEqual(db.geo, { mode: "precise", city: "海口市" });
  assert.equal(db.location, "normal");
});

test("browser IP city works through localhost without using the server's exit IP", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => {
    throw new Error("must not call provider");
  });
  const db = state();
  await locate(db, [], { locatedCity: "海口市" }, "127.0.0.1");
  assert.deepEqual(db.geo, { mode: "ip", city: "海口市" });
  assert.equal(db.location, "ip");
  assert.equal(fetch.mock.callCount(), 0);
});

test("manual city remains a distinct mode", async () => {
  const db = state();
  await locate(db, [], { city: "三亚市" }, "127.0.0.1");
  assert.deepEqual(db.geo, { mode: "manual", city: "三亚市" });
});

test("unknown locality never fabricates a city", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => {
    throw new Error("must not call provider");
  });
  const db = state();
  await locate(db, [], {}, "127.0.0.1");
  assert.equal(db.geo?.mode, "none");
  assert.equal(db.geo.city, undefined);
  assert.equal(fetch.mock.callCount(), 0);
});

test("nearby catalogue can still supply a GPS city if reverse geocoding failed", async () => {
  const db = state();
  const coords = { latitude: 20.03, longitude: 110.29 };
  await locate(
    db,
    [{ ...coords, name: "公园", city: "海口市", active: true } as Place],
    { coordinates: coords },
    "127.0.0.1",
  );
  assert.deepEqual(db.geo, { mode: "precise", city: "海口市" });
});

test("city hints are validated at the API boundary", () => {
  for (const locatedCity of [
    123,
    "",
    " ",
    "市".repeat(81),
    { city: "海口市" },
  ]) {
    assert.equal(snapshotInput.safeParse({ locatedCity }).success, false);
  }
  assert.equal(
    snapshotInput.parse({ locatedCity: " 海口市 " }).locatedCity,
    "海口市",
  );
});

test("overseas is a location display state, never an address-library entry", async () => {
  const db = state();
  await locate(
    db,
    [],
    snapshotInput.parse({ locatedCity: "海外" }),
    "127.0.0.1",
  );
  assert.deepEqual(db.geo, { mode: "ip", city: "海外" });
  assert.equal(
    snapshotInput.safeParse({ locatedCity: "東京都" }).success,
    false,
  );
  for (const city of ["海外", "東京都", "横滨市"]) {
    assert.equal(snapshotInput.safeParse({ city }).success, false);
    assert.equal(
      opsAction.safeParse({
        action: "place",
        name: "地点",
        city,
        latitude: 20,
        longitude: 110,
        active: true,
      }).success,
      false,
    );
  }
  for (const city of ["海口市", "香港", "澳门", "台湾"]) {
    assert.equal(
      opsAction.safeParse({
        action: "place",
        name: "地点",
        city,
        latitude: 20,
        longitude: 110,
        active: true,
      }).success,
      true,
    );
  }
});

test("server IP fallback also normalizes foreign cities", async (t) => {
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ success: true, country_code: "JP", city: "東京都" }),
  );
  const db = state();
  await locate(db, [], {}, "8.8.4.4");
  assert.deepEqual(db.geo, { mode: "ip", city: "海外" });
});
