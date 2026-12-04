# GMRIT Deemed to be University — Timetable & Academic Operations Platform

An enterprise-grade, multi-instance, real-time academic scheduling, laboratory management, classroom allocation, faculty substitution, and facility reservation platform engineered for **GMR Institute of Technology Deemed to be University (GMRITDU)**.

- **Backend**: Node.js >= 20, Express 5, PostgreSQL / Supabase (`pg` Pool) + Embedded PGlite (`pglite://memory` for ephemeral local mode), Redis (`ioredis` Pub/Sub + L2 cache + distributed rate limits)
- **Frontend**: React 19, TypeScript, TailwindCSS, Lucide Icons, SWR Resource Hook with Client Request Coalescing, Bundled via ESBuild (`public/js/bundle.js`)
- **Document Extraction**: Hybrid AI Vision / JSON Extraction (**Google Gemini PDF Vision / OpenAI**) + Merge-Aware Excel & Column-Aware PDF Matrix Parser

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
- Bootstraps **4 Schools**, **10 Departments** (including `BSH`), **168 Campus Rooms/Labs**, **1,681 Curriculum Subjects (AR26 & AR23)**, **21 Official Holidays**, governance logins, and **10 Unified Department Student Portal Accounts**.
- Starts with **0 pre-loaded fake faculty** and **0 sample timetables** — faculty rosters and schedules are populated cleanly via upload or admin/coordinator creation.

---

## 2. Project Architecture & Folder Organization

```
.
├── .github/workflows/ci-cd.yml        # Automated CI/CD (typecheck, build, SQL migrations, syntax & clean-data check)
├── docker-compose.yml                 # Production multi-container stack (App + PostgreSQL 16 + Redis 7)
├── Dockerfile                         # Container build with frontend bundling
├── server.js                          # Express 5 API gateway, static cache, compression, graceful shutdown
├── scripts/
│   ├── migrate.js                     # Versioned SQL migration CLI (`npm run db:migrate`)
│   ├── verify.js                      # Clean syntax, migration & zero-fake-data verifier (`npm run verify`)
│   └── backup-db.sh                   # Automated `pg_dump` + SHA-256 external backup script
├── supabase/migrations/
│   ├── 20261112000000_initial_schema.sql
│   ├── 20261204000001_production_scale_tables.sql
│   └── 20261204000002_section_room_assignment.sql
├── institutional-data/                # Official baseline CSV datasets (Leadership, Subjects, Inventory, Holidays)
├── public/                            # Static HTML shell, refined CSS (`style.css`), icons & compiled bundle (`js/bundle.js`)
├── frontend/
│   ├── build.cjs                      # ESBuild production bundler
│   ├── entry.tsx                      # React root entry & error boundary
│   └── src/
│       ├── app/(frontend)/
│       │   ├── app/operations-app.tsx # Clean main Workspace Shell & Navigation
│       │   └── login/login-screen.tsx # Unified Sign-In, Self-Service Registration & Recovery
│       ├── components/
│       │   ├── shared/app-primitives.tsx   # Institutional Context, Nav Catalog, Form Helpers, Primitives & Bulk Bar
│       │   ├── timetable/timetable-views.tsx # Weekly Matrix Grid, Day List & Inline Slot Editors
│       │   └── cards/domain-cards.tsx      # Card Components & Schedule Modals
│       ├── screens/
│       │   ├── infrastructure-views.tsx       # Facility Availability Hub & Laboratories Register
│       │   ├── academic-governance-views.tsx  # Faculty Directory, Substitutions, HOD Approvals, Departments & Lab Bookings
│       │   ├── campus-community-views.tsx     # Academic Calendar, Users Directory, Feedback & Recommendations
│       │   ├── ingestion-audit-views.tsx      # Upload Staging, Review Editor, Activity Logs & Audit Ledger
│       │   ├── timetable-studio-views.tsx     # 4-Mode Timetable Editor, Section Room Assignment & Navigator
│       │   ├── overview-decks.tsx             # Role-Adaptive Dashboards across all 7 Roles
│       │   └── resource-profile-views.tsx     # Dynamic Resource Router, Continuous Booking Dialog & Profile Settings
│       └── lib/
│           ├── academic-contract.ts   # Typed API contracts & bell schedule helpers
│           ├── backend-client.ts      # Transparent JWT refresh-cookie retry & fetch wrapper
│           └── use-live-resource.ts   # SWR client cache + in-flight GET request coalescing
└── src/
    ├── config/database.js             # Tuned pg Pool / ephemeral PGlite engine & query timing metrics
    ├── middleware/
    │   ├── auth.js                    # JWT HS256 verification + Redis/memory distributed token blacklist
    │   ├── security.js                # Redis-backed rate limiting, 5-attempt lockout & XSS sanitization
    │   └── telemetry.js               # Buffered batch SQL request logger, `X-Trace-Id` / `X-Response-Time`, Sentry hook
    ├── routes/                        # Clean domain Express routers (`auth`, `departments`, `timetables`, `laboratories`, etc.)
    ├── seed/                          # Institutional baseline sync (`seedData.js`, `seedInstitutionalData.js`)
    └── services/                      # Modular business & infrastructure services
        ├── aiTimetableExtractor.js    # Gemini PDF Vision / OpenAI structured JSON extractor
        ├── auditArchivalService.js    # Log archival & token retention cleanup
        ├── availabilityService.js     # Spatial vacancy queries, facility CRUD & booking collision guards
        ├── roleDashboardService.js    # Role-specific dashboard aggregation across all 7 roles
        ├── cacheService.js            # Singleflight L1 LRU + L2 Redis cache with cross-instance invalidation
        ├── ingestionQueueService.js   # Async background job tracker + SSE progress stream
        ├── migrationService.js        # Versioned SQL runner with checksum tracking
        ├── notificationStream.js      # Redis Pub/Sub cross-container SSE broadcaster
        ├── objectStorageService.js    # Supabase Storage & S3-compatible uploader
        ├── redisClient.js             # ioredis publisher/subscriber/KV wrapper with automatic in-memory fallback
        └── timetableIngestionService.js # Merge-aware Excel & column-aware PDF timetable parser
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
- **AI Timetable Extractor**: `GEMINI_API_KEY` (native PDF Vision + spreadsheet AI) and/or `OPENAI_API_KEY`
- **Optional Storage & Alerts**: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_STORAGE_BUCKET`, `S3_*`, `SENTRY_DSN`

### Docker Compose (Production Stack)
```bash
docker compose up -d --build
```
Starts PostgreSQL 16 (`db`), Redis 7 (`redis`), and the Node.js application (`timetable-app`) with health checks against `/api/v1/health`.

### Useful Scripts
| Command | Purpose |
| :--- | :--- |
| `npm run typecheck` | Run TypeScript strict type checking on frontend sources |
| `npm run build:frontend` | Compile & minify React + TypeScript UI to `public/js/bundle.js` |
| `npm run db:migrate` | Apply versioned SQL migrations from `supabase/migrations/` |
| `npm run db:archive` | Archive aged `audit_logs` & prune expired telemetry/tokens |
| `npm run verify` | Check JS syntax across all backend modules, run migrations, and verify clean zero-fake baseline |
