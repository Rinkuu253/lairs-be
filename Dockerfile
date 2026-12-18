FROM oven/bun:1.4.4-alpine AS deps
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production

FROM oven/bun:1.4.4-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=3000 UPLOAD_DIR=/app/uploads
COPY --from=deps /app/node_modules ./node_modules
COPY package.json tsconfig.json ./
COPY src ./src
COPY drizzle ./drizzle
RUN mkdir -p /app/uploads && chown -R bun:bun /app/uploads
USER bun
EXPOSE 3000
# start-period 60s: migrasi jalan dulu sebelum server listen. Port ikut $PORT bila diubah di Coolify.
HEALTHCHECK --interval=15s --timeout=5s --start-period=60s --retries=5 CMD wget -qO- http://127.0.0.1:${PORT:-3000}/health || exit 1
# Migrasi dijalankan setiap start (idempoten), lalu server
CMD ["sh", "-c", "bun src/infrastructure/db/migrate.ts && exec bun src/main.ts"]
