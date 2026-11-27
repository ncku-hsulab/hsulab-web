import { getPublicAuthStatus } from "@/features/auth/server/public-auth.functions";

type Status = Awaited<ReturnType<typeof getPublicAuthStatus>>;

/** Shared briefly, so the public menu and edit pencils on one page ask once. */
const reuseFor = 60_000;
let shared: { at: number; status: Promise<Status> } | null = null;

/**
 * Whether this browser is signed in, asked once per page view (browser only). Signing in or
 * out goes through a full page load, which starts afresh; failures are not remembered.
 */
export function publicAuthStatus(): Promise<Status> {
  if (shared && Date.now() - shared.at < reuseFor) return shared.status;
  const status = getPublicAuthStatus();
  const entry = { at: Date.now(), status };
  shared = entry;
  status.catch(() => {
    if (shared === entry) shared = null;
  });
  return status;
}
