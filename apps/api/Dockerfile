FROM node:22-slim
WORKDIR /app
COPY package.json package-lock.json* ./
COPY apps/api/package.json apps/api/
RUN npm install
COPY db db
COPY apps/api apps/api
WORKDIR /app/apps/api
CMD ["npx", "tsx", "src/server.ts"]
