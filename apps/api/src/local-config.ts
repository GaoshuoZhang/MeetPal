import { resolve } from "node:path";
import { config } from "dotenv";

config({ path: resolve(process.cwd(), "../../.env"), quiet: true });

export function databaseUrl(): URL {
  if (process.env.DATABASE_URL) return new URL(process.env.DATABASE_URL);
  const password = process.env.MYSQL_PASSWORD;
  if (!password)
    throw new Error("Missing MySQL credentials. Run pnpm run setup.");
  const url = new URL("mysql://woolai@127.0.0.1:3307/woolai");
  url.password = password;
  return url;
}
