import { randomBytes } from "node:crypto";
import { writeFile } from "node:fs/promises";

const password = () => randomBytes(24).toString("hex");
try {
  await writeFile(new URL("../.env", import.meta.url), [
    `MYSQL_PASSWORD=${password()}`,
    `MYSQL_ROOT_PASSWORD=${password()}`,
    "",
  ].join("\n"), { flag: "wx", mode: 0o600 });
} catch (error) {
  if (error.code !== "EEXIST") throw error;
}
