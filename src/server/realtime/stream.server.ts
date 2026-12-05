import { websiteDb } from "@/server/db.server";
import { PgBus } from "./bus.server";
import { EVENTS_CHANNEL } from "./events.server";
import { EventHub, type EventSink, type Frame } from "./hub.server";

const key = Symbol.for("hsulab.website.realtime");
type Global = typeof globalThis & { [key]?: { bus: PgBus; hub: EventHub } };

/**
 * The process's bus and hub, started on the first stream (dev reloads reuse them). Null when
 * the database is not configured.
 */
export function realtimeHub(): EventHub | null {
  const scope = globalThis as Global;
  if (scope[key]) return scope[key].hub;
  const url = process.env.DATABASE_URL;
  if (!url) return null;
  const bus = new PgBus(url, [EVENTS_CHANNEL]);
  const hub = new EventHub(websiteDb(), bus);
  bus.start();
  hub.start();
  scope[key] = { bus, hub };
  return hub;
}

/** A `Last-Event-ID` (header, or `lastEventId` for clients that cannot set headers). */
export function lastEventId(request: Request): bigint | null {
  const raw =
    request.headers.get("last-event-id") ?? new URL(request.url).searchParams.get("lastEventId");
  return raw && /^\d{1,18}$/.test(raw) ? BigInt(raw) : null;
}

const encoder = new TextEncoder();

function encode(frame: Frame): Uint8Array {
  if ("comment" in frame) return encoder.encode(`: ${frame.comment}\n\n`);
  const id = "id" in frame ? `id: ${frame.id}\n` : "";
  return encoder.encode(`${id}event: ${frame.event}\ndata: ${frame.data}\n\n`);
}

/**
 * The SSE response for one member: frames from the hub until the browser goes away or the
 * hub closes it. Nothing is buffered beyond the stream's own queue.
 */
export async function eventStreamResponse(
  hub: EventHub,
  memberId: string,
  resumeAfter: bigint | null,
): Promise<Response> {
  let end: (() => void) | null = null;
  let closed = false;
  let controllerRef: ReadableStreamDefaultController<Uint8Array> | null = null;
  const finish = () => {
    if (closed) return;
    closed = true;
    end?.();
    try {
      controllerRef?.close();
    } catch {
      // Already closed.
    }
  };
  const sink: EventSink = {
    send(frame) {
      if (closed || !controllerRef) throw new Error("stream closed");
      controllerRef.enqueue(encode(frame));
    },
    close: finish,
  };
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      controllerRef = controller;
      // Reconnect after 3 s unless the client backs off further on its own.
      controller.enqueue(encoder.encode("retry: 3000\n\n"));
      const stop = await hub.connect({ memberId }, sink, resumeAfter);
      if (closed) stop();
      else end = stop;
    },
    cancel() {
      finish();
    },
  });
  return new Response(body, {
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-store, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
      "x-robots-tag": "noindex, nofollow",
    },
  });
}
