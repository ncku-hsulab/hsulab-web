import { config } from "dotenv";
import { defineConfig } from "prisma/config";

config({ path: process.env.WEBSITE_ENV_FILE || ".env.local", quiet: true });

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: { url: process.env.DATABASE_URL },
});
