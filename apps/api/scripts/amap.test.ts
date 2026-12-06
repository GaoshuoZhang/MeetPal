import "reflect-metadata";
import test from "node:test";
import assert from "node:assert/strict";
import { createCipheriv, randomBytes } from "node:crypto";
import { Amap } from "../src/amap";
import type { PrismaClient } from "../src/generated/prisma/client";
import type { Region } from "@meetpal/domain";

const scope: Region[] = [
  { name: "海南省", adcode: "460000", level: "province" },
  { name: "海口市", adcode: "460100", level: "city" },
  { name: "秀英区", adcode: "460105", level: "district" },
  { name: "长流镇", adcode: "460105", level: "street" },
];
const hierarchy: Record<string, Region[]> = {
  "100000": [scope[0]],
  "460000": [scope[1]],
  "460100": [scope[2], { name: "美兰区", adcode: "460108", level: "district" }],
  "460105": [scope[3], { name: "西秀镇", adcode: "460105", level: "street" }],
};
const address = {
  province: "海南省",
  city: "海口市",
  district: "秀英区",
  township: "长流镇",
  adcode: "460105",
  towncode: "460105100000",
  country: "中国",
};
async function withProvider(
  run: (provider: Amap, requests: URL[]) => Promise<void>,
  respond: (url: URL) => unknown,
) {
  const originalKey = process.env.SYSTEM_CONFIG_KEY,
    originalFetch = globalThis.fetch;
  const encryptionKey = randomBytes(32),
    iv = randomBytes(12),
    secret = randomBytes(16).toString("hex");
  process.env.SYSTEM_CONFIG_KEY = encryptionKey.toString("hex");
  const cipher = createCipheriv("aes-256-gcm", encryptionKey, iv);
  const encrypted = Buffer.concat([
    cipher.update(secret, "utf8"),
    cipher.final(),
  ]);
  const mapCredential = [iv, cipher.getAuthTag(), encrypted]
    .map((v) => v.toString("base64"))
    .join(".");
  const client = {
    systemSetting: { findUnique: async () => ({ value: { mapCredential } }) },
  } as unknown as PrismaClient;
  const requests: URL[] = [];
  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    requests.push(url);
    if (url.hostname === "restapi.amap.com")
      assert.equal(url.searchParams.get("key"), secret);
    return Response.json(respond(url));
  };
  try {
    await run(new Amap(client), requests);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.SYSTEM_CONFIG_KEY;
    else process.env.SYSTEM_CONFIG_KEY = originalKey;
  }
}
function districtResponse(url: URL) {
  const parent = url.searchParams.get("keywords")!;
  return {
    status: "1",
    districts: [
      {
        name: "父区域",
        adcode: parent,
        level: "country",
        districts: hierarchy[parent] || [],
      },
    ],
  };
}
test("GPS is converted before reverse geocoding and scope uses actual child districts", async () => {
  await withProvider(
    async (provider, requests) => {
      const result = await provider.gps({ latitude: 20, longitude: 110 });
      assert.equal(result.locatedCity, "海口市");
      assert.deepEqual(result.coordinates, {
        longitude: 110.004,
        latitude: 20.003,
      });
      assert.deepEqual(result.rawCoordinates, { latitude: 20, longitude: 110 });
      assert.deepEqual(result.scope, scope);
      assert.equal(requests[0].searchParams.get("coordsys"), "gps");
      assert.equal(
        requests[1].searchParams.get("location"),
        "110.004000,20.003000",
      );
    },
    (url) => {
      if (url.pathname.endsWith("convert"))
        return { status: "1", locations: "110.004,20.003" };
      if (url.pathname.endsWith("regeo"))
        return { status: "1", regeocode: { addressComponent: address } };
      return districtResponse(url);
    },
  );
});
test("town search rejects out-of-scope POIs and altered scope; city search can broaden", async () => {
  await withProvider(
    async (provider, requests) => {
      const result = await provider.search("公园", scope, 1);
      assert.deepEqual(
        result.data.map((p) => p.id),
        ["inside"],
      );
      assert.equal(result.data[0].coordinateSystem, "gcj02");
      const query = requests.find((u) => u.pathname.endsWith("place/text"))!;
      assert.equal(query.searchParams.get("city"), "460105");
      assert.equal(query.searchParams.get("citylimit"), "true");
      assert.equal(query.searchParams.get("extensions"), "all");
      const broad = await provider.search("公园", scope.slice(0, 2), 1);
      assert.equal(broad.data.length, 2);
      await assert.rejects(
        provider.search("公园", [{ ...scope[0], name: "伪造区域" }], 1),
        /重新选择区域/,
      );
    },
    (url) => {
      if (url.pathname.endsWith("config/district"))
        return districtResponse(url);
      if (url.pathname.endsWith("regeo"))
        return {
          status: "1",
          regeocode: {
            addressComponent: {
              ...address,
              township: url.searchParams
                .get("location")
                ?.startsWith("110.100000")
                ? "长流镇"
                : "西秀镇",
            },
          },
        };
      return {
        status: "1",
        pois: ["inside", "outside"].map((id, i) => ({
          id,
          name: "公园",
          address: [],
          location: `${110.1 + i},20`,
          pname: "海南省",
          cityname: "海口市",
          adname: "秀英区",
          adcode: "460105",
        })),
      };
    },
  );
});
test("mainland IP uses explicit visitor address; private addresses never locate the server", async () => {
  await withProvider(
    async (provider, requests) => {
      assert.deepEqual(await provider.ip("127.0.0.1"), { scope: [] });
      assert.deepEqual(await provider.ip("192.168.1.10"), { scope: [] });
      assert.equal(requests.length, 0);
      const result = await provider.ip("::ffff:36.101.1.1");
      assert.equal(result.locatedCity, "海口市");
      assert.deepEqual(result.approximateCoordinates, {
        latitude: 20,
        longitude: 110,
      });
      assert(!("coordinates" in result));
      assert.equal(requests[0].searchParams.get("ip"), "36.101.1.1");
      assert(requests.every((u) => u.hostname === "restapi.amap.com"));
    },
    (url) =>
      url.pathname.endsWith("/ip")
        ? {
            status: "1",
            province: "海南省",
            city: "海口市",
            adcode: "460100",
            rectangle: "109,19;111,21",
          }
        : districtResponse(url),
  );
});
test("foreign IP is classified overseas, never exposes a foreign city name", async () => {
  await withProvider(
    async (provider) => {
      const result = await provider.ip("8.8.8.8");
      assert.equal(result.locatedCity, "海外");
      assert(!("coordinates" in result));
    },
    (url) =>
      url.hostname === "ipwho.is"
        ? {
            success: true,
            country_code: "JP",
            city: "东京都",
            region: "东京",
            latitude: 35,
            longitude: 139,
          }
        : { status: "1", province: [], city: [], adcode: [], rectangle: [] },
  );
});
for (const ip of ["203.0.113.25", "2001:db8::25"]) {
  test(`mainland fallback resolves a city without claiming GPS precision: ${ip}`, async () => {
    await withProvider(async (provider) => {
      const result = await provider.ip(ip);
      assert.equal(result.locatedCity, "海口市");
      assert.deepEqual(result.approximateCoordinates, { latitude: 20.03, longitude: 110.34 });
      assert(!("coordinates" in result));
      assert.deepEqual(result.scope, []);
    }, (url) => url.hostname === "ipwho.is"
      ? { success: true, country_code: "CN", city: "海口", region: "海南省", latitude: 20.03, longitude: 110.34 }
      : { status: "1", province: [], city: [], adcode: [], rectangle: [] });
  });
}

test("unknown mainland fallback does not invent a city or classify it as overseas", async () => {
  await withProvider(async (provider) => {
    assert.deepEqual(await provider.ip("203.0.113.26"), { scope: [] });
  }, (url) => url.hostname === "ipwho.is"
    ? { success: true, country_code: "CN", city: "未知名称", region: "海南省", latitude: 20, longitude: 110 }
    : { status: "1", province: [], city: [], adcode: [], rectangle: [] });
});

test("quota failures retry once then return safe user-facing error", async () => {
  const originalWarn = console.warn,
    warnings: unknown[][] = [];
  console.warn = (...args) => {
    warnings.push(args);
  };
  try {
    await withProvider(
      async (provider, requests) => {
        await assert.rejects(provider.districts(), /暂时无法查询地点/);
        assert.equal(requests.length, 2);
        assert.deepEqual(warnings, [
          ["AMap service error", "config/district", "10021"],
        ]);
      },
      () => ({ status: "0", infocode: "10021" }),
    );
  } finally {
    console.warn = originalWarn;
  }
});
