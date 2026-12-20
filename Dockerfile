# syntax=docker/dockerfile:1
# Pin the exact Node 22 patch: 22.23.4 is the first release with the October
# 2026 security fixes (Brotli RCE, TLS hostname bypasses); never go back to
# the floating 22 tag. Bump both stages together.
FROM node:22.24.0-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
# better-sqlite3 ships prebuilt binaries and loads them when no build exists;
# skipping install scripts avoids needing python/make/g++ in the slim image.
RUN npm ci --ignore-scripts

FROM deps AS build
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
COPY views ./views
COPY public ./public
COPY web ./web
RUN npm run build

FROM node:22.24.0-bookworm-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY --from=build /app/public ./public
COPY --from=build /app/views ./views
RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 3000
VOLUME ["/data"]
CMD ["node", "dist/server.js"]
