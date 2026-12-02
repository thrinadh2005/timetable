# Oracle Cloud Always Free Tier + Custom Domain Deployment Guide

This guide covers deploying **GMRITDU Timetable & Academic Operations** (`server.js`) onto **Oracle Cloud Infrastructure (OCI) Always Free Tier** with a custom domain, automatic HTTPS (Let's Encrypt), Nginx reverse proxy with Server-Sent Events (SSE) support, and persistent database storage.

---

## 1. Oracle Cloud Always Free Compute & Database Options

Oracle Cloud Always Free accounts provide perpetual free capacity (subject to Oracle Cloud region availability):

- **Option A — Ampere ARM A1 Flex VM (Recommended)**:
  - Up to **4 OCPUs** + **24 GB RAM** + **200 GB** total block boot volume across Always Free shapes.
  - Suggested OS: **Ubuntu 24.04 LTS** or **Ubuntu 22.04 LTS (aarch64)**.
  - Easily runs Node.js 20, Nginx, Certbot, and either remote PostgreSQL (**Supabase**) or embedded local PostgreSQL (**PGlite** at `/app/data`).
- **Option B — AMD E2.1.Micro VMs (2 free instances)**:
  - 1/8 OCPU + **1 GB RAM** per VM (`x86_64`).
  - Best paired with **Supabase PostgreSQL** (`DATABASE_URL` configured) and a 1–2 GB swapfile if building `bundle.js` locally on the VM.

> **Important Oracle Free Tier Note**: Inactive Always Free compute instances (very low CPU/network/memory over 7 consecutive days) may be reclaimed by Oracle. Use UptimeRobot / external `/api/v1/health` monitoring or active institutional traffic to keep the instance active, and always back up your database or use managed **Supabase PostgreSQL**.

---

## 2. Network & Firewall Configuration (OCI + OS Level)

Two firewalls must allow HTTP (`80`) and HTTPS (`443`) traffic:

1. **OCI VCN Security List (Cloud Console)**:
   - Navigate to **Networking -> Virtual Cloud Networks -> Your VCN -> Subnets -> Default Security List -> Add Ingress Rules**:
   - Rule 1 (HTTP): Source CIDR `0.0.0.0/0`, IP Protocol `TCP`, Destination Port `80`
   - Rule 2 (HTTPS): Source CIDR `0.0.0.0/0`, IP Protocol `TCP`, Destination Port `443`
   - Keep `22` (SSH) restricted to your admin IP if possible.
   - *(Optional)* Assign a **Reserved Public IP** in **Networking -> Reserved Public IPs** so your VM IPv4 address never changes across reboots.

2. **Ubuntu Instance Firewall (`iptables` / `ufw`)**:
   Oracle Ubuntu images block ports `80`/`443` by default in `iptables` even when `ufw` is disabled. Open them safely:
   ```bash
   sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT
   sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT
   sudo netfilter-persistent save
   ```

---

## 3. Custom Domain & DNS Setup

Point your domain (e.g., `timetable.yourdomain.com` or apex `yourdomain.com`) from any registrar (Cloudflare, Namecheap, Porkbun, GoDaddy, or free subdomains like DuckDNS/dpdns) to your OCI Public IPv4 address:

| Type | Name / Host | Value / Target | TTL | Notes |
| :--- | :--- | :--- | :--- | :--- |
| `A` | `@` or `timetable` | `<YOUR_OCI_RESERVED_PUBLIC_IP>` | Auto / 300s | Direct IPv4 routing |
| `CNAME` | `www` | `yourdomain.com` | Auto / 300s | Redirects `www` to apex |

- **If using Cloudflare DNS**:
  - Initially keep Proxy **DNS Only (Grey Cloud)** while running Certbot to issue a TLS certificate cleanly.
  - Once HTTPS works on the origin, you may enable **Proxied (Orange Cloud)** with SSL/TLS mode set to **Full (strict)** — never **Flexible**.

---

## 4. Server Provisioning (Ubuntu + Node.js 20 / Docker + PM2)

### Method 1: Native Node.js 20 + PM2 + Nginx (Lowest Memory Overhead)

1. **Install Node.js 20, Git, Nginx, and Certbot**:
   ```bash
   sudo apt update && sudo apt upgrade -y
   curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
   sudo apt install -y nodejs nginx certbot python3-certbot-nginx git
   sudo npm install -g pm2
   ```

2. **Clone & Configure Application**:
   ```bash
   sudo mkdir -p /var/www/gmritdu-timetable
   sudo chown -R $USER:$USER /var/www/gmritdu-timetable
   git clone https://github.com/thrinadh2005/timetable.git /var/www/gmritdu-timetable
   cd /var/www/gmritdu-timetable
   npm ci --omit=dev --omit=optional
   ```

3. **Create `.env` (Production Secrets)**:
   Generate a strong cryptographic `JWT_SECRET` (`openssl rand -hex 32`) and configure:
   ```env
   NODE_ENV=production
   PORT=3000
   TRUST_PROXY=1
   JWT_SECRET=<OUTPUT_OF_openssl_rand_-hex_32>
   JWT_EXPIRES_IN=12h
   CORS_ORIGINS=https://timetable.yourdomain.com
   DATABASE_URL=<YOUR_SUPABASE_POSTGRES_POOLER_URL_OR_EMPTY_FOR_PGLITE>
   DATABASE_SSL=true
   PG_POOL_MAX=10
   ```
   > Never leave default/short secrets in production (`server.js` checks `JWT_SECRET` length >= 32 characters and suppresses `demoOtp` in `NODE_ENV=production`).

4. **Start & Persist with PM2**:
   ```bash
   pm2 start server.js --name gmritdu-timetable
   pm2 save
   pm2 startup
   ```
   Verify locally: `curl -s http://127.0.0.1:3000/api/v1/health` -> should return `"status":"UP"`.

### Method 2: Docker Compose (Isolated Non-Root Container)

Using the included [Dockerfile](./Dockerfile) and [docker-compose.yml](./docker-compose.yml):
```bash
docker compose up -d --build
```
Ensure `./data` is volume-mounted (`/app/data`) if using embedded PGlite instead of external Supabase PostgreSQL.

---

## 5. Nginx Reverse Proxy + Let's Encrypt HTTPS + SSE Configuration

Because **Live Telemetry & Real-Time Cross-Tab Sync** uses Server-Sent Events (`/api/v1/notifications/stream`), Nginx **MUST** disable proxy buffering and use HTTP/1.1 keepalive on that endpoint. Also ensure upload limit `client_max_body_size` matches the 15 MB timetable ingestion limit (`timetableIngestionRoutes.js`).

Create `/etc/nginx/sites-available/gmritdu-timetable`:
```nginx
server {
    listen 80;
    server_name timetable.yourdomain.com;

    client_max_body_size 16M;

    # Dedicated Server-Sent Events (SSE) location — disable buffering!
    location /api/v1/notifications/stream {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Connection '';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_buffering off;
        proxy_cache off;
        chunked_transfer_encoding off;
        proxy_read_timeout 24h;
    }

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
    }
}
```

Enable the site & provision free automatic SSL:
```bash
sudo ln -s /etc/nginx/sites-available/gmritdu-timetable /etc/nginx/sites-enabled/
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d timetable.yourdomain.com
```
Certbot configures HTTPS + HSTS redirects (`X-Forwarded-Proto: https`, enabling `Strict-Transport-Security` in `src/middleware/security.js`) and installs auto-renewal via systemd timer (`sudo certbot renew --dry-run`).

---

## 6. Post-Deployment Verification Checklist

1. `GET https://timetable.yourdomain.com/api/v1/health` returns `200` with `"status": "UP"`.
2. Response headers include `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, and `X-Frame-Options: SAMEORIGIN`.
3. Sign in on Desktop & Mobile and verify Live Telemetry badge switches to `STREAMING` (SSE connection on `/api/v1/notifications/stream` stays open cleanly).
4. Rotate default initial admin/faculty passwords cleanly from **Profile & Settings** or configure `INITIAL_ADMIN_PASSWORD` before first boot.
