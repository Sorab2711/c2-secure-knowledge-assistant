FROM node:22-slim AS build

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json tsconfig.build.json ./
COPY src src
RUN npm run build

FROM node:22-slim

WORKDIR /app
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=8000 \
    TRANSFORMERS_CACHE_DIR=/app/.cache/transformers \
    ASSISTANT_DOCS_PATH=/app/sample_docs \
    AUDIT_LOG_PATH=/app/data/audit.log

COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY --from=build /app/dist dist
COPY sample_docs sample_docs
COPY eval eval
COPY README.md .

# Download the embedding and reranker models into the image so the first request is fast and offline.
RUN node dist/warmup.js

EXPOSE 8000
CMD ["node", "dist/main.js"]
