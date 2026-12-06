# Realtime updates for the workspace

Open workspace pages (行事曆與預約, 動態 and the navigation badges) update within a second
when something changes for the member: an invitation, an answer, a cancellation, an expiry, a
calendar entry edited on another device, a notification read in another tab. Portal uses the
same design (portal `docs/REALTIME.md`); the website has its own table, channel and process.

## Flow

1. A change publishes an event in the same transaction:
   `publish(tx, { kind, audience: { memberIds }, data })` (`src/server/realtime/events.server.ts`).
   It inserts a `RealtimeEvent` row; a statement trigger runs `pg_notify('website_events', '')`.
   PostgreSQL delivers the NOTIFY only at commit and drops it on rollback.
2. Each replica keeps one LISTEN connection outside Prisma's pool (`PgBus`,
   `bus.server.ts`). On a notification its `EventHub` (`hub.server.ts`) reads the rows after
   the last id it delivered, once for all streams, and gives each row to the streams whose
   member is in the audience. Rows from transactions that committed out of order are caught by
   a 30 s lookback with a seen-set.
3. `GET /api/events` (`src/routes/api/events.ts`) is the member's Server-Sent Events stream:
   the session cookie only (bearer refused), same origin only, `retry: 3000`, a heartbeat
   comment every 25 s (Cloudflare drops responses idle for 100 s; `deploy/server.mjs` lifts
   Bun's 10 s idle timeout for this path).
4. The browser keeps one `EventStream` per tab (`src/features/realtime/lib/event-stream.ts`):
   open only while the tab is visible, closed after 30 s hidden, reconnecting with backoff
   (1 s → 30 s, jitter) from the last event id. Pages call `useRealtimeRefresh(kinds, refresh)`;
   bursts are coalesced. The badges poll every 15 s only while the stream is down.

## Events

| Kind | Data | Published by | Refreshes |
| --- | --- | --- | --- |
| `notifications` | `{ type: "new" \| "read" }` | `notify()`, `retireSubject()`, `markRead`, `markAllRead` | badges, calendar (動態) |
| `calendar` | `{ bookingId? }` | every booking change (`notifyBooking`), invitation expiry, personal event create/update/delete | calendar, badges |

Events say only what changed; pages refetch through their usual server functions, which apply
the usual permissions.

## Failure modes

- **Replica restart or a dropped connection.** The browser reconnects to either replica with
  `Last-Event-ID`; ids come from one sequence, so the other replica resumes in place. Rows
  older than 10 minutes, more than 500 missed, or a pruned gap get one `resync` (refetch all).
  After any unplanned reconnect pages refetch anyway, covering a late commit with a smaller id.
- **LISTEN connection down.** The bus reconnects with backoff; the hub reads everything after
  its last id when it is back. Streams stay open meanwhile.
- **Sign-out or revoked access.** The website session is a sealed cookie checked against
  Portal per request, so a stream lives 5 minutes: the hub sends `reconnect`, the browser opens
  a new stream at once (checked again) and nothing is refetched.
- **Too many tabs.** At most 10 streams per member per replica; the oldest gets `replaced` and
  waits 30 s before trying again.
- **Idle cost.** No work per idle stream beyond the heartbeat; one indexed read per commit
  burst per replica. `RealtimeEvent` rows older than 15 minutes are deleted in batches by the hourly
  `pruneHistory`, so the table never grows with time. The table is UNLOGGED (no WAL): a
  database crash empties it and open pages get one `resync`; its id sequence stays logged, so ids
  never repeat.

## Why not Redis

Every event starts in a PostgreSQL transaction, and NOTIFY is transactional: "after commit,
never after rollback" comes for free, where Redis pub/sub would need an outbox and a relay.
The table gives resume across replicas, which Redis pub/sub does not keep. Two replicas and a
lab's members are far below what one LISTEN connection and one indexed read per commit can
serve, and the cluster has no Redis to operate, back up or secure.

## The background worker uses the same bus

The worker (`booking-expiry-worker.ts`) keeps its own `PgBus` on the `website_worker` channel.
Statement triggers notify it at commit: `deliver` when email or push deliveries are queued,
`reminders` when calendar entries are written, `expire` when invitations are written. Each job
then sleeps until its next due time (the earliest pending delivery, invitation deadline or alert)
and runs at least once a minute in case a wake is lost; after the listener reconnects every woken
job runs once. A lease per job (`WorkerLease`, UNLOGGED) keeps a second worker, as during a
rollout, from running the same job at the same time.
