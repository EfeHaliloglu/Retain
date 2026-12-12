# api ve worker aynı imajı kullanır (README §3.1); komut docker-compose.yml'de seçilir.
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg \
 && rm -rf /var/lib/apt/lists/*
COPY --from=ghcr.io/astral-sh/uv:latest /uv /usr/local/bin/uv

WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project
COPY alembic.ini ./
COPY alembic ./alembic
COPY pricing.toml ./
COPY app ./app

RUN useradd --create-home --uid 10001 retain && mkdir -p /data/storage && chown -R retain /data
USER retain
ENV PATH="/app/.venv/bin:$PATH" STORAGE_DIR=/data/storage AUDIO_BACKEND=ffmpeg
EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers"]
