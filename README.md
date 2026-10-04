# HsuLab website

A bilingual, server-rendered laboratory website with a protected publishing workspace at `/workspace`. Portal supplies identities through OIDC; this repository owns member profiles, publications, content and appointments.

Production: [hsulab.net](https://hsulab.net). Repository: `ncku-hsulab/hsulab-web`.

The stack is TanStack Start, React, TypeScript, PostgreSQL 17, Prisma 7 and Tiptap. Public pages use scoped CSS, GSAP/Three.js for the home experience and Motion for component transitions. The publishing workspace uses Tailwind CSS and shadcn/Radix components.

## Development

Bun 1.3.14 and Node.js 24.20.0 are pinned in `mise.toml`. Dependencies use `bun.lock`; production SSR runs on Bun. Tests requiring Node module hooks retain Node.js.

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

The shared [local development guide](https://github.com/ncku-hsulab/hsulab-protal/blob/main/docs/LOCAL-DEVELOPMENT.md) covers Portal, Mailpit and both projects.

## Commands

| Command                                      | Purpose                                                              |
| -------------------------------------------- | -------------------------------------------------------------------- |
| `bun run dev`                                | Development server                                                   |
| `bun run build` / `bun run start`            | Production bundle and Bun SSR server                                 |
| `bun run check`                              | Dependency audit, formatting, lint, types and unit tests             |
| `bun run test:integration`                   | Isolated integration checks requiring a local database               |
| `bun run test:ssr`                           | SSR checks after a production build                                  |
| `bun run db:migrate` / `bun run db:generate` | Apply migrations and generate the client                             |
| `bun run db:seed`                            | Add the verified publication seed; does not create member identities |
| `bun run booking:expire`                     | Process one bounded batch of expired appointments                    |

Run checks appropriate to the change; installation, migrations and the full suite are not required on every startup.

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

Workspace transitions use `features/workspace/components/view-transition.tsx`, following Portal's hierarchy: forward from the right, back from the left, and a subtle rise between siblings. Entrances take 260 ms and respect reduced motion. Pass a stable `viewKey` and hierarchy `depth`; API response changes must not change that key. Use `retainExit={false}` around a live router Outlet, keyed by its committed match, so the outgoing Outlet cannot mount the incoming page a second time. List/editor transitions can retain their outgoing view, which becomes inert during its exit. Fixed search and save docks render in body portals; portalled submit buttons explicitly name their form.

Navigation links preload on pointer or keyboard intent, without delaying a click. Content kind and initial list data come from the same loader result. Refreshes retain successful lists on transient failures, while permission failures clear them. The calendar selects its mobile view before its first request and initializes its timeline scroll before paint; background refreshes preserve the current scroll position. Keep the existing section, card and editor animations.

## Configuration and data boundaries

The complete configuration contract is in `.env.example`.

- `DATABASE_URL` and `POSTGRES_*`: the website's independent database.
- `WEBSITE_PUBLIC_ORIGIN`: canonical URLs and callback origin.
- `WEBSITE_OIDC_ISSUER`, client credentials and `WEBSITE_SESSION_SECRET`: Portal authentication.
- `VITE_PORTAL_URL`: public Portal destination; never include secrets in `VITE_*`.
- `S3_*`: private member media storage.
- `CROSSREF_CONTACT_EMAIL`: optional Crossref polite-pool contact.

Member ownership uses verified OIDC `(issuer, subject)`, not email. Only explicit `website:*` roles authorize the workspace. Public content is present in SSR; drafts, internal content and private notifications must not leak through HTML, media, search or caches.

Structured content and imported HTML use server-side sanitization. Published slug history redirects directly to the current URL; unpublished or internal content returns 404. Changing slug history is a CMS transaction, not a manual database edit.

Bookings, notifications and expiry changes use transactional state transitions. GET and email link previews never accept or cancel appointments. The expiry worker runs independently in production; website notification email delivery remains a TODO.

## Brand downloads

The public brand page provides outlined SVG and transparent PNG artwork for light, dark and lime backgrounds, including the standalone mark, horizontal lockup and 16–256 px icons. It also provides light/dark entrance videos (H.264 MP4, 1920 × 1080, 30 fps, 5.4 seconds, silent) and SVG/PNG snapshots of all six animation stages. Videos and animation snapshots include their background.

Generated files live in `public/brand/` and ship with the application. They do not require WebGL, video rendering or an external service when downloaded. Regenerate them after changing the approved artwork or entrance timeline:

```sh
# Requires FFmpeg on PATH; BRAND_FFMPEG can select an existing executable.
mise exec -- bun run brand:export
```

The exporter uses the shared mark geometry, palette and GSAP entrance timeline, plus the existing Sharp dependency. FFmpeg is needed only by maintainers regenerating the assets; normal development, CI builds and production serve the committed exports directly. Small-icon previews are capped at 64 px; their download labels give the actual file dimensions.

## Release and operations

Follow the shared [CI/CD guide](https://github.com/ncku-hsulab/hsulab-protal/blob/main/docs/CI-CD.md) and [Kubernetes runbook](https://github.com/ncku-hsulab/hsulab-protal/blob/main/deploy/k8s/README.md).

```sh
# After pushing this exact commit to main and receiving successful CI:
./release.sh vMAJOR.MINOR.PATCH --dry-run
./release.sh vMAJOR.MINOR.PATCH
```

GitHub hosted Actions builds cached immutable GHCR images. A restricted SSH bridge invokes Kubernetes backup, migration and deployment. PostgreSQL and private S3 run on PVE; NAS stores encrypted recovery copies.

Full scope remains in [REQUIREMENTS.md](REQUIREMENTS.md), design conventions in [design.md](design.md), and outstanding work in the shared [TODO](https://github.com/ncku-hsulab/hsulab-protal/blob/main/TODO.md).

Great UI adaptations retain source and license references in their component headers. Do not remove attribution.
