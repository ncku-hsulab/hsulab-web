import { config } from "dotenv";

// Loads local settings for tests run by hand. `mise run ci` points WEBSITE_ENV_FILE at an empty
// file so a developer's .env.local (Mailpit, OIDC, push keys) cannot change what CI checks.
config({ path: process.env.WEBSITE_ENV_FILE || ".env.local", quiet: true });
