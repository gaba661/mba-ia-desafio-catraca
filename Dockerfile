# syntax=docker/dockerfile:1
# Estágios: deps (npm ci) → dev (código; alvo dos gates) → build (tsc) → runtime (produto).

FROM node:24-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM deps AS dev
COPY . .
CMD ["npm", "run", "gates:inner"]

FROM dev AS build
RUN npm run build

FROM node:24-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY src/db/migrations ./src/db/migrations
USER node
EXPOSE 3000
CMD ["node", "dist/main.js"]
