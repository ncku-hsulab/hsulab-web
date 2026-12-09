# HsuLab website

The laboratory's public website and its publishing workspace. Visitors read about the lab's research, members,
publications, news and blog in Chinese or English; members edit their own pages, publish content, keep a calendar
and take appointments in the workspace at `/workspace`. Portal supplies identities through OIDC; this repository
owns member profiles, publications, content and appointments.

Production: [hsulab.net](https://hsulab.net). Repository: `ncku-hsulab/hsulab-web`.

The stack is TanStack Start, React, TypeScript, PostgreSQL 17, Prisma 7 and Tiptap, served by a Bun SSR server.
Public pages use scoped CSS, GSAP and Three.js for the home experience and Motion for component transitions. The
workspace uses Tailwind CSS and the shared [`@ncku-hsulab/ui`](https://github.com/ncku-hsulab/hsulab-ui) components.

## Features

### Public site

- Bilingual pages under `/zh` and `/en` with the full HTML, titles, canonical URLs and share metadata in the first
  server response; motion is progressive enhancement and respects reduced motion.
- Research, members, publications (with APA and BibTeX), news, blog posts, custom pages and search.
- Brand page with downloadable artwork and entrance videos ([Brand downloads](#brand-downloads)).
- Privacy-friendly analytics with self-hosted Umami: no cookie unless the visitor agrees, no search terms sent
  ([docs/ANALYTICS.md](docs/ANALYTICS.md)).

### Publishing workspace

- Members edit their public profile, photos and publications; editors publish news, posts and custom pages.
- Content is a structured Tiptap document rendered on the server. Published items are edited as draft revisions and
  go live with 發布更新; slug changes keep redirects.
- Images are uploaded only, need alt text to publish, and follow the visibility of the item that uses them.
- Deletion is never blocked; it shows what goes with it and asks for more care when more is affected
  ([Confirmations and deletion](#confirmations-and-deletion)).
- Site analytics for members, from Umami and Google Search Console.

### Calendar, bookings and notifications

- An Apple Calendar-style calendar, weekly availability, group bookings, ICS downloads and a private subscription
  feed. Email and Web Push notifications follow each member's preferences
  ([details](#calendar-bookings-and-notifications)).
- The workspace installs as a PWA.

### API and CLI

Every member-facing workspace action is a `/api/v1` operation (`features/api/lib/contract.ts`, OpenAPI in
`openapi/website-api.json`), backed by the same server-side service as the web page. The
[`hsulab` CLI](https://github.com/ncku-hsulab/hsulab-cli) uses it to write content and profiles from Markdown.

## Development

Bun 1.4.4 and Node.js 24.20.0 are pinned in `mise.toml`. Dependencies use `bun.lock`; production SSR runs on Bun. Tests requiring Node module hooks retain Node.js.

```sh
mise trust
mise install
cp .env.example .env.local
# Configure development-only database, S3 and OIDC values before continuing.
mise exec -- bun install --frozen-lockfile
docker compose -p hsulab-website --env-file .env.local up -d postgres rustfs
docker compose -p hsulab-website --env-file .env.local run --rm -T s3-init
mise exec -- bun run db:migrate
mise exec -- bun run dev -- --port 5173 --strictPort
```

Use [localhost:5173/en](http://localhost:5173/en) or [localhost:5173/zh](http://localhost:5173/zh). The [publishing workspace](http://localhost:5173/workspace) requires a configured Portal OIDC client and an explicitly linked member.

The website database uses port 55433. Local private RustFS uses port 59000; its development console uses 59001. Stop services without removing volumes:

```sh
docker compose -p hsulab-website --env-file .env.local stop postgres rustfs
```

The shared [local development guide](https://github.com/ncku-hsulab/hsulab-portal/blob/main/docs/LOCAL-DEVELOPMENT.md) covers Portal, Mailpit and both projects.

## Commands

| Command                                      | Purpose                                                              |
| -------------------------------------------- | -------------------------------------------------------------------- |
| `bun run dev`                                | Development server                                                   |
| `bun run build` / `bun run start`            | Production bundle and Bun SSR server                                 |
| `mise run ci`                                | Everything CI runs, with throwaway PostgreSQL and S3 containers      |
| `bun run check`                              | Dependency audit, formatting, lint, types and unit tests             |
| `bun run test:integration`                   | Isolated integration checks requiring a local database               |
| `bun run test:security`                      | Cross-account Push subscription ownership against the local database |
| `bun run test:ssr`                           | SSR checks after a production build                                  |
| `bun run test:server`                        | Bun production server: health, path boundary, body limit and SSR     |
| `bun run db:migrate` / `bun run db:generate` | Apply migrations and generate the client                             |
| `bun run db:seed`                            | Add the verified publication seed; does not create member identities |
| `bun run booking:expire`                     | One booking-worker pass: expire invitations, deliver notifications   |
| `bun run brand:app-icons`                    | Regenerate the workspace PWA icons in `public/app/`                  |

Run checks appropriate to the change; installation, migrations and the full suite are not required on every startup.

### Before pushing

`mise run ci` is the whole CI run: the GitHub workflow only installs mise and calls it, so a green local run means a green CI run. It needs Docker, starts PostgreSQL and RustFS on free loopback ports (`CI_PG_PORT` / `CI_S3_PORT` pin them), ignores `.env.local`, and removes the containers when it ends. Run it before every push; add new checks to `scripts/ci.sh`, not to the workflow.

An opt-in pre-push hook runs the fast part (format, lint, types, unit tests). Enable it for this clone only:

```sh
git config core.hooksPath .githooks
```

`bun audit` runs without ignores; the picomatch advisory GHSA-fc5q-39xc-vjpf it used to skip was withdrawn.

## Structure

```text
src/
  routes/          Route loaders, metadata and authorization boundaries
  app/             Site navigation, transitions and error screens
  components/ui/   Shared UI primitives
  hooks/ lib/      Shared hooks, localization and utilities
  server/          Server infrastructure
  features/
    <feature>/
      pages/       Route-facing page components
      components/  Feature UI
      hooks/       State and data-flow hooks
      server/      Server Functions and server-only modules
      lib/         Pure logic, types and configuration
      styles/      Scoped CSS
prisma/            Schema, migrations and verified seed
test/              Unit, integration and SSR checks
deploy/            Production server and container packaging
```

Features include authentication, site navigation, home, content, publications, members, bookings, research, search, rich text and the publishing workspace. Use `./` imports within a directory and `@/` across directories. Browser-callable `*.functions.ts` handlers validate input and permissions on the server; `*.server.ts` modules remain server-only.

Public page styles ship together to avoid unstyled client navigation. Workspace styles load separately, and crossing between public pages and the workspace loads a new document. GSAP and Motion must not control the same property; respect reduced motion.

Workspace route changes use `features/workspace/components/route-view.tsx` and TanStack Router's native View Transitions, timed like the deployed Portal (`AnimatePresence mode="wait"`): the outgoing page leaves first, then the incoming page enters. Deeper/back pages: the old page fades and slides 28 px away over 140 ms (with a light 3 px blur, requested on top of Portal), then the new page slides in from 28 px over 260 ms on `cubic-bezier(0.22, 1, 0.36, 1)`. Siblings: the old page fades over 80 ms and the new one rises 8 px. The browser keeps only a snapshot of the old page, never a second live Outlet; the sidebar stays still. Filter changes, refreshes, public navigation and reduced motion skip it; browsers without typed View Transitions get the entrance only.

Nested list/editor transitions use `features/workspace/components/view-transition.tsx` (forward from the right, back from the left, a subtle rise between siblings, 260 ms). Pass a stable `viewKey` and hierarchy `depth`; API response changes must not change that key. Retained outgoing views become inert during their exit. A live router Outlet must never retain its outgoing component. Fixed search and save docks render in body portals; portalled submit buttons explicitly name their form.

Navigation links preload on pointer or keyboard intent, without delaying a click. Content kind and initial list data come from the same loader result. Refreshes retain successful lists on transient failures, while permission failures clear them. The calendar selects its mobile view before its first request and initializes its timeline scroll before paint; background refreshes preserve the current scroll position. Keep the existing section, card and editor animations.

## Confirmations and deletion

Workspace dialogs share one surface (`src/features/workspace/styles/dialog.css`): a borderless card on desktop, a bottom sheet with safe-area padding on phones, a short opacity/scale/blur settle that becomes a fade under reduced motion.

Friction follows one rule (`features/workspace/lib/deletion-friction.ts`):

- **None** — undoable or unsaved changes (reordering, removing an unsaved item). No dialog.
- **Confirm** — only the named record is affected: `useConfirm()` or a `DeletionWizard` whose plan removes just the record. Title states the consequence, one sentence of detail, action named by its verb (「刪除分類」, 「下架」); Cancel is quiet and comes first, so on phones the action is last, under the thumb.
- **Review and hold** — other data goes with it or changes (a cascade), or a whole repeating series. `DeletionWizard` lists what is deleted, changed and kept, then `HoldButton` asks to press and hold for about a second: the red fill grows inside the button and retracts on early release, Space/Enter can be held, supporting phones get a short vibration, and reduced motion keeps the fill but drops the easing. A plan may state `level` when its lists do not show the weight.

Deleting is never blocked: friction only decides how deliberate it is. Type-to-confirm is not used; there are no bulk deletions that would need it.

## Configuration and data boundaries

The complete configuration contract is in `.env.example`.

- `DATABASE_URL` and `POSTGRES_*`: the website's independent database.
- `WEBSITE_PUBLIC_ORIGIN`: canonical URLs and callback origin.
- `WEBSITE_OIDC_ISSUER`, client credentials and `WEBSITE_SESSION_SECRET`: Portal authentication.
- `WEBSITE_API_RESOURCE`: enables the bearer-only `/api/v1` (contract `features/api/lib/contract.ts`, committed `openapi/website-api.json`; regenerate with `bun run openapi:generate`). Tokens are introspected at Portal with the OIDC client credentials.
- `VITE_PORTAL_URL`: public Portal destination; never include secrets in `VITE_*`.
- `S3_*`: private media storage (member photos, the share image, and images in rich-text bodies under `content/<id>.webp`, served at `/media/content/<id>`). The booking worker deletes body images no item has used for 24 hours, so it needs these settings and network access to the bucket too.
- `CROSSREF_CONTACT_EMAIL`: optional Crossref polite-pool contact.

Member ownership uses verified OIDC `(issuer, subject)`, not email. Only explicit `website:*` roles authorize the workspace. Public content is present in SSR; drafts, internal content and private notifications must not leak through HTML, media, search or caches.

Structured content and imported HTML use server-side sanitization. Published slug history redirects directly to the current URL; unpublished or internal content returns 404. Changing slug history is a CMS transaction, not a manual database edit.

Published posts and custom pages are edited without going offline: saving stores a draft revision (`ContentRevision`, `content-revisions.server.ts`) and moves the item's `version` but not its row, `updatedAt` or cache. 發布更新 (`publish-update`) copies the revision onto the row in one transaction (slug history, translation siblings, image visibility, notifications, audit); 捨棄變更 (`discard`) drops it; unpublishing keeps it as the draft. Images used only in a revision stay private until it is published.

Bookings, notifications and expiry changes use transactional state transitions. GET and email link previews never accept or cancel appointments.

## Calendar, bookings and notifications

- **Events** (`features/booking/server/events.server.ts`) follow Apple Calendar's model: title, location, URL, notes, all-day, show as busy/free, a repeat rule (an RRULE subset with UNTIL or COUNT, expanded by wall time in the event's time zone; deleted occurrences are EXDATEs) and up to two alerts. Personal events may overlap; booking events may not (`MemberEvent_no_overlap`), which keeps concurrent acceptances safe.
- **Group bookings** (`booking.server.ts`): the organizer invites up to eight members (`BookingParticipant`); each answers on their own. The meeting is confirmed while anyone has accepted, a decline does not cancel it, the organizer can invite more people later, and it is canceled when the last participant leaves. The slot picker offers only times when everyone, including the organizer, is free.
- **Availability** (`lib/booking-availability.ts`, `availability-settings.server.ts`): weekly hours in the member's time zone, one-off extra slots, time off, buffer, minimum notice, horizon, durations and a pause switch. With neither weekly hours nor extra slots a member is bookable all day (minus busy time).
- **Notifications**: every state change writes an outbox row in the same transaction. The booking worker (`booking-expiry-worker.ts`, entry point unchanged) expires invitations at their deadlines and delivers email and Web Push as soon as they are queued (PostgreSQL NOTIFY on `website_worker` wakes it; each job also runs at least once a minute, and a lease in `WorkerLease` keeps a second worker from running the same job) according to each member's preferences, retries transient failures (1, 5, 30, 120 minutes), never sends anything older than a day, and turns due event alerts into reminders. Email goes to the shared Cloudflare mail Worker (`MAIL_WORKER_URL`, `MAIL_WORKER_TOKEN` = the Worker's `WEBSITE_TOKEN`; recipients must be on its verified allowlist) or, locally, to Mailpit (`MAILPIT_URL`). Push uses VAPID keys (`WEB_PUSH_PUBLIC_KEY`, `WEB_PUSH_PRIVATE_KEY`, `WEB_PUSH_SUBJECT`); generate them with `npx web-push generate-vapid-keys`. iOS delivers push only to Home Screen installs (16.4+).
- **ICS**: per-event and per-meeting downloads (`/event-ics/…`, `/booking-ics/…`) and a private subscription feed (`/calendar-feed/<token>.ics`, confirmed events only, cancellations kept as CANCELLED for 30 days). The token is stored hashed for lookup and AES-GCM-sealed with a key derived from `WEBSITE_SESSION_SECRET`; regenerating it revokes the old link.
- **Account status** (`features/auth/lib/identity-status.ts`): email and push delivery, the ICS feed, push action buttons and administrator recipients reach only profiles bound to a central account that Portal has not reported gone (`Member.identityRevokedAt`, set when the member directory stops listing the subject or a verified UserInfo carries no website role; cleared by the next verified sign-in or a rebind). An administrator's verified session re-checks bound accounts against the directory every six hours and follows confirmed address changes. Not signing in never stops notifications. Unbinding or rebinding a profile removes its push devices, ICS feed and unused action tokens; signing out removes this browser's push device.
- **PWA**: `public/app/manifest.json`, `public/workspace-sw.js` (scope `/workspace`, no page caching) and the workspace install prompt; dismissing it is remembered in `localStorage`.

Production: add `WEB_PUSH_PUBLIC_KEY`, `WEB_PUSH_PRIVATE_KEY`, `WEB_PUSH_SUBJECT`, `MAIL_WORKER_URL` and `MAIL_WORKER_TOKEN` to the `web-runtime` secret (used by both the web and booking-worker deployments). The worker already has HTTPS egress for the mail Worker and the browser push services. Without these variables, email and push are skipped and in-app notifications keep working.

## Brand downloads

The public brand page provides outlined SVG and transparent PNG artwork for light, dark and lime backgrounds, including the standalone mark, horizontal lockup and 16–256 px icons. It also provides light/dark entrance videos (H.264 MP4, 1920 × 1080, 30 fps, 5.4 seconds, silent) and SVG/PNG snapshots of all six animation stages. Videos and animation snapshots include their background.

Generated files live in `public/brand/` and ship with the application. They do not require WebGL, video rendering or an external service when downloaded. Regenerate them after changing the approved artwork or entrance timeline:

```sh
# Requires FFmpeg on PATH; BRAND_FFMPEG can select an existing executable.
mise exec -- bun run brand:export
```

The exporter uses the shared mark geometry, palette and GSAP entrance timeline, plus the existing Sharp dependency. FFmpeg is needed only by maintainers regenerating the assets; normal development, CI builds and production serve the committed exports directly. Small-icon previews are capped at 64 px; their download labels give the actual file dimensions.

## Security

- Only explicit `website:*` roles from Portal authorize the workspace; members are linked by verified OIDC
  `(issuer, subject)`, never by email. Browser-callable `*.functions.ts` handlers validate input and permissions on
  the server; hidden buttons are not authorization.
- Rich text and imported HTML are sanitized on the server against an allowlist: no scripts, event attributes or
  unsafe URLs, whoever the author is.
- Drafts, internal pages, private media, previews, search and caches follow the same permissions as published
  content.
- HTML pages carry a nonce-based Content-Security-Policy (`src/server/content-security-policy.server.ts`).
- Email links only open a confirmation page; a GET never accepts or cancels an appointment.
- Release images are signed with Sigstore and verified in the cluster before deployment.
- The [HsuLab security whitepaper](https://github.com/ncku-hsulab/hsulab-connect/blob/main/docs/SECURITY-WHITEPAPER.en.md)
  ([繁體中文](https://github.com/ncku-hsulab/hsulab-connect/blob/main/docs/SECURITY-WHITEPAPER.md)) describes the whole
  system. Report vulnerabilities privately: see [SECURITY.md](SECURITY.md).

## Release and operations

Follow the shared [CI/CD guide](https://github.com/ncku-hsulab/hsulab-portal/blob/main/docs/CI-CD.md) and [Kubernetes runbook](https://github.com/ncku-hsulab/hsulab-portal/blob/main/deploy/k8s/README.md).

```sh
# After pushing this exact commit to main and receiving successful CI:
./release.sh vMAJOR.MINOR.PATCH --dry-run
./release.sh vMAJOR.MINOR.PATCH
```

GitHub hosted Actions builds cached immutable GHCR images and signs them and the release metadata with Sigstore keyless signing. Flux pulls published release metadata; the local receiver verifies the signatures, and Kubernetes backup Jobs gate migration and deployment. Actions has no NAS or cluster SSH credentials. PostgreSQL and private S3 run on PVE; NAS stores encrypted recovery copies.

Full scope remains in [REQUIREMENTS.md](REQUIREMENTS.md), design conventions in [design.md](design.md), and outstanding work in the shared [TODO](https://github.com/ncku-hsulab/hsulab-portal/blob/main/TODO.md).

Great UI adaptations retain source and license references in their component headers. Do not remove attribution.
