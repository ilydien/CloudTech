# syntax=docker/dockerfile:1

# ---------------------------------------------------------------------------
# Tahap 1: build frontend React + Vite
# ---------------------------------------------------------------------------
FROM node:20-alpine AS frontend

WORKDIR /app/frontend

# Layer cache: hanya berubah bila dependency berubah.
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY frontend/ ./
RUN npm run build

# ---------------------------------------------------------------------------
# Tahap 2: runtime FastAPI yang menyajikan API + hasil build frontend
# ---------------------------------------------------------------------------
FROM python:3.12-slim AS runtime

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PORT=8000

WORKDIR /app

# Jalankan sebagai user non-root.
RUN groupadd --system app && useradd --system --gid app --create-home app

COPY backend/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

# Hanya modul backend yang diperlukan (tanpa test).
COPY backend/*.py ./
COPY --from=frontend /app/frontend/dist ./frontend/dist

RUN chown -R app:app /app
USER app

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=25s --retries=3 \
  CMD python -c "import sys, urllib.request; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/api/health', timeout=3).status == 200 else 1)"

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers", "--forwarded-allow-ips", "*"]
