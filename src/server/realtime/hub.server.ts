import type { PrismaClient } from "@/generated/prisma/client.js";
import type { NotificationBus } from "./bus.server";
import { EVENTS_CHANNEL, visibleTo, type StoredEvent } from "./events.server";

/** One frame on the wire; `comment` frames keep idle connections open. */
export type Frame =
  | { id: string; event: string; data: string }
  | { event: "resync" | "replaced" | "reconnect"; data: string }
  | { comment: string };

/** Where a connection's frames go (the SSE response); `close` ends it from the server side. */
export interface EventSink {
  send(frame: Frame): void;
  close(): void;
}

export type Viewer = { memberId: string };

type Connection = {
  viewer: Viewer;
  sink: EventSink;
  /** Ids sent by the resume replay, so the live drain does not send them twice. */
  replayed: Set<bigint>;
  openedAt: number;
};

export type HubOptions = {
  /** How far back `Last-Event-ID` can resume; older gaps get a `resync`. */
  replayWindowMs?: number;
  replayRows?: number;
  /** Streams per member on this replica; the oldest gives way. */
  maxPerMember?: number;
  heartbeatMs?: number;
  /**
   * How long one stream lives. The sign-in is a sealed cookie checked against Portal per
   * request, so a stream asks the browser to reconnect (and be checked again) this often.
   */
  maxAgeMs?: number;
  now?: () => number;
};

const DEFAULTS: Required<Omit<HubOptions, "now">> = {
  replayWindowMs: 10 * 60_000,
  replayRows: 500,
  maxPerMember: 10,
  // Cloudflare closes a response idle for 100 s; well within that.
  heartbeatMs: 25_000,
  maxAgeMs: 5 * 60_000,
};

/** How far back each read looks for rows whose transaction committed late. */
const LOOKBACK_MS = 30_000;

type Db = Pick<PrismaClient, "realtimeEvent">;

/**
 * This replica's side of the realtime channel (docs/realtime.md). On every notification (and
 * whenever the listener reconnects) it reads the events after the last one it saw, in one query
 * however many streams are open, and hands each to the streams whose member may see it. Ids
 * come from one sequence, so a stream that reconnects to the other replica resumes in place.
 */
export class EventHub {
  private readonly db: Db;
  private readonly bus: NotificationBus;
  private readonly options: Required<HubOptions>;
  private readonly connections = new Set<Connection>();
  private readonly timers: ReturnType<typeof setInterval>[] = [];
  private readonly offs: (() => void)[] = [];
  private lastId: bigint | null = null;
  /** Ids delivered within the lookback (see drainOnce), with when they were. */
  private readonly seen = new Map<bigint, number>();
  private draining: Promise<void> | null = null;
  private again = false;
  constructor(db: Db, bus: NotificationBus, options: HubOptions = {}) {
    this.db = db;
    this.bus = bus;
    this.options = { ...DEFAULTS, now: Date.now, ...options };
  }
  get size(): number {
    return this.connections.size;
  }
  start(): void {
    this.offs.push(
      this.bus.subscribe(EVENTS_CHANNEL, () => void this.drain()),
      // Back from a lost connection: catch up on what was notified meanwhile.
      this.bus.onConnectionChange((up) => {
        if (up) void this.drain();
      }),
    );
    const every = (ms: number, run: () => void) => {
      const timer = setInterval(() => {
        if (this.connections.size) run();
      }, ms);
      timer.unref?.();
      this.timers.push(timer);
    };
    every(this.options.heartbeatMs, () => this.heartbeat());
    every(Math.min(this.options.maxAgeMs, 60_000), () => this.expire());
  }
  async stop(): Promise<void> {
    for (const off of this.offs.splice(0)) off();
    for (const timer of this.timers.splice(0)) clearInterval(timer);
    for (const connection of this.connections) this.drop(connection, true);
    await this.draining;
  }

  /**
   * Opens a stream for a member, resuming after `lastEventId` when it is within the replay
   * window (otherwise one `resync`). Returns the function that ends it (on disconnect).
   */
  async connect(viewer: Viewer, sink: EventSink, lastEventId?: bigint | null): Promise<() => void> {
    const head = await this.head();
    const connection: Connection = {
      viewer,
      sink,
      replayed: new Set(),
      openedAt: this.options.now(),
    };
    if (lastEventId !== undefined && lastEventId !== null && lastEventId < head)
      await this.replay(connection, lastEventId, head);
    this.connections.add(connection);
    this.enforceCap(viewer.memberId);
    // Anything that arrived while this was connecting.
    void this.drain();
    return () => this.drop(connection, false);
  }

  /** The newest event id this replica has delivered (read once, then followed). */
  private async head(): Promise<bigint> {
    if (this.lastId !== null) return this.lastId;
    const now = this.options.now();
    const [newest, recent] = await Promise.all([
      this.db.realtimeEvent.findFirst({ orderBy: { id: "desc" }, select: { id: true } }),
      // Already in the past for this replica: the lookback must not deliver them as new.
      this.db.realtimeEvent.findMany({
        where: { createdAt: { gt: new Date(now - LOOKBACK_MS) } },
        select: { id: true },
      }),
    ]);
    for (const row of recent) this.seen.set(row.id, now);
    const id = newest?.id ?? 0n;
    if (this.lastId === null || this.lastId < id) this.lastId = id;
    return this.lastId;
  }

  private async replay(connection: Connection, after: bigint, upTo: bigint) {
    const { replayRows, replayWindowMs } = this.options;
    const [rows, oldest] = await Promise.all([
      this.db.realtimeEvent.findMany({
        where: { id: { gt: after, lte: upTo } },
        orderBy: { id: "asc" },
        take: replayRows + 1,
      }),
      this.db.realtimeEvent.findFirst({ orderBy: { id: "asc" }, select: { id: true } }),
    ]);
    const windowStart = this.options.now() - replayWindowMs;
    const pruned = !oldest || oldest.id > after + 1n;
    const tooMany = rows.length > replayRows;
    const tooOld = rows.some((row) => row.createdAt.getTime() < windowStart);
    if (pruned || tooMany || tooOld) {
      connection.sink.send({ event: "resync", data: "{}" });
      return;
    }
    for (const row of rows) {
      this.offer(connection, row);
      connection.replayed.add(row.id);
    }
  }

  /** Reads events after the last one seen and delivers them; one read at a time. */
  drain(): Promise<void> {
    if (this.draining) {
      this.again = true;
      return this.draining;
    }
    this.draining = (async () => {
      try {
        do {
          this.again = false;
          await this.drainOnce();
        } while (this.again);
      } catch (error) {
        console.warn("Realtime read failed", error);
      } finally {
        this.draining = null;
      }
    })();
    return this.draining;
  }

  /**
   * Ids come from a sequence, and transactions commit in any order: a smaller id can become
   * visible after a larger one was delivered. So each read also looks back over the last
   * `LOOKBACK_MS` of rows and skips the ids already delivered.
   */
  private async drainOnce() {
    await this.head();
    const now = this.options.now();
    for (const [id, at] of this.seen) if (at < now - 2 * LOOKBACK_MS) this.seen.delete(id);
    for (;;) {
      const rows = await this.db.realtimeEvent.findMany({
        where: {
          OR: [{ id: { gt: this.lastId! } }, { createdAt: { gt: new Date(now - LOOKBACK_MS) } }],
        },
        orderBy: { id: "asc" },
        take: 500,
      });
      for (const row of rows) {
        if (this.seen.has(row.id)) continue;
        this.seen.set(row.id, now);
        for (const connection of this.connections) this.offer(connection, row);
      }
      const newest = rows.at(-1)?.id;
      if (newest !== undefined && newest > this.lastId!) this.lastId = newest;
      if (rows.length < 500) return;
    }
  }

  private offer(connection: Connection, row: StoredEvent) {
    if (connection.replayed.has(row.id)) return;
    if (!visibleTo(row, connection.viewer)) return;
    this.safeSend(connection, {
      id: row.id.toString(),
      event: row.kind,
      data: JSON.stringify(row.data ?? {}),
    });
  }

  private safeSend(connection: Connection, frame: Frame) {
    try {
      connection.sink.send(frame);
    } catch {
      this.drop(connection, true);
    }
  }

  private enforceCap(memberId: string) {
    const mine = [...this.connections]
      .filter((connection) => connection.viewer.memberId === memberId)
      .sort((a, b) => a.openedAt - b.openedAt);
    for (const connection of mine.slice(0, Math.max(0, mine.length - this.options.maxPerMember))) {
      this.safeSend(connection, { event: "replaced", data: "{}" });
      this.drop(connection, true);
    }
  }

  private drop(connection: Connection, close: boolean) {
    if (!this.connections.delete(connection)) return;
    if (close)
      try {
        connection.sink.close();
      } catch {
        // Already gone.
      }
  }

  heartbeat(): void {
    for (const connection of this.connections) this.safeSend(connection, { comment: "ping" });
  }

  /** Streams past their age reconnect at once, so the sign-in is checked again. */
  expire(): void {
    const oldest = this.options.now() - this.options.maxAgeMs;
    for (const connection of this.connections)
      if (connection.openedAt <= oldest) {
        this.safeSend(connection, { event: "reconnect", data: "{}" });
        this.drop(connection, true);
      }
  }
}
