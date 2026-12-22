FROM node:24-alpine AS dependencias
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --workspace apps/api --no-fund --no-audit

FROM dependencias AS compilacion
COPY apps/api apps/api
RUN npm run build --workspace apps/api

# Instalador: migraciones y primera configuración. Termina y se detiene.
FROM compilacion AS instalador
WORKDIR /app/apps/api
USER node
CMD ["sh", "-c", "npx --no-install prisma migrate deploy && node dist/instalador/instalar.js"]

FROM node:24-alpine AS produccion
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --workspace apps/api --omit=dev --no-fund --no-audit && npm cache clean --force
COPY --from=compilacion /app/apps/api/dist apps/api/dist
WORKDIR /app/apps/api
USER node
CMD ["node", "dist/main.js"]
