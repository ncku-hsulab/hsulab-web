import { config } from "dotenv";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client.js";

config({ path: process.env.WEBSITE_ENV_FILE || ".env.local", quiet: true });

let client: PrismaClient | undefined;

export function websiteDb(): PrismaClient {
  if (client) return client;

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("Website DATABASE_URL is not configured");

  client = new PrismaClient({
    adapter: new PrismaPg({ connectionString, connectionTimeoutMillis: 3000 }),
  });
  return client;
}
