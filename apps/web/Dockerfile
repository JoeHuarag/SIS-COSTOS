FROM node:24-alpine AS compilacion
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --workspace apps/web --no-fund --no-audit
COPY apps/web apps/web
RUN npm run build --workspace apps/web

FROM nginx:stable-alpine
COPY infra/nginx/default.conf /etc/nginx/conf.d/default.conf
COPY infra/nginx/cabeceras.conf /etc/nginx/cabeceras.conf
COPY --from=compilacion /app/apps/web/dist/web/browser /usr/share/nginx/html
