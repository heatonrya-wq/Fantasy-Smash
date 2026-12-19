FROM node:22-slim
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --workspace=@fs/api --include-workspace-root=false --no-audit --no-fund
COPY db db
COPY apps/api/src apps/api/src
ENV NODE_ENV=production WORKER=0
WORKDIR /app/apps/api
USER node
CMD ["node", "--import", "tsx", "src/server.ts"]
