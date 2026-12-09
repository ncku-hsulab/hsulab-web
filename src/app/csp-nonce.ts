import { randomBytes } from "node:crypto";

/**
 * The per-request CSP nonce. The request middleware (src/start.ts) runs each page request in
 * its store; the router reads it while it is created for that request. The store comes from
 * process.getBuiltinModule so the shared router module never imports a Node-only module into
 * the browser bundle; in the browser there is no store and no nonce.
 */
type NonceStore = {
  getStore(): string | undefined;
  run<T>(nonce: string, callback: () => T): T;
};

type NodeProcess = { getBuiltinModule?: (id: string) => unknown };
const asyncHooks = (globalThis as { process?: NodeProcess }).process?.getBuiltinModule?.(
  "node:async_hooks",
) as { AsyncLocalStorage?: new () => NonceStore } | undefined;

const store: NonceStore | undefined = asyncHooks?.AsyncLocalStorage
  ? new asyncHooks.AsyncLocalStorage()
  : undefined;

export function runWithCspNonce<T>(nonce: string, callback: () => T): T {
  return store ? store.run(nonce, callback) : callback();
}

export function currentCspNonce(): string | undefined {
  return store?.getStore();
}

/** A fresh nonce: 128 random bits, base64. */
export function newCspNonce(): string {
  return randomBytes(16).toString("base64");
}
