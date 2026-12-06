# syntax=docker/dockerfile:1
FROM oven/bun:1.4.4 AS dependencies
WORKDIR /app
COPY package.json bun.lock .npmrc ./
# @ncku-hsulab/ui is on GitHub Packages: the token is a BuildKit secret (never an ARG or ENV),
# so it is in no layer: `docker build --secret id=node_auth_token,env=NODE_AUTH_TOKEN .`
RUN --mount=type=cache,target=/root/.bun/install/cache \
    --mount=type=secret,id=node_auth_token,env=NODE_AUTH_TOKEN \
    bun install --frozen-lockfile --ignore-scripts

FROM dependencies AS build
COPY . .
ENV DATABASE_URL=postgresql://build:build@localhost:5432/build
RUN bun run db:generate
# The portal link is public configuration, never a secret.
ARG VITE_PORTAL_URL=https://portal.hsulab.net
RUN bun run build

FROM oven/bun:1.4.4 AS runtime
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000
COPY --from=build --chown=bun:bun /app/node_modules ./node_modules
COPY --from=build --chown=bun:bun /app/dist ./dist
COPY --from=build --chown=bun:bun /app/src/generated ./src/generated
COPY --from=build --chown=bun:bun /app/prisma ./prisma
COPY --from=build --chown=bun:bun /app/prisma7.config.ts /app/package.json ./
COPY --from=build --chown=bun:bun /app/deploy/server.mjs ./deploy/server.mjs
COPY --from=build --chown=bun:bun /app/deploy/bootstrap-member.ts ./deploy/bootstrap-member.ts
USER bun
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=5s --start-period=30s CMD bun -e 'const r=await fetch("http://127.0.0.1:3000/healthz");process.exit(r.ok?0:1)'
CMD ["bun", "run", "start"]
