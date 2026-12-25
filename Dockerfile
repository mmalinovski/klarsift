FROM node:22-slim

RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package.json package-lock.json* ./
COPY packages/shared/package.json ./packages/shared/
COPY packages/cli/package.json ./packages/cli/
COPY apps/worker/package.json ./apps/worker/
COPY apps/web/package.json ./apps/web/

RUN npm install --include=dev --no-audit --no-fund && npm rebuild typescript

COPY packages/shared ./packages/shared
COPY packages/cli ./packages/cli
COPY apps/worker ./apps/worker
COPY apps/web ./apps/web
COPY scripts ./scripts

RUN npm run build

ENV NODE_ENV=production
ENV PORT=3000
ENV WORKER_PORT=4001

EXPOSE 3000

CMD ["node", "scripts/start-railway.mjs"]
