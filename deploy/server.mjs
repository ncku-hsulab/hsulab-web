import { resolve, sep } from "node:path";
import { isIP } from "node:net";
import start from "../dist/server/server.js";

const root = resolve("dist/client");
const server = Bun.serve({
  hostname: process.env.HOST ?? "0.0.0.0",
  port: Number(process.env.PORT ?? 3000),
  async fetch(request, server) {
    const peer = server.requestIP(request)?.address;
    const trusted = (process.env.TRUSTED_PROXY_IPS ?? "").split(",");
    const forwarded = request.headers.get("cf-connecting-ip");
    const fromProxy = peer && trusted.includes(peer);
    if (fromProxy && process.env.WEBSITE_PUBLIC_ORIGIN) {
      const incoming = new URL(request.url);
      request = new Request(
        process.env.WEBSITE_PUBLIC_ORIGIN + incoming.pathname + incoming.search,
        request,
      );
    }
    // h3's native address path reads Request.ip; it must not trust arbitrary XFF.
    Object.defineProperty(request, "ip", {
      value: fromProxy && forwarded && isIP(forwarded) ? forwarded : peer,
    });
    const url = new URL(request.url);
    if (url.pathname === "/healthz") return new Response("ok");
    if (request.method === "GET" || request.method === "HEAD") {
      let path;
      try {
        path = resolve(root, `.${decodeURIComponent(url.pathname)}`);
      } catch {
        return new Response("Bad request", { status: 400 });
      }
      if (!path.startsWith(root + sep)) {
        if (path !== root) return new Response("Not found", { status: 404 });
      } else {
        const file = Bun.file(path);
        if (await file.exists()) {
          return new Response(request.method === "HEAD" ? null : file, {
            headers: {
              "Content-Type": file.type,
              "Cache-Control": url.pathname.startsWith("/assets/")
                ? "public, max-age=31536000, immutable"
                : "public, max-age=300",
            },
          });
        }
      }
    }
    return start.fetch(request);
  },
});
console.log(`Website listening on ${server.url}`);
