import assert from "node:assert/strict";
import { test } from "node:test";
import { devEnvironment, parseDevConfig } from "./dev-config.mjs";

const key = "a".repeat(64);

test("uses the project's MySQL password without exposing inherited database settings", () => {
  const config = parseDevConfig(`MYSQL_PASSWORD="local#password"\nSYSTEM_CONFIG_KEY=${key}\n`);
  assert.equal(config.host, "127.0.0.1");
  assert.equal(config.port, 3307);
  assert.equal(config.password, "local#password");
  assert.equal(config.managed, true);
  const env = devEnvironment({ DATABASE_URL: "mysql://wrong", MEETPAL_DEMO: "1", MEETPAL_DEMO_DATABASE_URL: "file:bad" }, config.values);
  assert.equal(env.DATABASE_URL, "");
  assert.equal(env.MEETPAL_DEMO, "0");
  assert.equal(env.MEETPAL_DEMO_DATABASE_URL, undefined);
});

test("accepts an explicit MySQL URL, and rejects placeholders or invalid configuration", () => {
  const config = parseDevConfig(`DATABASE_URL="mysql://person:p%40ss@db.example:3310/app"\nSYSTEM_CONFIG_KEY=${key}\n`);
  assert.equal(config.managed, false);
  assert.equal(config.host, "db.example");
  assert.equal(config.port, 3310);
  assert.equal(config.password, "p@ss");
  assert.throws(() => parseDevConfig(`MYSQL_PASSWORD=replace-with-password\nSYSTEM_CONFIG_KEY=${key}`));
  assert.throws(() => parseDevConfig(`DATABASE_URL=postgres://user@host/db\nSYSTEM_CONFIG_KEY=${key}`));
  assert.throws(() => parseDevConfig("MYSQL_PASSWORD=good\nSYSTEM_CONFIG_KEY=bad"));
});
