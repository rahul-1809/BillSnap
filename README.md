# BillSnap

An internal, mobile-first Progressive Web App (PWA) for company expense capture, AI-assisted receipt extraction, role-based review, audit logging, and financial reporting in Indian Rupees (INR).

---

## Features

- **Frictionless Bill Capture (Mobile PWA)**
  - Installable on iOS, Android, and desktop with camera capture, drag-and-drop uploads, and automatic client-side image compression.
  - Supports `JPG`, `PNG`, `WebP`, `HEIC`/`HEIF`, and `PDF` up to **15 MB**, plus dedicated **No Bill** entries.
  - Minimal submission flow for Directors (shows only category suggestions and notes; financial fields are extracted and stored server-side for reviewers).
- **AI Receipt Extraction (Google Gemini)**
  - Structured JSON extraction of `billDate`, `vendorName`, `totalAmountInr`, and `suggestedCategories` aligned with active shared categories.
  - Graceful fallback when extraction fails or times out so submissions are never blocked.
  - Raw AI output is stored separately in PostgreSQL and never exposed to Directors on pending/sent-back bills.
- **Role-Based Access Control (RBAC)**
  - **Director:** Submits bills/no-bill expenses, tracks own submissions, views Spend Overview dashboard, read-only approved Company Ledger, and downloads exports.
  - **Financial Manager:** Single active Manager (enforced by database partial unique index). Reviews all pending bills, records directly approved expenses, views full ledger across all statuses with audit logs, soft-deletes approved records (with required reason), and manages invited users/reset links.
  - **Financial Assistant:** Submits own bills (reviewed by Manager), reviews pending Director bills, and has read-only access to Director bills they already reviewed. No access to dashboard, ledger, exports, or user management.
- **Transactional Workflow & Audit Trail**
  - Status lifecycle: `PENDING` → `APPROVED` / `SENT_BACK` / `REJECTED`; `APPROVED` → `DELETED` (soft-delete only, Manager-only, reason required).
  - Atomic **"first reviewer wins"** conditional updates (`WHERE status = 'PENDING'`) prevent silent overwrites during concurrent reviews.
  - Every submission, resubmission, review, approval, send-back, rejection, and deletion is recorded in `expense_audit_logs`.
  - Newly typed categories are auto-promoted to the shared `categories` table only after approval (case-insensitive deduplication).
- **Spend Overview Dashboard & Exports**
  - KPI cards (Approved Spend, Pending Review, Top Category, Avg. Bill Size), daily/monthly spend velocity charts, category breakdown donut, top vendors, and recent approved bills.
  - Download approved expenses filtered by bill date as **Excel (`.xlsx`)** (with clickable bill links and a **Money Flow** summary sheet), **CSV (`.csv`)** (formula-injection neutralized), or mobile-friendly **HTML report** (sandboxed CSP, escaped output), with optional **`.zip` bundling** of bill files.
- **Security Hardening**
  - Invite-only access (Credentials with `bcrypt` cost 12 + optional Google OAuth with `email_verified` and immutable account binding).
  - One-time SHA-256 hashed setup/reset links (7-day invite TTL, 24-hour reset TTL, invalidated on use or deactivation) with fast DB pre-check before hashing.
  - Default-deny Next.js 16 `proxy.ts` enforcing authentication across pages and APIs, paired with live `requireRole()` and `sessionVersion` checks in API routes.
  - PostgreSQL-backed fixed-window rate limiting on login, setup, password change, upload, Gemini extraction, expense submission, exports, and DB health checks.
  - Private Cloudflare R2 storage with server-side magic-byte signature validation, `HeadObject` verification on submit/resubmit, `413` payload limits, and 5-minute presigned URLs with safe `ResponseContentType` / `ResponseContentDisposition`.
  - Security headers (`X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Strict-Transport-Security`, `Permissions-Policy`, scoped `Content-Security-Policy`, and `sandbox` CSP for HTML exports).

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| Framework | Next.js `16.5` (App Router, Turbopack, TypeScript), React `19` |
| Styling & Icons | Tailwind CSS `4`, `@phosphor-icons/react`, Recharts |
| Database & ORM | PostgreSQL, Drizzle ORM (`postgres.js` driver) |
| Authentication | Auth.js (`next-auth@5.0.0-beta.32`, JWT cookie sessions) |
| File Storage | Cloudflare R2 (private bucket via `@aws-sdk/client-s3` + presigner) |
| AI Extraction | Google Gemini (`@google/genai`) |
| Exports | `exceljs`, `archiver` (`ZipArchive`), CSV, standalone HTML |
| Validation & Testing | `zod` `4`, `vitest` `5` |

---

## Project Structure

```text
src/
├── app/
│   ├── api/            # Route handlers (auth, expenses, upload, extract, review, ledger, dashboard, exports, users, profile, health)
│   ├── bills/          # My Bills list & Bill Detail / Review / Resubmit pages
│   ├── dashboard/      # Spend Overview analytics (Director & Manager)
│   ├── ledger/         # Filterable Company Ledger (Director & Manager)
│   ├── login/          # Sign-in page
│   ├── profile/        # Profile, avatars, password change & sign-out
│   ├── review/         # Pending review queue (Manager & Assistant)
│   ├── setup/          # One-time invite/reset password setup
│   ├── submit/         # Role-specific Add Bill form
│   └── users/          # Team & access management (Manager)
├── components/         # UI primitives & feature components
├── db/                 # Drizzle schema, DB client & idempotent seed script
├── hooks/              # Client hooks (live refresh)
├── lib/                # Auth, RBAC, money (paise), R2, Gemini, exports, rate limit, env validation
├── instrumentation.ts  # Startup server environment validation
└── proxy.ts            # Default-deny auth proxy & early upload size guard
tests/lib/              # Vitest unit & security regression tests
docs/                   # Design spec, implementation plan & R2 security checklist
```

---

## Getting Started

### Prerequisites

- **Node.js** 20+ (tested on Node 22)
- **PostgreSQL** 15+ (tested on Postgres 18)
- **Cloudflare R2** private bucket & bucket-scoped API token
- **Google Gemini API key** (optional for local dev; extraction falls back gracefully if unset)
- **Google OAuth credentials** (optional; Google sign-in stays hidden when unset)

### Installation

```bash
git clone https://github.com/rahul-1809/BillSnap.git
cd BillSnap
npm install
```

### Environment Variables

Copy `.env.example` to `.env.local` and fill in your values:

```bash
cp .env.example .env.local
```

| Variable | Required | Description |
| --- | --- | --- |
| `DATABASE_URL` | Yes | PostgreSQL connection string |
| `AUTH_SECRET` | Yes | Auth.js secret (`openssl rand -base64 32`, min 32 chars) |
| `AUTH_URL` | Yes | Canonical app URL (e.g. `http://localhost:3000` or your HTTPS domain) |
| `AUTH_TRUST_HOST` | No | Set to `true` only if behind a reverse proxy without `AUTH_URL` |
| `HEALTHCHECK_TOKEN` | No | Shared secret header (`x-healthcheck-token`) to expose `db: "ok"` on `/api/health?db=1` |
| `GOOGLE_CLIENT_ID` | No | Google OAuth client ID (invite-only allowlist) |
| `GOOGLE_CLIENT_SECRET` | No | Google OAuth client secret |
| `R2_ACCOUNT_ID` | Yes | Cloudflare account ID |
| `R2_ACCESS_KEY_ID` | Yes | Bucket-scoped R2 access key ID |
| `R2_SECRET_ACCESS_KEY` | Yes | Bucket-scoped R2 secret access key |
| `R2_BUCKET_NAME` | Yes | Private Cloudflare R2 bucket name |
| `GEMINI_API_KEY` | No | Google Gemini API key for automatic bill extraction |
| `GEMINI_MODEL` | No | Gemini model ID (default: `gemini-3.5-flash-lite`) |
| `SEED_MANAGER_EMAIL` | Seed | Initial Financial Manager email |
| `SEED_MANAGER_NAME` | Seed | Initial Financial Manager display name |
| `SEED_MANAGER_PASSWORD` | Seed | Initial Financial Manager password (min 8 chars) |

### Database Setup & Seed

Push the schema and run the idempotent seed script (creates the 8 default categories and the initial Financial Manager account):

```bash
npm run db:push
npm run db:seed
```

### Run Locally

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) and sign in with your seeded Manager account.

---

## Available Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start development server |
| `npm run build` | Build production bundle |
| `npm run start` | Start production server |
| `npm run typecheck` | Run TypeScript type checks (`tsc --noEmit`) |
| `npm test` | Run Vitest unit & regression test suite |
| `npm run lint` | Run ESLint |
| `npm run db:generate` | Generate Drizzle SQL migrations |
| `npm run db:push` | Push schema directly to PostgreSQL |
| `npm run db:seed` | Seed default categories and initial Manager |

---

## Deployment Notes (Railway)

1. Provision a PostgreSQL service and configure all required environment variables in your Railway web service (`AUTH_URL` must match your exact HTTPS domain).
2. Run `npm run db:push` and `npm run db:seed` once against the production database (and re-run `npm run db:push` after schema updates such as `users.session_version`, `rate_limits`, and `bill_extractions`).
3. Configure your health check endpoint on `/api/health` (or `/api/health?db=1` with `x-healthcheck-token`).
4. Review [docs/security-r2-checklist.md](docs/security-r2-checklist.md) to confirm Cloudflare R2 public access (`r2.dev`) is disabled, CORS is restricted, and your API token is scoped strictly to the BillSnap bucket.
5. Enable automated PostgreSQL backups and separate Cloudflare R2 backups (DB backups do not include uploaded bill files).

---

## Documentation

- [Design Specification](docs/superpowers/specs/2026-12-30-billsnap-design.md)
- [Implementation Plan](docs/superpowers/plans/2026-12-30-billsnap-implementation.md)
- [Cloudflare R2 Security Checklist](docs/security-r2-checklist.md)

---

## License

Private internal repository. All rights reserved.
