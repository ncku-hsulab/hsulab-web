#!/usr/bin/env bash
# The whole CI run: `mise run ci`. GitHub Actions only installs tools and calls this, so a green
# local run is a green CI run. Add new checks here, never to the workflow YAML.
#
# PostgreSQL and S3 (RustFS) run as throwaway containers on free loopback ports and are removed on
# exit. Set CI_PG_PORT / CI_S3_PORT to pin a port. A developer's .env.local is ignored.
set -euo pipefail
cd "$(dirname "$0")/.."

# Ports other local stacks (Keyway, Portal, the dev compose) own.
reserved_ports=" 3001 3002 5173 5174 8025 55432 55433 32772 32773 59000 59001 "
run_id="hsulab-web-ci-$$-$RANDOM"
pg_container="$run_id-pg"
s3_container="$run_id-s3"
started=$SECONDS
timings=()

cleanup() {
  docker rm -f -v "$pg_container" "$s3_container" >/dev/null 2>&1 || true
  rm -rf "${scratch:-}"
}
trap cleanup EXIT
trap 'exit 130' INT TERM

step() {
  local name=$1 began=$SECONDS
  shift
  printf '\n\033[1m==> %s\033[0m\n' "$name"
  "$@"
  timings+=("$(printf '%4ss  %s' $((SECONDS - began)) "$name")")
}

free_port() {
  local port
  for _ in $(seq 1 20); do
    port=$(node -e 'const s=require("net").createServer().listen(0,"127.0.0.1",()=>{console.log(s.address().port);s.close()})')
    [[ $reserved_ports == *" $port "* ]] || { echo "$port"; return; }
  done
  echo "No free port found" >&2
  return 1
}

check_port() {
  if [[ $reserved_ports == *" $1 "* ]]; then
    echo "Port $1 belongs to another local stack; choose another." >&2
    exit 1
  fi
}

# Hermetic environment: drop every setting .env.example documents, then set only CI values.
while IFS= read -r key; do unset "$key"; done < <(sed -nE 's/^#? ?([A-Z][A-Z0-9_]*)=.*/\1/p' .env.example)
# Bun loads .env.local on its own, in every nested `bun` too; a PATH shim turns that off.
scratch=$(mktemp -d)
: >"$scratch/empty.env"
export WEBSITE_ENV_FILE=$scratch/empty.env
mkdir "$scratch/bin"
printf '#!/bin/sh\nexec "%s" --no-env-file "$@"\n' "$(command -v bun)" >"$scratch/bin/bun"
chmod +x "$scratch/bin/bun"
export PATH="$scratch/bin:$PATH"

if [[ -z ${NODE_AUTH_TOKEN:-} ]] && command -v gh >/dev/null; then
  NODE_AUTH_TOKEN=$(gh auth token 2>/dev/null || true)
fi
export NODE_AUTH_TOKEN=${NODE_AUTH_TOKEN:-}

pg_port=${CI_PG_PORT:-$(free_port)}
s3_port=${CI_S3_PORT:-$(free_port)}
check_port "$pg_port"
check_port "$s3_port"

export DATABASE_URL="postgresql://website:ci-only-password@127.0.0.1:$pg_port/website_ci"
export WEBSITE_TEST_DB_PORT=$pg_port
export WEBSITE_PUBLIC_ORIGIN=http://localhost:5173
export WEBSITE_SESSION_SECRET=ci-only-session-secret-at-least-32-characters
export S3_ENDPOINT="http://127.0.0.1:$s3_port"
export S3_REGION=us-east-1
export S3_BUCKET=hsulab-web-ci-media
export S3_ACCESS_KEY_ID=website-ci-access-key
export S3_SECRET_ACCESS_KEY=website-ci-secret-key-at-least-32-characters
export S3_FORCE_PATH_STYLE=true

start_services() {
  # Throwaway services: data in memory and nothing flushed, so a local run never writes the SSD.
  # RustFS runs as its own user, so its in-memory volume must be writable by it.
  docker run -d --rm --name "$pg_container" -p "127.0.0.1:$pg_port:5432" --tmpfs /var/lib/postgresql/data \
    -e POSTGRES_USER=website -e POSTGRES_PASSWORD=ci-only-password -e POSTGRES_DB=website_ci \
    postgres:17 -c fsync=off -c synchronous_commit=off -c full_page_writes=off >/dev/null
  docker run -d --rm --name "$s3_container" -p "127.0.0.1:$s3_port:9000" --tmpfs /data:mode=1777 \
    -e RUSTFS_ACCESS_KEY="$S3_ACCESS_KEY_ID" -e RUSTFS_SECRET_KEY="$S3_SECRET_ACCESS_KEY" \
    -e RUSTFS_VOLUMES=/data -e RUSTFS_CONSOLE_ENABLE=false \
    rustfs/rustfs:1.0.0 >/dev/null
  echo "PostgreSQL 127.0.0.1:$pg_port, RustFS 127.0.0.1:$s3_port"
}

wait_for_services() {
  # TCP only: the image's init server listens on the socket alone, so this waits for the real one.
  for _ in $(seq 1 60); do
    docker exec "$pg_container" pg_isready -q -h 127.0.0.1 -U website -d website_ci && break
    sleep 1
  done
  docker exec "$pg_container" pg_isready -h 127.0.0.1 -U website -d website_ci
  bun -e '
    import { S3Client, HeadBucketCommand, CreateBucketCommand } from "@aws-sdk/client-s3";
    const s3 = new S3Client({ endpoint: process.env.S3_ENDPOINT, region: process.env.S3_REGION, forcePathStyle: true,
      credentials: { accessKeyId: process.env.S3_ACCESS_KEY_ID, secretAccessKey: process.env.S3_SECRET_ACCESS_KEY } });
    const Bucket = process.env.S3_BUCKET;
    for (let i = 0; ; i++) {
      try { await s3.send(new HeadBucketCommand({ Bucket })); break; } catch {}
      try { await s3.send(new CreateBucketCommand({ Bucket })); break; } catch (error) {
        if (i >= 60) throw error;
        await Bun.sleep(1000);
      }
    }
    console.log(`Private bucket ${Bucket} ready`);'
}

# No dependency's install script runs (same as the Dockerfile); the one we need is Prisma's client.
step "Install dependencies" bun install --frozen-lockfile --ignore-scripts
step "Generate the Prisma client" bun run db:generate
step "Start PostgreSQL and S3" start_services
# Unit tests get no database or S3: one that reaches a real service fails here, not by luck.
step "Check: audit, format, lint, types, OpenAPI, unit tests" \
  env -u DATABASE_URL -u S3_ENDPOINT bun run check
step "Wait for services" wait_for_services
step "Migrate and seed" bash -c 'bun run db:migrate && bun run db:seed'
step "Integration tests" bun run test:integration
step "Push subscription ownership" bun run test:security
step "Build" bun run build
step "SSR smoke test" bun run test:ssr
step "Bun production server" bun run test:server

printf '\n\033[1mCI passed in %ss\033[0m\n' $((SECONDS - started))
printf '%s\n' "${timings[@]}"
