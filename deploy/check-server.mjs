import assert from "node:assert/strict";
import { spawn } from "node:child_process";

const child = spawn("bun", ["deploy/server.mjs"], {
  env: { ...process.env, PORT: "0", HOST: "127.0.0.1" },
  stdio: ["ignore", "pipe", "inherit"],
});
try {
  const origin = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Bun server did not start")), 15000);
    child.stdout.on("data", (chunk) => {
      const match = String(chunk).match(/http:\/\/127\.0\.0\.1:\d+/);
      if (match) {
        clearTimeout(timer);
        resolve(match[0]);
      }
    });
    child.on("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`Server exited: ${code}`));
    });
  });
  assert.equal(await (await fetch(`${origin}/healthz`)).text(), "ok");
  const traversal = await fetch(`${origin}/..%2fserver%2fserver.js`);
  assert.equal(traversal.status, 404);
  // Above the 12 MiB body ceiling: refused before the app reads it.
  const oversized = await fetch(`${origin}/api/notifications/act`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: new Uint8Array(13 * 1024 * 1024),
  }).catch(() => null);
  assert.ok(!oversized || oversized.status === 413, "oversized bodies are refused");
  const home = await fetch(`${origin}/zh`);
  assert.equal(home.status, 200);
  assert.ok((await home.text()).includes("HsuLab"));
  console.log("Bun production server: health, path boundary, body limit and SSR passed");
} finally {
  child.kill();
}
