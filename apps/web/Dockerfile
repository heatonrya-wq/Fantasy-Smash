# Build from the repository root: docker build -f apps/web/Dockerfile .
FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --workspace=@fs/web --include-workspace-root=false --no-audit --no-fund
# The site shares the league seeding rules with the API.
COPY apps/api/src/domain apps/api/src/domain
COPY apps/web apps/web
# The tests use API files that are not copied here, and the build would check their types too.
RUN rm -rf apps/web/test
# Public by design, and fixed when the site is built. Empty leaves sign-in off.
ARG NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=
ENV STANDALONE=1 NEXT_TELEMETRY_DISABLED=1
RUN npm -w apps/web run build

FROM node:22-slim
WORKDIR /app
COPY --from=build /app/apps/web/.next/standalone ./
COPY --from=build /app/apps/web/.next/static apps/web/.next/static
COPY --from=build /app/apps/web/public apps/web/public
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3400
USER node
CMD ["node", "apps/web/server.js"]
