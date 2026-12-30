# build
FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
# before COPY . . so it's only downloaded once
COPY scripts ./scripts
RUN npm run model
COPY . .
RUN npm run build

# just caddy and the built files
FROM caddy:2-alpine
COPY --from=build /app/dist /srv
COPY Caddyfile /etc/caddy/Caddyfile
