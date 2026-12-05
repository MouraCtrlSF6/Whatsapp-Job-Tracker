# syntax=docker/dockerfile:1
ARG NODE_VERSION=22.23.5
FROM node:${NODE_VERSION}-bookworm-slim AS build
WORKDIR /build
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json tsconfig.build.json .node-version ./
COPY src ./src
RUN test "$(node --version)" = "v$(cat .node-version | tr -d '\r\n')" \
    && npm run build \
    && npm prune --omit=dev

FROM node:${NODE_VERSION}-bookworm-slim AS runtime
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates util-linux \
    && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production \
    DATABASE_PATH=/var/lib/tracker/bot.sqlite \
    WHATSAPP_AUTH_DIR=/var/lib/tracker/whatsapp
WORKDIR /app
COPY --from=build /build/package.json /build/package-lock.json ./
COPY --from=build /build/node_modules ./node_modules
COPY --from=build /build/dist ./dist
COPY --chmod=0755 deploy/container-entrypoint.sh /usr/local/bin/tracker-entrypoint
USER node
ENTRYPOINT ["/usr/local/bin/tracker-entrypoint"]
CMD ["node", "dist/api/main.js"]
