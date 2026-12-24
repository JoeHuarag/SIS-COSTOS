FROM node:24-alpine AS compilacion
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/motor-calculo/package.json packages/motor-calculo/
RUN npm ci --workspace apps/web --workspace packages/motor-calculo --no-fund --no-audit
COPY packages packages
RUN npm run preparar
COPY apps/web apps/web
RUN npm run build --workspace apps/web

FROM nginx:stable-alpine
RUN apk add --no-cache openssl
COPY infra/nginx/default.conf /etc/nginx/conf.d/default.conf
COPY infra/nginx/sitio.conf /etc/nginx/sitio.conf
COPY --chmod=755 infra/nginx/40-red.sh /docker-entrypoint.d/40-red.sh
COPY infra/nginx/cabeceras.conf /etc/nginx/cabeceras.conf
COPY --from=compilacion /app/apps/web/dist/web/browser /usr/share/nginx/html
