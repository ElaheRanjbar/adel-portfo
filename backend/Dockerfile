FROM node:24-bookworm-slim AS build
WORKDIR /app/backend

COPY backend/package.json backend/package-lock.json ./
RUN npm ci

COPY backend ./
COPY shared /app/shared
RUN npm run build

FROM node:24-bookworm-slim
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000
WORKDIR /app/backend

COPY backend/package.json backend/package-lock.json ./
RUN npm ci --omit=dev && mkdir -p /app/data && chown node:node /app/data
COPY --from=build /app/backend/dist ./dist

ENV DATABASE_PATH=/app/data/portfolio.sqlite UPLOAD_DIR=/app/data/uploads
VOLUME ["/app/data"]
EXPOSE 3000
USER node
CMD ["npm", "start"]
