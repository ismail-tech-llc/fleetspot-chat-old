FROM --platform=$BUILDPLATFORM node:26-alpine AS app
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
COPY patches ./patches
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund
COPY . .
ARG BASE_URL
ENV APP_ENV=production APP_TITLE="Unofficial Telegram" BASE_URL=$BASE_URL
RUN --mount=type=secret,id=TELEGRAM_API_ID,required=true \
  --mount=type=secret,id=TELEGRAM_API_HASH,required=true \
  TELEGRAM_API_ID="$(cat /run/secrets/TELEGRAM_API_ID)" \
  TELEGRAM_API_HASH="$(cat /run/secrets/TELEGRAM_API_HASH)" \
  npm run build:production -- --outDir /out --emptyOutDir && \
  find /out -name '*.map' -delete

# ==============================================================================

FROM --platform=$BUILDPLATFORM oven/bun:1.5.0-alpine@sha256:7e147893b5d516a55e86dddb9e2613c9ff255533f43d88ae870f5fc86e897645 AS server
ARG TARGETARCH
WORKDIR /app
COPY server ./server
RUN case "$TARGETARCH" in amd64) ARCH='x64' ;; *) ARCH="$TARGETARCH" ;; esac && \
  bun build server/main.ts --compile --minify --target="bun-linux-$ARCH-musl" --outfile entry

# ==============================================================================

FROM alpine:3.25.1@sha256:deacde40308b959536d03736c06b3d40e090189155a25fe244ec5c606cf9dc2e
LABEL org.opencontainers.image.source="https://github.com/ismail-tech-llc/fleetspot-chat" \
  org.opencontainers.image.licenses="GPL-3.0-or-later"
WORKDIR /app
ENV NODE_ENV=production PORT=3005
RUN apk add --no-cache libstdc++ && \
  addgroup --system --gid 1000 bun && adduser --system --uid 1000 bun
COPY --from=server --chown=bun:bun /app/entry ./entry
COPY --from=app --chown=bun:bun /out ./dist
USER bun
EXPOSE ${PORT}
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget --quiet --spider --tries=1 "http://127.0.0.1:${PORT}/health" || exit 1
CMD ["./entry"]
