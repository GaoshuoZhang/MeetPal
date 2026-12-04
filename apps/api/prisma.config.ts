import { defineConfig } from "prisma/config";
import { databaseUrl } from "./src/local-config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  datasource: { url: databaseUrl().toString() },
});
