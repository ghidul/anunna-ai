FROM node:24-slim
WORKDIR /app

ENV NEXT_TELEMETRY_DISABLED=1

RUN apt-get update \
 && apt-get install -y --no-install-recommends chromium ca-certificates fonts-liberation \
 && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build

ENV NODE_ENV=production \
    ANUNNA_DATA_DIR=/data \
    PORT=12000

RUN mkdir -p /data
EXPOSE 12000
CMD ["npm", "start"]
