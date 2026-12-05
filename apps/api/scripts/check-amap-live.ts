import "reflect-metadata";
import { DatabaseService } from "../src/database.service";
import { Amap } from "../src/amap";
import { adminSettings } from "../src/settings";
async function main() {
  const db = new DatabaseService(),
    amap = new Amap(db.client);
  try {
    console.log(
      "AMap configured:",
      (await adminSettings(db.client)).amapConfigured,
    );
    if (process.argv.includes("--ip")) {
      for (const ip of ["36.101.1.1", "180.97.33.107", "223.104.1.1"])
        console.log(ip, await amap.ip(ip));
      return;
    }
    for (const [name, latitude, longitude] of [
      ["海口样例", 20.02, 110.18],
      ["香港", 22.3193, 114.1694],
      ["澳门", 22.1987, 113.5439],
      ["台湾", 25.033, 121.5654],
    ] as const) {
      const location = await amap.gps({ latitude, longitude });
      console.log(name, JSON.stringify(location));
      if (name === "海口样例") {
        const siblings = await amap.districts("460100");
        console.log(
          "海口同级区县:",
          siblings.map((r) => r.name),
        );
        const results = await amap.search("公园", location.scope, 1);
        console.log("乡镇搜索:", JSON.stringify(results));
        const broader = await amap.search(
          "公园",
          location.scope.filter((r) => ["province", "city"].includes(r.level)),
          1,
        );
        console.log(
          "城市范围搜索:",
          broader.data.map((v) => ({
            name: v.name,
            city: v.city,
            district: v.district,
          })),
          "next",
          broader.nextPage,
        );
      }
    }
    console.log("mainland IPv4 sample:", await amap.ip("36.101.1.1"));
    console.log("foreign IPv4 sample:", await amap.ip("8.8.8.8"));
  } finally {
    await db.onModuleDestroy();
  }
}
void main().catch((e) => {
  console.error(e instanceof Error ? e.message : "Live check failed");
  process.exitCode = 1;
});
