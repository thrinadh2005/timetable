# GMRIT Deemed to be University — Timetable & Academic Operations Platform

An enterprise-grade, multi-instance, real-time academic scheduling, laboratory management, classroom allocation, faculty substitution, and facility reservation platform engineered for **GMR Institute of Technology Deemed to be University (GMRITDU)**.

- **Backend**: Node.js >= 20, Express 5, PostgreSQL / Supabase (`pg` Pool) + Embedded PGlite (`pglite://memory` for ephemeral local mode), Redis (`ioredis` Pub/Sub + L2 cache + distributed rate limits)
- **Frontend**: React 19, TypeScript, TailwindCSS, Lucide Icons, SWR Resource Hook with Client Request Coalescing, Bundled via ESBuild (`public/js/bundle.js`)
- **Document Extraction**: Hybrid AI Vision / JSON Extraction (**Google Gemini PDF Vision / Groq `openai/gpt-oss-120b` / xAI Grok / OpenAI**) + Merge-Aware Excel & Column-Aware PDF Matrix Parser

---

## 1. Key Capabilities

### Real-Time Scheduling & Timetable Management
- **4-View Timetable Editor & Studio** (Class/Section Grid, Faculty Schedule, Assigned Classrooms & Halls, Particular Lab Timetable — plus `All Sections` aggregation per semester).
- **Zero-Collision Schedule Guard (`conflictService.js`)**: Automatically detects faculty, room, laboratory, and section double-bookings before saving slots.
- **Section-to-Room Assignment (`sections.default_room_id`)**: Assign default classrooms directly to sections (`PATCH /api/v1/departments/sections/:sectionId/room`) from the Timetable Editor or API; newly created class slots automatically pre-fill the section's assigned home room.
- **Regular Timetable Hour Protection**: Confirmed class and lab slots in published timetables automatically block overlapping extra lab bookings, while approved/confirmed bookings immediately reflect inside weekly lab & classroom schedules.

### Hybrid AI & Matrix Document Ingestion (`PDF` / `XLSX` / `XLS` / `CSV`)
- **AI Multimodal PDF Vision & LLM Extraction (`aiTimetableExtractor.js`)**: Configure `GEMINI_API_KEY` (supports native `application/pdf` scanning + irregular grids) or `OPENAI_API_KEY` to extract structured slots using live department `subjects`, `staff`, and `laboratories` catalogs as grounding context.
- **Merge-Aware Excel & Layout-Aware PDF Parser (`timetableIngestionService.js`)**:
  - Expands Excel `!merges` across multi-period continuous laboratory blocks (`P5:P6`, etc.).
  - Skips `TEA BREAK` / `LUNCH` columns cleanly while mapping `P1..P7`, Roman numerals (`I..VII`), and bell timings.
  - Parses stacked multi-section sheets (`Section A`, `Section B`, etc.) and bottom `Course Code | Subject Name | Faculty | Room` legend tables.
  - Supports `?async=true` HTTP `202` queued extraction (`ingestionQueueService.js`), SSE `ingestion_progress` streaming, SHA-256 checksums, and optional external object storage archival (Supabase Storage or S3).

### Department Facilities, Laboratories & Substitutions
- **Coordinator & HOD Infrastructure Control**: Coordinators, Department Admins (HODs), Deans, and Super Admins can add, edit, and remove **Laboratories** and **Classrooms / Lecture Halls / Seminar Halls** strictly within their authorized department/school scope (`POST/PUT/DELETE /api/v1/laboratories` and `/api/v1/availability/facilities`).
- **Faculty Substitution Workflow**: Live detection of free teaching faculty for any period, request/approval pipeline, and automatic overlay on live timetables.
- **Lab Technician Operations**: Particular lab timetable views, maintenance incident reporting/resolution, and extra workshop bookings.

### Clean Production Baseline (Zero Fake Data)
- Bootstraps **4 Schools**, **10 Departments** (including `BSH`), **139 Verified Campus Rooms/Labs** (reconciled from geo-tagged campus surveys), **1,681 Curriculum Subjects (AR26 & AR23)**, **21 Official Holidays**, governance logins, and **10 Unified Department Student Portal Accounts**.
- Starts with **0 pre-loaded fake faculty** and **0 sample timetables** — faculty rosters and schedules are populated cleanly via upload or admin/coordinator creation.

---

## 2. Project Architecture & Folder Organization

```
.
├── .github/workflows/ci-cd.yml        # Automated CI/CD (typecheck, build, SQL migrations, syntax & clean-data check)
├── Dockerfile                         # Lightweight multi-stage production container (non-root node:20 runtime)
├── docker-compose.yml                 # Production multi-container stack (App + PostgreSQL 16 + Redis 7)
├── render.yaml                        # Render Blueprint (Full-Stack App + Backend + Managed PostgreSQL)
├── vercel.json                        # Vercel Edge Frontend Deployment (SPA rewrites + bundle build)
├── server.js                          # Express 5 API gateway, static cache, compression, graceful shutdown
├── deploy/
│   ├── nginx.conf                     # Reverse proxy config with SSE streaming (`proxy_buffering off;`)
│   ├── backup-db.sh                   # Automated `pg_dump` + SHA-256 external backup script
│   └── gmritdu-timetable.apk          # Compiled Android APK (generated locally via `npm run build:apk`)
├── android/                           # Capacitor Android wrapper (`in.edu.gmrit.timetable`)
├── scripts/
│   ├── migrate.js                     # Versioned SQL migration CLI (`npm run db:migrate`)
│   └── verify.js                      # Clean syntax, migration & zero-fake-data verifier (`npm run verify`)
├── supabase/migrations/               # Versioned PostgreSQL migrations (`000000_initial_schema`, `000001_production_scale`, `000002_section_room`)
├── institutional-data/                # Official baseline CSV datasets (Leadership, Subjects, 139 Rooms/Labs, Calendar, Holidays)
├── public/                            # Built web bundle (`js/bundle.js`), refined CSS (`style.css`), icons & SPA HTML
├── frontend/                          # React 19 + TypeScript UI workspace (built into `public/js/bundle.js` via `build.cjs`)
└── src/
    ├── config/database.js             # Tuned pg Pool / ephemeral PGlite engine & query timing metrics
    ├── middleware/                    # JWT auth + Redis token blacklist, rate limiter, batch API telemetry
    ├── routes/                        # Clean domain Express routers (`auth`, `departments`, `timetables`, `laboratories`, etc.)
    ├── seed/                          # Institutional baseline sync (`seedData.js`, `seedInstitutionalData.js`)
    └── services/                      # Modular business & infrastructure services (`aiTimetableExtractor`, `availabilityService`, `roleDashboardService`, `cacheService`, `notificationStream`, etc.)
```

---

## 3. Roles, Access Scopes & Common Student Logins

### Institutional Governance & Staff Accounts
Initial administrative passwords are controlled via `INITIAL_ADMIN_PASSWORD` / `INITIAL_FACULTY_PASSWORD` environment variables (defaults only in local dev; always override in production `.env`).

| Role | Access Scope | Example Login ID |
| :--- | :--- | :--- |
| **`SUPER_ADMIN`** | Full campus governance, schools, users, audit telemetry & all modules | `ADMIN001` |
| **`DEAN`** | School-wide governance across assigned school departments | `DEAN001` (`SOAC`), `DEAN002` (`SOAE`), `DEAN003` (`SOPS`), `DEAN004` (`SOCO`) |
| **`DEPT_ADMIN`** (HOD) | Department approvals, faculty/user management, timetables, labs & classrooms | `HOD-CSE`, `HOD-ECE`, `HOD-AIML`, `HOD-AIDS`, `HOD-IT`, `HOD-CYBER`, `HOD-MECH`, `HOD-CIVIL`, `HOD-EEE`, `HOD-BSH` |
| **`COORDINATOR`** | Department timetable editing, section home-room assignment, upload/AI ingestion, labs & classrooms | `COORD-CSE` (`COORD002`), `COORD-<DEPT>` |
| **`TEACHING_STAFF`** | Personal teaching schedule, workload, substitutions & lab requests | Employee ID (added by HOD/Admin) |
| **`NON_TEACHING_STAFF`** | Assigned laboratory schedules, extra bookings & fault incidents | Staff ID (added by HOD/Admin) |

### Common Department Student Portal Logins
Unified read-only + profile-customizable department student portals (`INITIAL_STUDENT_PASSWORD`, default `Student@GMRIT2026` in dev):
- **PNR / Login ID**: `STUDENT-CSE`, `STUDENT-AIML`, `STUDENT-AIDS`, `STUDENT-IT`, `STUDENT-CYBER`, `STUDENT-MECH`, `STUDENT-CIVIL`, `STUDENT-ECE`, `STUDENT-EEE`, `STUDENT-BSH`
- **Institutional Email**: `student.cse@gmrit.edu.in` (and matching `student.<dept>@gmrit.edu.in`)
- Students can personalize their active Year, Semester, Section (`A–D`), Name, and Roll Number inside **Profile & Settings**.

---

## 4. Production Performance, Security & Observability

- **2-Tier L1/L2 Caching + Singleflight Coalescing**: Hot reads (`/departments`, `/timetables/hierarchy`, `/timetables/section`, `/staff`, `/laboratories`, `/events`, `/timetables/subjects`, `/availability/role-dashboard`) serve repeat hits in low single-digit milliseconds and auto-invalidate across all app instances via Redis Pub/Sub (`gmritdu:cache:invalidate`) on any mutation.
- **Client SWR + Request Deduplication**: `useLiveResource` paints cached tab data instantly without blank loading spinners and coalesces concurrent identical GET requests.
- **JWT Refresh Rotation (`POST /api/v1/auth/refresh`)**: Short-lived access tokens (`15m` default) paired with `HttpOnly`, `SameSite=Lax` rotating refresh cookies (`user_refresh_tokens`) featuring full token-family revocation on replay (`REFRESH_TOKEN_REUSE_DETECTED`) plus distributed Redis logout blacklisting.
- **Buffered Telemetry**: API telemetry writes are batched (`25` rows / `750ms`) instead of blocking every GET request, while setting `X-Trace-Id`, `X-Response-Time`, and compressed gzip (`threshold: 512`) HTTP responses.

---

## 5. Setup, Environment & Deployment

### Prerequisites
- Node.js **>= 20** (tested on Node v20–v24)
- Managed PostgreSQL / Supabase (`DATABASE_URL`) & Redis (`REDIS_URL`) for multi-instance production

### Quick Local Run
```bash
npm install
npm run build:frontend
npm run db:migrate
npm run verify
npm start
```

### Production Configuration (`.env`)
Copy `.env.example` to `.env` and populate secrets cleanly (never commit `.env`):
- **Required**: `DATABASE_URL`, `JWT_SECRET` (>= 64 random chars), `INITIAL_ADMIN_PASSWORD`, `INITIAL_FACULTY_PASSWORD`, `INITIAL_STUDENT_PASSWORD`
- **Scaling & Cache**: `REDIS_URL`, `PG_POOL_MAX=25`, `ENABLE_STATIC_CACHE=true`
- **AI Timetable Extractor**: `GROQ_API_KEY` (`openai/gpt-oss-120b`), `GEMINI_API_KEY` (native PDF Vision), `GROK_API_KEY` (`xAI`), or `OPENAI_API_KEY`
- **Optional Storage & Alerts**: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_STORAGE_BUCKET`, `S3_*`, `SENTRY_DSN`

### Docker Compose (Production Stack)
```bash
docker compose up -d --build
```
Starts PostgreSQL 16 (`db`), Redis 7 (`redis`), and the Node.js application (`timetable-app`) with health checks against `/api/v1/health`.

### Render (Full App + Backend + Managed PostgreSQL)
1. Push this repo to GitHub and in Render click **New → Blueprint** selecting your repository (auto-reads root `render.yaml`).
2. Render automatically provisions **Managed PostgreSQL (`gmritdu-postgres`)** + builds the **Docker Web Service (`gmritdu-timetable`)** serving both the web app and `/api/v1/*` backend at `https://<your-service>.onrender.com`.
3. Add optional secrets in Render Dashboard → **Environment**: `GROQ_API_KEY`, `REDIS_URL`, and `CORS_ORIGINS` (`https://<your-app>.vercel.app` if pairing with Vercel).

### Vercel (Edge Frontend Connected to Render Backend)
1. In Vercel click **Add New → Project**, import this GitHub repo (`vercel.json` sets build `npm run build:frontend` and output directory `public`).
2. Add Environment Variable **`API_BASE_URL`** = `https://<your-service>.onrender.com` (no trailing slash).
3. Deploy — Vercel serves the React SPA globally while REST API calls, uploads, refresh cookies, and live SSE broadcasts connect directly to your Render backend.

### Android APK (Mobile Wrapper via Capacitor)
Builds `public/` into a native installable Android APK (`deploy/gmritdu-timetable.apk`, package `in.edu.gmrit.timetable`) that remembers sessions across app switches and includes an in-app **Server Connection** switcher on the Login screen so you can connect directly to your live Render URL or local LAN IP:
```bash
npm run build:apk
```
*(Requires Android Studio JBR / JDK 21 and Android SDK.)*

### Useful Scripts
| Command | Purpose |
| :--- | :--- |
| `npm run typecheck` | Run TypeScript strict type checking on frontend sources |
| `npm run build:frontend` | Compile & minify React + TypeScript UI to `public/js/bundle.js` |
| `npm run build:apk` | Build frontend bundle, sync Capacitor Android assets, and output `deploy/gmritdu-timetable.apk` |
| `npm run db:migrate` | Apply versioned SQL migrations from `supabase/migrations/` |
| `npm run db:archive` | Archive aged `audit_logs` & prune expired telemetry/tokens |
| `npm run verify` | Check JS syntax across all backend modules, run migrations, and verify clean zero-fake baseline |
