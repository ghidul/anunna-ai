# Deploy Anunna AI on a VPS

Single-user setup: one machine, one instance, your data. No accounts, no billing.

## What you need

- A VPS with 2 GB RAM and 2 vCPU (Chromium needs headroom)
- Node 24 or Docker
- A domain pointed at the server (for HTTPS)

## Option 1 — Docker

```bash
git clone <your-repo> anunna && cd anunna
cp .env.example .env        # paste GEMINI_API_KEY or leave empty
docker compose up -d --build
```

Open `http://SERVER_IP:12000`.

Free local model instead of a key:

```bash
docker compose --profile local-model up -d
docker compose exec ollama ollama pull qwen2.5:3b
```

Then in Settings pick **Ollama (local)** with base URL `http://ollama:11434/v1`.

## Option 2 — Native with systemd

```bash
apt install -y nodejs npm chromium
git clone <your-repo> /opt/anunna && cd /opt/anunna
npm ci && npm run build
```

`/etc/systemd/system/anunna.service`:

```ini
[Unit]
Description=Anunna AI
After=network.target

[Service]
WorkingDirectory=/opt/anunna
Environment=NODE_ENV=production
Environment=PORT=12000
Environment=ANUNNA_DATA_DIR=/var/lib/anunna
ExecStart=/usr/bin/npm start
Restart=always
User=www-data

[Install]
WantedBy=multi-user.target
```

```bash
mkdir -p /var/lib/anunna && chown www-data /var/lib/anunna
systemctl enable --now anunna
```

## HTTPS with Caddy

```
anunna.example.com {
    reverse_proxy 127.0.0.1:12000
}
```

Caddy issues the certificate automatically.

## Render

`render.yaml` is a blueprint: Docker runtime, health check on `/api/status`,
`ANUNNA_LOW_MEM=1` so Chromium stays inside a small instance, and empty slots
for the model keys.

1. Push this repository to GitHub (private is fine).
2. Render dashboard → **New → Blueprint** → pick the repository → **Apply**.
3. Paste a `GEMINI_API_KEY` when Render asks (free at aistudio.google.com).
4. The service comes up at `https://<name>.onrender.com`.

What the free plan means:

- 512 MB RAM and 0.1 CPU. The crawler runs, but heavy pages may time out.
- The instance sleeps after 15 minutes idle; the next request waits ~30 s.
- No persistent disk on free, so conversations and runs are lost on every
  deploy or restart. A 1 GB disk needs the Starter plan.
- No Ollama here: chat needs a hosted model key. Reverse engineering works
  without any key.

## Keep it private

There is no login. Anyone who reaches the port can use the workspace and spend
your model quota. Either put it behind Caddy basic auth:

```
anunna.example.com {
    basic_auth {
        you <bcrypt-hash>
    }
    reverse_proxy 127.0.0.1:12000
}
```

or keep it on a VPN / SSH tunnel and never open the port.

## Data and backups

Everything lives in `ANUNNA_DATA_DIR`:

- `db.json` — conversations, memory, settings, file records
- `runs/` — each reverse engineering run: `spec.json`, `replica.html`, screenshots, test report
- `uploads/` — your documents

Back it up with `tar czf anunna-$(date +%F).tar.gz -C /var/lib anunna`.

## Updating

```bash
cd /opt/anunna && git pull && npm ci && npm run build && systemctl restart anunna
```

With Docker: `git pull && docker compose up -d --build`.
