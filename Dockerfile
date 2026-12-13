# Production image: build once, run the small standalone server.
#   docker build --build-arg NEXT_PUBLIC_ROOT_DOMAIN=dayankahandawaladance.com -t dayan .
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# Baked into the browser code at build time
ARG NEXT_PUBLIC_ROOT_DOMAIN=""
ARG NEXT_PUBLIC_PROTOCOL="https"
ENV NEXT_PUBLIC_ROOT_DOMAIN=$NEXT_PUBLIC_ROOT_DOMAIN NEXT_PUBLIC_PROTOCOL=$NEXT_PUBLIC_PROTOCOL NEXT_TELEMETRY_DISABLED=1
RUN npm run build

FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0 NEXT_TELEMETRY_DISABLED=1
RUN useradd --system --uid 1001 app
COPY --from=build --chown=app /app/.next/standalone ./
# Migrations run with: docker compose run --rm app npx drizzle-kit migrate (see README)
COPY --from=build --chown=app /app/drizzle ./drizzle
USER app
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]
