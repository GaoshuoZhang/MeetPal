import assert from "node:assert/strict";
import { test } from "node:test";
import { demoDistricts, demoSearch } from "../src/demo-places";

test("demo region hierarchy and city-prefixed search use the sample POIs", () => {
  const province = demoDistricts()[0];
  const city = demoDistricts(province.adcode).find((item) => item.name === "海口市")!;
  assert(city);
  assert(demoSearch("海口市万绿园", [province, city], 1).data.some((item) => item.name === "万绿园"));
  assert.equal(demoSearch("三亚市万绿园", [province, city], 1).data.length, 0);
});

test("demo search validates scope and pagination", () => {
  assert.throws(() => demoSearch("公园", [{ name: "伪造", adcode: "460000", level: "province" }], 1));
  const first = demoSearch("公园", [], 1);
  assert(first.data.length > 0);
  assert(first.data.length <= 10);
  assert.equal(demoSearch("不存在的地点", [], 1).data.length, 0);
});
