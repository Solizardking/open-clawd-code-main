# syntax=docker/dockerfile:1.7
# zk-router — production image for Fly.io
#
# Multi-stage build:
#   1. deps   — npm ci with the build toolchain
#   2. build  — tsc -> dist/
#   3. prod   — slim runtime, dist/ + production node_modules
#
# The runtime listens on PORT (default 18800, Fly maps :80/:443 -> :8080).

# ── 1. deps ─────────────────────────────────────────────────────────
FROM node:20-bookworm-slim AS deps
WORKDIR /app

# Build deps for @solana/web3.js, ed25519, etc.
RUN apt-get update -y && apt-get install -y --no-install-recommends \
    python3 build-essential ca-certificates && \
    rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json* ./
RUN npm ci --legacy-peer-deps --no-audit --no-fund

# ── 2. build ────────────────────────────────────────────────────────
FROM deps AS build
WORKDIR /app
COPY . .
RUN npx tsc

# ── 3. prod ─────────────────────────────────────────────────────────
FROM node:20-bookworm-slim AS prod
WORKDIR /app

# Tini gives us a proper signal handler so SIGTERM from `fly stop`
# is forwarded to the Node process.
RUN apt-get update -y && apt-get install -y --no-install-recommends \
    tini ca-certificates gosu && \
    rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production
ENV PORT=8080
ENV HOST=0.0.0.0
# Persistent state lives on the Fly volume mounted at /data.
ENV ZKROUTER_WALLET_PATH=/data/wallet.json
ENV ZKROUTER_BIRTH_VAULT_DIR=/data/birth
ENV ZKROUTER_ZK_STORAGE_DIR=/data/zk
ENV ZKROUTER_LOG_LEVEL=info

# Production-only deps (no devDependencies, no build tools).
COPY package.json package-lock.json* ./
RUN npm ci --legacy-peer-deps --omit=dev --no-audit --no-fund
COPY --from=build /app/dist ./dist
COPY --from=build /app/skills ./skills
COPY --from=build /app/README.md ./README.md
COPY --from=build /app/zkrouter.config.example.json ./zkrouter.config.example.json
COPY --from=build /app/.env.example ./.env.example
COPY scripts/fly-entrypoint.sh /usr/local/bin/fly-entrypoint.sh

# Run as non-root. The node:20-bookworm-slim base image already has a
# node user (uid 1000), so use uid 1001 for zkrouter to avoid conflicts.
RUN useradd -m -u 1001 -s /bin/bash zkrouter && \
    mkdir -p /data && chown -R zkrouter:zkrouter /app /data && \
    chmod +x /usr/local/bin/fly-entrypoint.sh

EXPOSE 8080

# Health check for Fly. The endpoint is /health and returns 200.
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=3 \
    CMD node -e "fetch('http://127.0.0.1:8080/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

ENTRYPOINT ["/usr/bin/tini", "--", "/usr/local/bin/fly-entrypoint.sh"]
CMD ["node", "dist/server.js"]
