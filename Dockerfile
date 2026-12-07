# Chronicle: one image serving the API (/api) and the built client from the same origin.

# 1. Build the client.
FROM node:22-slim AS client
WORKDIR /client
COPY client/package.json client/package-lock.json ./
RUN npm ci
COPY client/ ./
RUN npm run build

# 2. Run the API, which also serves the client.
FROM python:3.13-slim
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    CHRONICLE_STATIC_DIR=/app/static
WORKDIR /app/backend
COPY backend/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY backend/app ./app
COPY backend/migrations ./migrations
COPY backend/schema.sql backend/start.sh ./
COPY --from=client /client/dist /app/static
RUN useradd --system --no-create-home chronicle
USER chronicle
EXPOSE 8000
CMD ["sh", "./start.sh"]
