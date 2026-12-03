FROM node:24.14.1-bookworm-slim@sha256:b506e7321f176aae77317f99d67a24b272c1f09f1d10f1761f2773447d8da26c AS build
WORKDIR /app
ENV MONGOMS_DISABLE_POSTINSTALL=1
COPY package.json package-lock.json .npmrc ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/contracts/package.json packages/contracts/package.json
COPY packages/shared/package.json packages/shared/package.json
RUN --mount=type=cache,target=/app/.cache/npm npm ci --fetch-retries=3 --fetch-timeout=90000 --maxsockets=4 --prefer-offline
COPY tsconfig.base.json .
COPY apps apps
COPY packages packages
COPY scripts scripts
RUN npm run build

FROM node:24.14.1-bookworm-slim@sha256:b506e7321f176aae77317f99d67a24b272c1f09f1d10f1761f2773447d8da26c AS runtime-dependencies
WORKDIR /app
COPY --from=build /app/package.json /app/package-lock.json ./
COPY --from=build /app/apps/api/package.json apps/api/package.json
COPY --from=build /app/apps/web/package.json apps/web/package.json
COPY --from=build /app/packages/contracts/package.json packages/contracts/package.json
COPY --from=build /app/packages/shared/package.json packages/shared/package.json
RUN --mount=type=cache,target=/app/.cache/npm npm ci --cache=/app/.cache/npm --omit=dev --no-audit --no-fund --fetch-retries=3 --fetch-timeout=90000 --maxsockets=4 --prefer-offline

FROM gcr.io/distroless/nodejs24-debian13:nonroot@sha256:8beef58914f2d015cc01f24e8b004761363b7613163049cb7b751eb475cfe5a7 AS api
WORKDIR /app
COPY --from=runtime-dependencies /app/package.json ./
COPY --from=runtime-dependencies /app/node_modules node_modules
COPY --from=build /app/apps/api/dist apps/api/dist
ENV NODE_ENV=production API_BIND_HOST=0.0.0.0
EXPOSE 4000
CMD ["apps/api/dist/server.js"]

FROM nginxinc/nginx-unprivileged:stable-alpine@sha256:f5116ed4606f3eb015dd4a8e28cb9b351476dc0ad4bc6e9f93b19cec130cdf03 AS web
USER root
RUN apk del nginx-module-geoip nginx-module-image-filter nginx-module-njs nginx-module-xslt \
    && apk add --no-cache 'nginx>=1.30.7' \
    && apk upgrade --no-cache
USER 101
COPY --from=build /app/apps/web/dist /usr/share/nginx/html
COPY infra/nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 8443
