FROM python:3.13-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    HOST=0.0.0.0 \
    PORT=8006

WORKDIR /app

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY app ./app
COPY knowledge ./knowledge
COPY tests/evaluation/build_production_catalog.py ./tests/evaluation/build_production_catalog.py
COPY docker-entrypoint.py ./docker-entrypoint.py

# Build and verify immutable production BM25 snapshot + grounding catalog at image build time.
RUN python -X utf8 docker-entrypoint.py --build-release \
    && adduser --disabled-password --gecos "" appuser \
    && chown -R appuser:appuser /app

USER appuser

EXPOSE 8006

CMD ["python", "-X", "utf8", "docker-entrypoint.py"]
