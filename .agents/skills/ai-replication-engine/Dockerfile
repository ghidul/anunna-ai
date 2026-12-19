FROM python:3.13-slim

ENV PYTHONUNBUFFERED=1 \
    CHROMIUM_PATH=/usr/bin/chromium \
    AIRE_OUTPUT_DIR=/app/output

RUN apt-get update && apt-get install -y --no-install-recommends \
      chromium fonts-liberation ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY crawler ./crawler
COPY backend ./backend
COPY agents ./agents
RUN mkdir -p output/analysis output/screenshots output/generated_projects output/documents

EXPOSE 8000
CMD ["uvicorn", "backend.main:app", "--host", "0.0.0.0", "--port", "8000"]
