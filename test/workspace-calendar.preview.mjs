// Local visual/keyboard smoke harness. No auth bypass or database writes.
// Run: mise exec -- node test/workspace-calendar.preview.mjs
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import { createServer } from "vite";

const server = await createServer({
  configFile: false,
  cacheDir: "node_modules/.vite-calendar-preview",
  optimizeDeps: {
    noDiscovery: true,
    include: [
      "react",
      "react-dom",
      "react-dom/client",
      "react/jsx-runtime",
      "react/jsx-dev-runtime",
      "radix-ui",
      "lucide-react",
      "motion/react",
      "sonner",
      "clsx",
      "tailwind-merge",
      "class-variance-authority",
    ],
  },
  resolve: { alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) } },
  server: { host: "127.0.0.1", port: 5189, strictPort: true },
  plugins: [
    tailwindcss(),
    {
      name: "calendar-preview-fixture",
      enforce: "pre",
      resolveId(source, importer) {
        if (
          source === "../../booking.functions" &&
          importer?.endsWith("/workspace/calendar/use-calendar.ts")
        )
          return "\0calendar-fixture";
      },
      load(id) {
        if (id === "\0calendar-entry")
          return `import React from 'react';import {createRoot} from 'react-dom/client';import '/src/features/workspace/styles/admin.css';import {WorkspaceCalendar} from '/src/features/booking/pages/calendar-page.tsx';createRoot(document.getElementById('root')).render(React.createElement(WorkspaceCalendar));`;
        if (id !== "\0calendar-fixture") return;
        return `
        import { freeBookingRanges } from '/src/features/booking/lib/booking-availability.ts';
        let outgoing = [];
        let canceled = false;
        let overrides = [];
        let events = [];
        const stamp = (date) => date.toISOString();
        export async function getCalendar({data}) {
          const first = new Date(data.startsAt);
          const last = new Date(data.endsAt);
          const morning = new Date(first); morning.setHours(10, 0, 0, 0);
          const finish = new Date(morning.getTime() + 3600000);
          const event = { id: 'test-private', bookingId: null, startsAt: stamp(morning), endsAt: stamp(finish), title: '私人研究時間', purpose: null, location: null, otherMember: null };
          const busy = canceled ? [] : [{startsAt: morning, endsAt: finish}];
          const window = { startsAt: new Date(Math.max(first.getTime(), Date.now() + 3600000)), endsAt: last };
          const availability = freeBookingRanges(window, busy).map((range, i) => ({id: String(i), startsAt: stamp(range.startsAt), endsAt: stamp(range.endsAt)}));
          return {
            events: [...(canceled ? [] : [event]), ...events].filter(e => e.startsAt < data.endsAt && e.endsAt > data.startsAt),
            recipients: [{ id:'test-recipient', displayName:'測試成員', title:'研究生', restrictedHours:false, availability, busy:busy.map(range => ({startsAt:stamp(range.startsAt),endsAt:stamp(range.endsAt)})) }],
            incoming: [], outgoing, availability: overrides, notifications: [], history: [],
          };
        }
        export async function requestBookingFn({data}) {
          outgoing.push({ ...data, id:data.requestKey, to:'測試成員', expiresAt:new Date(Date.now()+86400000).toISOString() });
          return {ok:true};
        }
        export async function addPersonalEventFn({data}) { events.push({...data,id:'test-added',bookingId:null,purpose:null,otherMember:null,location:null}); return {ok:true}; }
        export async function cancelPersonalEventFn() { canceled = true; return {ok:true}; }
        export async function withdrawBookingFn({data}) { outgoing=outgoing.filter(item=>item.id!==data.bookingId); return {ok:true}; }
        export async function addAvailabilityFn({data}) { overrides.push({...data,id:crypto.randomUUID()}); return {ok:true}; }
        export async function removeAvailabilityFn({data}) { overrides=overrides.filter(item=>item.id!==data.id); return {ok:true}; }
        export async function acceptBookingFn() { return {ok:true}; }
        export async function cancelBookingFn() { return {ok:true}; }
        export async function declineBookingFn() { return {ok:true}; }
      `;
      },
      configureServer(vite) {
        vite.middlewares.use(async (req, res, next) => {
          if (req.url !== "/") return next();
          res.setHeader("Content-Type", "text/html; charset=utf-8");
          res.end(
            await vite.transformIndexHtml(
              "/",
              `<!doctype html><html lang="zh-Hant"><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Calendar local fixture</title><style>body{margin:0;padding:24px;background:#f5f6f3;font-family:system-ui}h1{font-size:22px;margin:0 0 16px}main{max-width:1280px;margin:auto}@media(max-width:600px){body{padding:12px}}</style></head><body><main><h1>行事曆互動測試 · 僅本機假資料</h1><div id="root"></div></main><script type="module" src="/@id/__x00__calendar-entry"></script></body></html>`,
            ),
          );
        });
      },
    },
  ],
});
await server.listen();
server.printUrls();
