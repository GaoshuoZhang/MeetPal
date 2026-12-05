import { randomBytes } from "node:crypto";
import { readFile, writeFile, appendFile } from "node:fs/promises";

const password = () => randomBytes(24).toString("hex");
try {
  await writeFile(
    new URL("../.env", import.meta.url),
    [
      `MYSQL_PASSWORD=${password()}`,
      `MYSQL_ROOT_PASSWORD=${password()}`,
      "ADMIN_USERNAME=admin",
      `ADMIN_PASSWORD=${password()}`,
      "",
    ].join("\n"),
    { flag: "wx", mode: 0o600 },
  );
} catch (error) {
  if (error.code !== "EEXIST") throw error;
}
const envFile = new URL("../.env", import.meta.url);
const content = await readFile(envFile, "utf8");
const missing = [];
if (!/^\s*(?:export\s+)?SYSTEM_CONFIG_KEY\s*=/m.test(content))
  missing.push(`SYSTEM_CONFIG_KEY=${randomBytes(32).toString("hex")}`);
if (!/^\s*(?:export\s+)?MYSQL_PASSWORD\s*=/m.test(content))
  missing.push(`MYSQL_PASSWORD=${password()}`);
if (!/^\s*(?:export\s+)?MYSQL_ROOT_PASSWORD\s*=/m.test(content))
  missing.push(`MYSQL_ROOT_PASSWORD=${password()}`);
if (!/^\s*(?:export\s+)?ADMIN_USERNAME\s*=/m.test(content))
  missing.push("ADMIN_USERNAME=admin");
if (!/^\s*(?:export\s+)?ADMIN_PASSWORD\s*=/m.test(content))
  missing.push(`ADMIN_PASSWORD=${password()}`);
if (missing.length) await appendFile(envFile, "\n" + missing.join("\n") + "\n");
