FROM node:22-slim

RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package.json ./
COPY packages/shared/package.json ./packages/shared/
COPY apps/worker/package.json ./apps/worker/

RUN npm install --workspaces --include-workspace-root=false

COPY packages/shared ./packages/shared
COPY apps/worker ./apps/worker

RUN npm run build --workspace=@klarsift/shared \
  && npm run build --workspace=@klarsift/worker

ENV NODE_ENV=production
ENV WORKER_PORT=4001
EXPOSE 4001

CMD ["npm", "run", "start", "--workspace=@klarsift/worker"]
