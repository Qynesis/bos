# syntax=docker/dockerfile:1.7
# Qynesis BOS image. Two targets (see compose.yaml):
#   runner — the Next.js standalone server (default)
#   tools  — full source + dev dependencies, for `prisma migrate deploy`, the seed and storage setup
# Build from the repository root:  docker build -t qynesis-bos:local .

ARG NODE_VERSION=26
FROM node:${NODE_VERSION}-bookworm-slim AS base
ENV NEXT_TELEMETRY_DISABLED=1 \
    PNPM_HOME=/pnpm \
    PATH=/pnpm:$PATH
# Node 25+ no longer ships corepack; install the pnpm version package.json pins.
RUN npm install -g pnpm@12.14.0 --allow-scripts=pnpm && npm cache clean --force \
 && apt-get update && apt-get install -y --no-install-recommends openssl \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app

FROM base AS deps
# prisma generate (postinstall) only needs a well-formed URL, not a reachable database.
ENV DATABASE_URL=postgresql://build:build@localhost:5432/build
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml prisma.config.ts ./
COPY prisma ./prisma
# The lockfile is the trusted, already-reviewed resolution, so the release-age hold-back
# (meant for picking new versions) is not applied to this frozen install.
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --store-dir /pnpm/store --config.minimum-release-age=0

FROM deps AS tools
COPY . .
CMD ["sh", "deploy/docker/migrate.sh"]

FROM deps AS build
COPY . .
# Placeholder so modules that read the auth secret at import don't complain while pages are
# collected; the real secret comes from .env at runtime (this stage is not shipped).
ENV NEXT_OUTPUT=standalone NODE_ENV=production BETTER_AUTH_SECRET=build-time-placeholder-not-used-at-runtime
RUN ./node_modules/.bin/next build

FROM node:${NODE_VERSION}-bookworm-slim AS runner
ARG VERSION=dev
LABEL org.opencontainers.image.title="qynesis-bos" \
      org.opencontainers.image.source="https://github.com/Qynesis/bos" \
      org.opencontainers.image.version="${VERSION}"
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    BOS_VERSION=${VERSION} \
    PORT=3200 \
    HOSTNAME=0.0.0.0 \
    TZ=Asia/Dhaka
WORKDIR /app
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
USER node
EXPOSE 3200
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3200/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]
