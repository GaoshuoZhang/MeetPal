import { test } from "node:test";
import assert from "node:assert/strict";
import type { Database, Venue } from "@meetpal/domain";
import { locate } from "../src/location";
import { snapshotInput, venue } from "../src/validation";

const state = () =>
  ({
    now: "2026-12-05T00:00:00Z",
    activities: [],
    teams: [],
  }) as unknown as Database;

test("discovery excludes joined teams before fallback and retains more than 30 results", async () => {
  const { db, places } = discoveryFixture();
  db.identity = "member";
  db.teams = [
    {
      id: "joined",
      members: { member: "2026-12-01" },
      placeLocation: places[0],
      cycle: { kind: "daily" },
      time: "09:00",
    },
  ] as unknown as Database["teams"];
  db.activities = Array.from({ length: 41 }, (_, i) => ({
    ...db.activities[0],
    id: `activity-${String(i).padStart(2, "0")}`,
  }));
  await locate(db, {
    locatedCity: "海外",
    approximateCoordinates: { latitude: 18, longitude: 109 },
  });
  assert.equal(db.discoveryIds?.length, 41);
  assert(!db.discoveryIds?.includes("joined"));
  const ordered = [...db.discoveryIds!];
  db.activities.reverse();
  await locate(db, {
    locatedCity: "海外",
    approximateCoordinates: { latitude: 18, longitude: 109 },
  });
  assert.deepEqual(
    db.discoveryIds,
    ordered,
    "ties have a stable ID order regardless of database row order",
  );
});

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
  ] as Venue[];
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
  db.activities.forEach((a) => {
    a.placeLocation = places.find((p) => p.name === a.place);
  });
  return { db, places };
}

test("city choices follow visible invitations, not unused places or closed activities", async () => {
  const { db, places } = discoveryFixture();
  await locate(db, { city: "海口市" });
  assert.deepEqual(new Set(db.availableCities), new Set(["海口市", "广州市"]));
  db.activities[2].status = "open";
  await locate(db, { city: "海口市" });
  assert(db.availableCities?.includes("三亚市"));
  db.activities[2].hidden = true;
  await locate(db, { city: "海口市" });
  assert(!db.availableCities?.includes("三亚市"));
});

test("empty GPS city recommends closest invitations beyond the old 30km limit", async () => {
  const { db, places } = discoveryFixture();
  await locate(db, {
    locatedCity: "三亚市",
    coordinates: { latitude: 18.25, longitude: 109.5 },
  });
  assert.equal(db.discoveryFallback, "nearest");
  assert.deepEqual(db.discoveryIds, ["near"]);
  assert.equal(db.discoveryCity, "海口市");
  assert.equal(db.geo?.city, "三亚市");
  assert(db.activities[0].distance > 30_000);
});

test("empty IP city uses approximate coordinates for ordering without exposing precise distances", async () => {
  const { db, places } = discoveryFixture();
  await locate(db, {
    locatedCity: "三亚市",
    approximateCoordinates: { latitude: 18.25, longitude: 109.5 },
  });
  assert.equal(db.geo?.mode, "ip");
  assert.equal(db.discoveryFallback, "nearest");
  assert.deepEqual(db.discoveryIds, ["near"]);
  assert.equal(db.activities[0].distance, 0);
  await locate(db, { locatedCity: "三亚市" });
  assert.equal(db.discoveryFallback, undefined);
  assert.deepEqual(db.discoveryIds, []); // No coordinates: cannot identify a nearest city.
});

for (const precise of [true, false])
  for (const local of [true, false]) {
    test(`${precise ? "GPS" : "IP"} / ${local ? "local" : "nearest city"}: city selection and default sorting`, async () => {
      const { db, places } = discoveryFixture();
      db.activities.push({
        ...db.activities[0],
        id: "soon",
        date: "2026-12-06",
        placeLocation: { ...places[0], latitude: 20.3 },
      });
      db.activities.push({
        ...db.activities[0],
        id: "past",
        date: "2026-12-04",
      });
      const point = { latitude: 18.25, longitude: 109.5 };
      await locate(db, {
        locatedCity: local ? "海口市" : "三亚市",
        ...(precise
          ? { coordinates: point }
          : { approximateCoordinates: point }),
      });
      assert.equal(db.discoveryCity, "海口市");
      assert.equal(db.geo?.city, local ? "海口市" : "三亚市");
      assert(
        !db.discoveryIds?.includes("far"),
        "never mix Guangzhou into Haikou's feed",
      );
      assert.deepEqual(
        db.discoveryIds,
        precise && !local ? ["near", "past", "soon"] : ["soon", "near", "past"],
      );
      if (!precise)
        assert(
          db.activities.every((a) => a.distance === 0 || a.status !== "open"),
        );
    });
  }

test("GPS city outside the catalogue is kept as precise location", async () => {
  const db = state();
  await locate(
    db,
    snapshotInput.parse({
      coordinates: { latitude: 20.1, longitude: 110.4 },
      locatedCity: "海口市",
    }),
  );
  assert.deepEqual(db.geo, {
    mode: "precise",
    city: "海口市",
    scope: undefined,
  });
  assert.equal(db.location, "normal");
});

test("browser IP city works through localhost without using the server's exit IP", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => {
    throw new Error("must not call provider");
  });
  const db = state();
  await locate(db, { locatedCity: "海口市" });
  assert.deepEqual(db.geo, { mode: "ip", city: "海口市", scope: undefined });
  assert.equal(db.location, "ip");
  assert.equal(fetch.mock.callCount(), 0);
});

test("manual city remains a distinct mode", async () => {
  const db = state();
  await locate(db, { city: "三亚市" });
  assert.deepEqual(db.geo, {
    mode: "manual",
    city: "三亚市",
    scope: undefined,
  });
});

test("unknown locality never fabricates a city", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => {
    throw new Error("must not call provider");
  });
  const db = state();
  await locate(db, {});
  assert.equal(db.geo?.mode, "none");
  assert.equal(db.geo.city, undefined);
  assert.equal(fetch.mock.callCount(), 0);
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
  await locate(db, snapshotInput.parse({ locatedCity: "海外" }));
  assert.deepEqual(db.geo, { mode: "ip", city: "海外", scope: undefined });
  assert.equal(
    snapshotInput.safeParse({ locatedCity: "東京都" }).success,
    false,
  );
  for (const city of ["海外", "東京都", "横滨市"])
    assert.equal(snapshotInput.safeParse({ city }).success, false);
  for (const city of ["海口市", "香港", "澳门", "台湾"])
    assert.equal(
      venue.safeParse({
        id: "poi",
        name: "地点",
        address: "地址",
        city,
        adcode: "460100",
        latitude: 20,
        longitude: 110,
        coordinateSystem: "gcj02",
      }).success,
      true,
    );
});
