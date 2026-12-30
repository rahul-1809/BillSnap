# BillSnap Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build BillSnap, an installable Next.js PWA for Granford Hospitality to capture, AI-extract, review, audit, and export company expenses in INR with role-based access control.

**Architecture:** Single Next.js App Router monolith on Railway Hobby with PostgreSQL (Drizzle ORM), Auth.js (invite-only Google OAuth + Credentials with one-time setup links), Cloudflare R2 private object storage, and synchronous Google Gemini API extraction (with graceful Director fallback). Every UI screen follows the **Granford Hospitality** brand theme (`https://granfordhospitality.com/`) codified in `design-system/billsnap/MASTER.md` using the `ui-ux-pro-max` skill.

**Tech Stack:** Next.js (App Router, TypeScript), Tailwind CSS, `@phosphor-icons/react`, PostgreSQL, Drizzle ORM, Auth.js (`next-auth`), `@aws-sdk/client-s3` + `@aws-sdk/s3-request-presigner` (Cloudflare R2), `@google/genai`, `zod`, `exceljs`, `archiver`, `recharts`, Vitest + Testing Library.

**Spec:** [2026-12-30-billsnap-design.md](../specs/2026-12-30-billsnap-design.md)

## Global Constraints

- **Currency:** Indian Rupees (INR), stored as integer **paise** (`amountPaise`) to avoid floating-point drift; displayed with `en-IN` formatting (e.g., `₹1,24,500.00`).
- **Roles:** Exactly 1 active `MANAGER`, 1 `DIRECTOR` initially (schema supports adding more), 1+ `ASSISTANT`.
- **Statuses:** `PENDING`, `APPROVED`, `SENT_BACK`, `REJECTED`, `DELETED` (no `DRAFT`).
- **Upload types (v1):** `JPG`, `PNG`, `WebP`, `HEIC`, and `PDF` only. Max size `15 MB`. No `.doc` / `.docx` conversion.
- **Gemini model:** Read from `GEMINI_MODEL` env var (default `gemini-3.5-flash-lite` or active `3.1-flash-lite` ID in AI Studio); thinking disabled/minimal; structured JSON output; active shared categories passed in prompt.
- **Director privacy/simplicity:** On upload and `SENT_BACK`, Director sees **only** category suggestions, notes, file upload (and send-back reason when applicable) — never `billDate`, `vendorName`, or `amountPaise`. Director can still submit if Gemini fails.
- **Required fields on `APPROVED`:** `billDate`, `amountPaise > 0`, and `category` non-null; `vendorName` optional.
- **Approved records are read-only:** Cannot be edited; only `MANAGER` can soft-delete with a required reason.
- **Required reasons:** Non-empty reason required for `SENT_BACK`, `REJECTED`, and `DELETED`.
- **Invite-only, no email service:** In-app Users screen by `MANAGER`; one-time setup/reset links copied out-of-band; Google sign-in requires active invited email.
- **UI Design Mandate (Applies to Every Phase):**
  1. Match the **Granford Hospitality** brand theme (`https://granfordhospitality.com/`) — colors, typography, surface contrast, border radius, and logo treatment — stored in `design-system/billsnap/MASTER.md` and mapped to CSS custom properties in `src/app/globals.css`.
  2. Use the **`ui-ux-pro-max`** skill (`~/.agents/skills/ui-ux-pro-max/scripts/search.py`) before building each UI phase/page, and persist page-specific overrides in `design-system/billsnap/pages/<page>.md`.
  3. Use `@phosphor-icons/react` SVG icons (no emojis as structural icons), consistent stroke weight, `aria-hidden="true"` for decorative icons beside text, and accessible labels on icon-only buttons.
  4. Mobile-first responsive PWA layout: touch targets ≥ 44px (iOS) / 48px (Android), safe-area insets for fixed headers/bottom nav, `>= 4.5:1` text contrast, visible keyboard focus rings, and `prefers-reduced-motion` support.
  5. Verify UI on `375px` mobile and desktop viewports with no layout overflow and no ad-hoc hardcoded hex values outside theme tokens.

## Review Focus

1. **Private file authorization:** Assistant requesting a signed download URL for another assistant's bill or a `DELETED` bill must receive `403` (test in Phase 2 Task 6).
2. **Concurrent review race:** Two reviewers acting on the same `PENDING` Director bill simultaneously — conditional DB update (`WHERE id = $1 AND status = 'PENDING'`) lets exactly one win and returns `"Already handled by [name]"` to the other (test in Phase 4 Task 11).
3. **Money parsing & validation:** `₹123.45` converts cleanly to `12345` paise; `0`, `-50`, and `NaN` are rejected before `APPROVED` or no-bill submission (test in Phase 2 Task 5).
4. **Category deduplication on promotion:** Approving a bill with `"  food  "` does not create a duplicate of `"Food"` in `categories` (test in Phase 4 Task 11).
5. **Upload validation:** `.doc`, `.docx`, spoofed MIME types, or files `> 15 MB` are rejected server-side before uploading to R2 or calling Gemini (test in Phase 2 Task 6).

---

## File Structure Overview

- `design-system/billsnap/MASTER.md` + `pages/*.md` — Granford Hospitality theme tokens & `ui-ux-pro-max` rules
- `src/db/schema.ts`, `src/db/index.ts`, `src/db/seed.ts` — PostgreSQL schema & initial seed (8 default categories + first Manager)
- `src/lib/money.ts` — INR <-> paise conversion and `en-IN` formatter
- `src/lib/auth.ts` + `src/lib/auth-helpers.ts` — Auth.js config, invite-only checks, password hashing, one-time setup tokens, role guards
- `src/lib/r2.ts` + `src/lib/upload-validation.ts` — Cloudflare R2 client, presigned URLs, MIME/size validation
- `src/lib/gemini.ts` — Gemini bill extraction with structured JSON schema and fallback
- `src/lib/expenses.ts` — Core transactional state machine, permissions, category promotion, audit log writer
- `src/lib/exports.ts` — Excel (`.xlsx`), CSV (`.csv`), and `.zip` archive (with R2 bill files) generator
- `src/components/ui/*` — Granford-themed primitive components (Button, Input, Card, Badge, Modal, Table, NavShell)
- `src/app/**/page.tsx` — Role-scoped pages (`/login`, `/setup`, `/submit`, `/bills`, `/bills/[id]`, `/review`, `/ledger`, `/dashboard`, `/exports`, `/users`)
- `src/app/api/**` — Route handlers for Auth.js, file upload/view, Gemini extraction, exports, and health check
- `tests/**` — Vitest unit/integration tests for money, auth guards, upload validation, Gemini fallback, state machine, concurrency, and exports

---

## Phase 0: Brand Theme & UI Design System

> **Note:** During planning, `granfordhospitality.com` could not be inspected live because Chrome DevTools remote debugging wasn't active. Task 0 must run **before** any UI styling code is written.

### Task 0: Extract Granford Hospitality Theme & Persist `ui-ux-pro-max` Design System

**Files:**
- Create: `design-system/billsnap/MASTER.md`
- Create: `design-system/billsnap/pages/dashboard.md`
- Create: `design-system/billsnap/pages/submit.md`
- Create: `design-system/billsnap/pages/review.md`

**Interfaces:**
- Produces: Semantic CSS token specification (`--color-primary`, `--color-primary-foreground`, `--color-secondary`, `--color-accent`, `--color-bg`, `--color-surface`, `--color-border`, `--color-text`, `--color-text-muted`, `--color-success`, `--color-warning`, `--color-danger`, `--font-heading`, `--font-body`, `--radius-*`, `--space-*`) consumed by Phase 1 `src/app/globals.css`.

- [x] **Step 1: Capture Granford Hospitality brand tokens**
  Open `https://granfordhospitality.com/` (via browser subagent once Chrome remote debugging is enabled, or user-provided screenshots/CSS) and record exact hex colors (background, surfaces, header/footer, primary CTA, accent, headings, body text, borders), font families, button/card border radius, shadow style, and logo mark.

- [x] **Step 2: Run `ui-ux-pro-max` design-system & targeted searches**
  Run in your local shell (outside restricted sandbox if needed):
  ```bash
  python3 ~/.agents/skills/ui-ux-pro-max/scripts/search.py "hospitality expense finance dashboard mobile pwa" --design-system --persist -p "BillSnap" --output-dir "/Users/patnalarahul/Downloads/BillSnap"
  python3 ~/.agents/skills/ui-ux-pro-max/scripts/search.py "trend breakdown chart" --domain chart
  python3 ~/.agents/skills/ui-ux-pro-max/scripts/search.py "error summary validation" --domain ux
  python3 ~/.agents/skills/ui-ux-pro-max/scripts/search.py "accessibility label touch safe-areas" --domain web
  ```

- [x] **Step 3: Merge Granford tokens into `design-system/billsnap/MASTER.md`**
  Replace generated palette/fonts with the exact Granford Hospitality tokens while keeping `ui-ux-pro-max` spacing, WCAG `>= 4.5:1` contrast pairings, status color semantics, and accessibility rules. Ensure status colors (`PENDING`, `APPROVED`, `SENT_BACK`, `REJECTED`, `DELETED`) are never color-only (always paired with text + Phosphor icon).

- [x] **Step 4: Create page overrides for `dashboard.md`, `submit.md`, and `review.md`**
  Document mobile-first form density, sticky bottom CTA bar (respecting safe-area insets), and side-by-side bill preview + editable fields on desktop review.

- [x] **Step 5: Commit**
  ```bash
  git add design-system/
  git commit -m "chore: add Granford Hospitality design system and ui-ux-pro-max rules"
  ```

---

## Phase 1: Project Scaffold, Database Schema, Auth.js & Users Management

**UI Rules for Phase 1:** Read `design-system/billsnap/MASTER.md` before creating `src/app/globals.css`, `src/components/ui/*`, `/login`, `/setup`, and `/users`. Map every Granford token to Tailwind theme variables; use `@phosphor-icons/react`; ensure ≥ 44px touch targets and password-manager-friendly inputs (`autocomplete`).

### Task 1: Next.js App Router Scaffold, Vitest & Granford Theme Primitives

**Files:**
- Create: `package.json`, `tsconfig.json`, `next.config.ts`, `vitest.config.ts`
- Create: `src/app/globals.css`, `src/app/layout.tsx`
- Create: `src/components/ui/button.tsx`, `input.tsx`, `card.tsx`, `badge.tsx`, `nav-shell.tsx`
- Create: `src/lib/money.ts`
- Test: `tests/lib/money.test.ts`

**Interfaces:**
- Produces:
  - `toPaise(input: string | number): number` (throws on invalid/non-positive when `requirePositive = true`)
  - `formatInr(amountPaise: number): string` (e.g. `formatInr(12450050) === "₹1,24,500.50"`)
  - Reusable UI primitives styled strictly from `MASTER.md` tokens.

- [x] **Step 1: Initialize Next.js (App Router, TypeScript, Tailwind CSS), install dependencies**
  Install: `drizzle-orm`, `postgres`, `drizzle-kit`, `next-auth@beta`, `@auth/drizzle-adapter`, `bcryptjs`, `@types/bcryptjs`, `zod`, `@phosphor-icons/react`, `@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner`, `@google/genai`, `exceljs`, `archiver`, `@types/archiver`, `recharts`, and dev deps `vitest`, `@vitejs/plugin-react`, `tsx`.

- [x] **Step 2: Write failing tests in `tests/lib/money.test.ts`**
  Assert: `toPaise("123.45") === 12345`, `toPaise("1,200") === 120000`, `toPaise("0")` throws when `requirePositive`, `toPaise("-50")` throws, `toPaise("abc")` throws, `formatInr(12450050) === "₹1,24,500.50"`.

- [x] **Step 3: Run tests to verify failure**
  Run: `npx vitest run tests/lib/money.test.ts` -> Expected: FAIL (module not found).

- [x] **Step 4: Implement `src/lib/money.ts`, `src/app/globals.css` (Granford tokens from `MASTER.md`), and `src/components/ui/*`**
  Use `Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' })`. Load Granford fonts via `next/font/google` in `layout.tsx`.

- [x] **Step 5: Run tests to verify pass & commit**
  Run: `npx vitest run tests/lib/money.test.ts` -> Expected: PASS.
  ```bash
  git add .
  git commit -m "feat: scaffold Next.js app with Granford theme tokens and INR money helpers"
  ```

### Task 2: Database Schema & Seed Script

**Files:**
- Create: `src/db/schema.ts`
- Create: `src/db/index.ts`
- Create: `src/db/seed.ts`
- Create: `drizzle.config.ts`
- Create: `.env.example`

**Interfaces:**
- Produces: Drizzle tables `users`, `categories`, `expenses`, `expenseAuditLogs` and enums `userRoleEnum` (`DIRECTOR`, `MANAGER`, `ASSISTANT`), `expenseStatusEnum` (`PENDING`, `APPROVED`, `SENT_BACK`, `REJECTED`, `DELETED`), `aiStatusEnum` (`SUCCESS`, `FAILED`, `SKIPPED`), `auditActionEnum` (`SUBMITTED`, `RESUBMITTED`, `EDITED`, `APPROVED`, `SENT_BACK`, `REJECTED`, `DELETED`).

- [x] **Step 1: Define Drizzle schema in `src/db/schema.ts`**
  Include exact columns from Spec §10:
  - `users`: `id`, `name`, `email` (unique lowercase), `role`, `passwordHash`, `setupTokenHash`, `setupTokenExpiresAt`, `googleId`, `isActive`, `createdAt`, `updatedAt`.
  - `categories`: `id`, `name`, `normalizedKey` (unique lowercase trimmed), `isDefault`, `createdAt`.
  - `expenses`: `id`, `submittedById`, `reviewedById`, `deletedById`, `status`, `hasBill`, `noBillReason`, `billDate`, `vendorName`, `amountPaise` (bigint mode number), `category`, `notes`, `aiStatus`, `aiBillDate`, `aiVendorName`, `aiAmountPaise`, `aiSuggestedCategories` (jsonb `string[]`), `aiError`, `fileKey`, `fileName`, `fileMimeType`, `fileSizeBytes`, `decisionReason`, `submittedAt`, `reviewedAt`, `deletedAt`, `createdAt`, `updatedAt`.
  - `expenseAuditLogs`: `id`, `expenseId`, `actorId`, `action`, `changes` (jsonb), `reason`, `createdAt`.

- [x] **Step 2: Write idempotent `src/db/seed.ts`**
  Seed the 8 default categories (`Food`, `Travel`, `Transport`, `Rent`, `Entertainment`, `Vehicle maintenance`, `EMI`, `Other`) and initial `MANAGER` account from `SEED_MANAGER_EMAIL` / `SEED_MANAGER_NAME` / `SEED_MANAGER_PASSWORD` env vars.

- [x] **Step 3: Document env vars in `.env.example`**
  Include `DATABASE_URL`, `AUTH_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `SEED_MANAGER_*`.

- [x] **Step 4: Type-check & commit**
  Run: `npx tsc --noEmit` -> Expected: exit 0.
  ```bash
  git add src/db drizzle.config.ts .env.example
  git commit -m "feat: add PostgreSQL schema and idempotent seed script"
  ```

### Task 3: Invite-Only Auth.js & One-Time Setup Tokens

**Files:**
- Create: `src/lib/auth-helpers.ts`
- Create: `src/lib/auth.ts`
- Create: `src/app/api/auth/[...nextauth]/route.ts`
- Create: `src/app/api/auth/setup/route.ts`
- Test: `tests/lib/auth-helpers.test.ts`

**Interfaces:**
- Produces:
  - `generateSetupToken(): { raw: string; hash: string; expiresAt: Date }` (7-day expiry, SHA-256 hash stored)
  - `verifySetupToken(raw: string, hash: string, expiresAt: Date): boolean`
  - `requireRole(roles: UserRole[]): Promise<SessionUser>` (throws/returns 401/403)
  - `canInviteRole(role: UserRole, hasActiveManager: boolean): boolean` (blocks second active `MANAGER`)

- [x] **Step 1: Write failing tests in `tests/lib/auth-helpers.test.ts`**
  Test: valid token matches hash before expiry; expired token fails; wrong token fails; `canInviteRole('MANAGER', true) === false`; `canInviteRole('MANAGER', false) === true`; `canInviteRole('ASSISTANT', true) === true`.

- [x] **Step 2: Run test to verify failure**
  Run: `npx vitest run tests/lib/auth-helpers.test.ts` -> Expected: FAIL.

- [x] **Step 3: Implement `auth-helpers.ts`, `auth.ts` (Auth.js v5 with Google + Credentials), and routes**
  - Google `signIn` callback: reject if email not in `users` or `isActive === false`; otherwise link `googleId` if empty.
  - Credentials `authorize`: verify lowercase email, `isActive`, non-null `passwordHash`, and `bcrypt.compare`.
  - `/api/auth/setup` POST: validate `{ token, password }` (min 8 chars), atomically set `passwordHash` and clear `setupTokenHash` / `setupTokenExpiresAt`.

- [x] **Step 4: Run test to verify pass & commit**
  Run: `npx vitest run tests/lib/auth-helpers.test.ts` -> Expected: PASS.
  ```bash
  git add src/lib/auth* src/app/api/auth tests/lib/auth-helpers.test.ts
  git commit -m "feat: add invite-only Auth.js with Google, credentials, and setup tokens"
  ```

### Task 4: Login, First-Time Setup & Manager Users Screens

**Files:**
- Create: `src/app/login/page.tsx`
- Create: `src/app/setup/page.tsx`
- Create: `src/app/users/page.tsx`
- Create: `src/app/api/users/route.ts`
- Create: `src/app/api/users/[id]/route.ts`
- Create: `src/app/api/users/[id]/reset-token/route.ts`

**Interfaces:**
- Consumes: `requireRole(['MANAGER'])`, `generateSetupToken`, `canInviteRole`, Granford UI primitives.

- [x] **Step 1: Build `/api/users` endpoints (Manager-only)**
  - `GET`: list users (never return `passwordHash` or `setupTokenHash`).
  - `POST`: invite user `{ name, email, role }`, enforce single active `MANAGER`, return one-time `/setup?token=...` URL.
  - `PATCH /api/users/[id]`: toggle `isActive` (block self-deactivation).
  - `POST /api/users/[id]/reset-token`: issue new setup/reset token and return copyable link.

- [x] **Step 2: Build Granford-themed `/login`, `/setup`, and `/users` pages**
  Follow `MASTER.md` tokens, `ui-ux-pro-max` auth UX (allow password paste, show/hide password toggle, inline error messages with focus management, copy-link button on `/users`).

- [x] **Step 3: Type-check, build check & commit**
  Run: `npx tsc --noEmit && npm run build` -> Expected: pass.
  ```bash
  git add src/app/login src/app/setup src/app/users src/app/api/users
  git commit -m "feat: add login, password setup, and manager user management UI"
  ```

---

## Phase 2: Private R2 Storage, Bill Upload & No-Bill Entry

**UI Rules for Phase 2:** Read `design-system/billsnap/MASTER.md` and `design-system/billsnap/pages/submit.md` before building `/submit` and `/bills`. Ensure camera/file picker button has a large ≥ 48px touch target, clear upload progress, and distinct visual simplicity for the Director.

### Task 5: Upload Validation & Money/Form Schemas

**Files:**
- Create: `src/lib/upload-validation.ts`
- Create: `src/lib/expense-schemas.ts`
- Test: `tests/lib/upload-validation.test.ts`

**Interfaces:**
- Produces:
  - `ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf']`
  - `MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024`
  - `validateBillFile(meta: { name: string; mimeType: string; sizeBytes: number }): { ok: true } | { ok: false; error: string }`
  - Zod schemas: `directorSubmitSchema`, `staffSubmitSchema`, `approveSchema`, `reasonSchema`.

- [x] **Step 1: Write failing tests in `tests/lib/upload-validation.test.ts`**
  Cover: valid JPG/PNG/WebP/HEIC/PDF pass; `.doc` and `.docx` rejected; spoofed MIME (`application/octet-stream` named `bill.jpg`) rejected; `16 MB` file rejected; `₹0` and `-100` rejected by `approveSchema` and no-bill schemas; `vendorName` optional in `approveSchema`.

- [x] **Step 2: Run tests to verify failure**
  Run: `npx vitest run tests/lib/upload-validation.test.ts` -> Expected: FAIL.

- [x] **Step 3: Implement `upload-validation.ts` and `expense-schemas.ts`**
  Enforce extension + MIME consistency and `toPaise` validation.

- [x] **Step 4: Run tests to verify pass & commit**
  Run: `npx vitest run tests/lib/upload-validation.test.ts` -> Expected: PASS.
  ```bash
  git add src/lib/upload-validation.ts src/lib/expense-schemas.ts tests/lib/upload-validation.test.ts
  git commit -m "feat: add bill file validation and role-specific expense schemas"
  ```

### Task 6: Cloudflare R2 Helper & Authorized File Endpoints

**Files:**
- Create: `src/lib/r2.ts`
- Create: `src/lib/expense-access.ts`
- Create: `src/app/api/expenses/upload/route.ts`
- Create: `src/app/api/expenses/[id]/file/route.ts`
- Test: `tests/lib/expense-access.test.ts`

**Interfaces:**
- Produces:
  - `uploadBillObject(key: string, body: Buffer, contentType: string): Promise<void>`
  - `getSignedBillUrl(key: string, expiresInSeconds?: number): Promise<string>` (default `300s`)
  - `canViewExpense(user: SessionUser, expense: ExpenseAccessRow): boolean`
    - `MANAGER`: always `true`.
    - `DIRECTOR`: own bills (`submittedById === user.id`) OR any `APPROVED` bill.
    - `ASSISTANT`: own bills OR `PENDING` Director bill OR Director bill they reviewed (`reviewedById === user.id`). Never `DELETED` bills.

- [x] **Step 1: Write failing tests in `tests/lib/expense-access.test.ts`**
  Pin Review Focus #1: Assistant viewing another assistant's bill -> `false`; Assistant viewing `DELETED` bill -> `false`; Assistant viewing Director's `PENDING` bill -> `true`; Assistant viewing Director's `APPROVED` bill they reviewed -> `true`; Assistant viewing Director's `APPROVED` bill reviewed by Manager -> `false`; Director viewing Manager's `APPROVED` bill -> `true`; Director viewing Assistant's `PENDING` bill -> `false`.

- [x] **Step 2: Run tests to verify failure**
  Run: `npx vitest run tests/lib/expense-access.test.ts` -> Expected: FAIL.

- [x] **Step 3: Implement `r2.ts`, `expense-access.ts`, `/api/expenses/upload`, and `/api/expenses/[id]/file`**
  Validate file with `validateBillFile` before calling R2 `PutObject`. On `/api/expenses/[id]/file`, check `canViewExpense` and return `403` if denied; otherwise redirect or return short-lived presigned URL.

- [x] **Step 4: Run tests to verify pass & commit**
  Run: `npx vitest run tests/lib/expense-access.test.ts` -> Expected: PASS.
  ```bash
  git add src/lib/r2.ts src/lib/expense-access.ts src/app/api/expenses tests/lib/expense-access.test.ts
  git commit -m "feat: add private R2 upload/download and role-scoped file authorization"
  ```

### Task 7: Submission & "My Bills" UI

**Files:**
- Create: `src/app/submit/page.tsx`
- Create: `src/components/expenses/director-submit-form.tsx`
- Create: `src/components/expenses/staff-submit-form.tsx`
- Create: `src/app/bills/page.tsx`
- Create: `src/app/api/expenses/route.ts`

**Interfaces:**
- Consumes: `/api/expenses/upload`, `directorSubmitSchema`, `staffSubmitSchema`, `formatInr`.

- [x] **Step 1: Build `POST /api/expenses` & `GET /api/expenses` (own bills)**
  - `DIRECTOR` -> saves `PENDING` (stores hidden AI-extracted fields if bill uploaded).
  - `ASSISTANT` -> saves `PENDING`.
  - `MANAGER` -> validates `billDate`, `amountPaise > 0`, `category`, auto-promotes new category, saves `APPROVED` directly.
  - Writes `SUBMITTED` row to `expense_audit_logs`.

- [x] **Step 2: Build `/submit` with role-specific forms**
  - **Director (with bill):** Upload/camera -> category chips + custom input + notes box ONLY (never renders `billDate`, `vendorName`, or `amountPaise`).
  - **Director (no bill):** Amount (INR), category, notes (explaining why no bill).
  - **Assistant & Manager:** All fields (`billDate`, `vendorName`, `amount`, `category`, `notes`, plus required `noBillReason` when no bill).

- [x] **Step 3: Build `/bills` ("My Bills" status list)**
  Mobile-first cards using Granford tokens and status badges with Phosphor icon + label (`Pending`, `Approved`, `Sent back`, `Rejected`).

- [x] **Step 4: Type-check & commit**
  Run: `npx tsc --noEmit` -> Expected: exit 0.
  ```bash
  git add src/app/submit src/app/bills src/components/expenses src/app/api/expenses/route.ts
  git commit -m "feat: add role-specific bill submission and My Bills pages"
  ```

---

## Phase 3: Gemini API Extraction & Director Fallback

**UI Rules for Phase 3:** On `/submit`, show a subtle non-blocking extraction state (skeleton shimmer / progress note respecting `prefers-reduced-motion`). On failure, show the exact friendly fallback message from Spec §8 without red error alarm styling for the Director.

### Task 8: Gemini Structured Bill Extractor

**Files:**
- Create: `src/lib/gemini.ts`
- Create: `src/app/api/expenses/extract/route.ts`
- Test: `tests/lib/gemini.test.ts`

**Interfaces:**
- Produces:
  - `extractBillDetails(input: { buffer: Buffer; mimeType: string; categories: string[] }): Promise<BillExtractionResult>`
  - `BillExtractionResult = { aiStatus: 'SUCCESS'; billDate: string | null; vendorName: string | null; amountPaise: number | null; suggestedCategories: string[] } | { aiStatus: 'FAILED'; error: string }`

- [x] **Step 1: Write failing tests in `tests/lib/gemini.test.ts`**
  Mock `@google/genai` client:
  - Valid JSON response parses `totalAmountInr: 450.5` -> `amountPaise: 45050`, filters/keeps `suggestedCategories`.
  - Malformed JSON or API timeout returns `{ aiStatus: 'FAILED', error: ... }` instead of throwing.
  - Active shared categories are passed in the prompt text.

- [x] **Step 2: Run tests to verify failure**
  Run: `npx vitest run tests/lib/gemini.test.ts` -> Expected: FAIL.

- [x] **Step 3: Implement `src/lib/gemini.ts` & `POST /api/expenses/extract`**
  Use `process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite'`, structured JSON output schema, minimal/disabled thinking budget, and `categories` fetched from DB.

- [x] **Step 4: Run tests to verify pass & commit**
  Run: `npx vitest run tests/lib/gemini.test.ts` -> Expected: PASS.
  ```bash
  git add src/lib/gemini.ts src/app/api/expenses/extract tests/lib/gemini.test.ts
  git commit -m "feat: add Gemini structured bill extraction with graceful fallback"
  ```

### Task 9: Wire Extraction & Fallback into `/submit`

**Files:**
- Modify: `src/components/expenses/director-submit-form.tsx`
- Modify: `src/components/expenses/staff-submit-form.tsx`

- [x] **Step 1: Wire file upload -> `/api/expenses/extract`**
  Store returned AI fields in hidden state on Director form (passed through on submit); pre-fill editable inputs on Assistant/Manager form.

- [x] **Step 2: Handle Director fallback state**
  When `aiStatus === 'FAILED'`, display `"Couldn't read this bill automatically — our team will fill in the details."`, show the shared category list + notes box, and keep **Submit** enabled.

- [x] **Step 3: Type-check & commit**
  Run: `npx tsc --noEmit` -> Expected: exit 0.
  ```bash
  git add src/components/expenses
  git commit -m "feat: wire Gemini extraction and Director fallback into submit forms"
  ```

---

## Phase 4: Review Queue, Atomic Decisions, Audit Log, Ledger & Soft-Delete

**UI Rules for Phase 4:** Read `design-system/billsnap/MASTER.md` and `design-system/billsnap/pages/review.md`. Desktop review uses a clear split layout (private bill preview left, editable fields + action buttons right). Mobile stacks cleanly with a sticky bottom action bar. Every destructive action (`Reject`, `Delete`) requires an explicit confirmation modal with a required reason textarea and inline validation.

### Task 10: Transactional State Machine, Category Promotion & Audit Log

**Files:**
- Create: `src/lib/expenses.ts`
- Test: `tests/lib/expenses.test.ts`

**Interfaces:**
- Produces:
  - `reviewExpense(tx, params): Promise<{ ok: true; expense } | { ok: false; code: 'CONFLICT' | 'FORBIDDEN' | 'INVALID'; message: string }>`
    - Conditional update `WHERE id = $1 AND status = 'PENDING'` (returns `Already handled by [name]` on race).
    - Auto-promotes normalized category into `categories` table on `APPROVED`.
    - Writes `expense_audit_logs` entry with `changes` diff and `reason`.
  - `resubmitExpense(tx, params)` (`SENT_BACK -> PENDING`, preserves previous `fileKey` in `changes` if replaced).
  - `softDeleteExpense(tx, params)` (`MANAGER` only, `APPROVED -> DELETED`, requires reason).

- [x] **Step 1: Write failing tests in `tests/lib/expenses.test.ts`**
  Pin Review Focus #2 & #4:
  - Two simultaneous `reviewExpense` calls on one `PENDING` bill: first succeeds, second returns `{ ok: false, code: 'CONFLICT', message: 'Already handled by ...' }`.
  - Approving with `"  food  "` does not duplicate `"Food"` in `categories`; approving with `"Office supplies"` inserts it once.
  - `SENT_BACK`, `REJECTED`, and `DELETED` reject empty/whitespace reasons.
  - `APPROVED` cannot be edited via `reviewExpense`.
  - `resubmitExpense` replacing a file logs `{ fileKey: { before: oldKey, after: newKey } }` in `expense_audit_logs`.

- [x] **Step 2: Run tests to verify failure**
  Run: `npx vitest run tests/lib/expenses.test.ts` -> Expected: FAIL.

- [x] **Step 3: Implement `src/lib/expenses.ts`**

- [x] **Step 4: Run tests to verify pass & commit**
  Run: `npx vitest run tests/lib/expenses.test.ts` -> Expected: PASS.
  ```bash
  git add src/lib/expenses.ts tests/lib/expenses.test.ts
  git commit -m "feat: add atomic expense state machine, category promotion, and audit logs"
  ```

### Task 11: Review Queue, Bill Detail & Resubmit Pages

**Files:**
- Create: `src/app/api/expenses/[id]/route.ts`
- Create: `src/app/api/expenses/[id]/review/route.ts`
- Create: `src/app/api/expenses/[id]/resubmit/route.ts`
- Create: `src/app/api/expenses/[id]/delete/route.ts`
- Create: `src/app/review/page.tsx`
- Create: `src/app/bills/[id]/page.tsx`
- Create: `src/components/expenses/review-panel.tsx`

- [x] **Step 1: Implement the 4 API endpoints**
  Enforce `canViewExpense`, role rules (Assistants can only review Director's bills; only Manager can soft-delete `APPROVED` bills).

- [x] **Step 2: Build `/review` queue**
  - Manager sees all `PENDING` bills (Director + Assistant).
  - Assistant sees `PENDING` Director bills + read-only section of Director bills they already reviewed.

- [x] **Step 3: Build `/bills/[id]` detail screen**
  - Shows private bill preview (image or PDF iframe via `/api/expenses/[id]/file`), audit timeline (for Manager / authorized reviewer), and role-appropriate actions:
    - Reviewer on `PENDING`: edit fields + **Approve**, **Send back** (reason required), **Reject permanently** (reason required).
    - Director on `SENT_BACK`: sees send-back reason, category, notes, and file re-upload only (re-runs Gemini if new file uploaded).
    - Assistant/Manager on `SENT_BACK`: sees all fields + file re-upload.
    - Manager on `APPROVED`: read-only fields + **Delete record** (reason required).

- [x] **Step 4: Type-check & commit**
  Run: `npx tsc --noEmit` -> Expected: exit 0.
  ```bash
  git add src/app/api/expenses/[id] src/app/review src/app/bills/[id] src/components/expenses/review-panel.tsx
  git commit -m "feat: add review queue, bill detail, resubmission, and soft-delete flows"
  ```

### Task 12: Company Ledger Screen (Director & Manager)

**Files:**
- Create: `src/app/ledger/page.tsx`
- Create: `src/app/api/ledger/route.ts`

- [x] **Step 1: Build `GET /api/ledger`**
  - `ASSISTANT` -> `403`.
  - `DIRECTOR` -> returns `APPROVED` company bills only (read-only).
  - `MANAGER` -> returns all statuses (`PENDING`, `APPROVED`, `SENT_BACK`, `REJECTED`, `DELETED`) with filter chips, date range, category filter, and search.

- [x] **Step 2: Build `/ledger` responsive table/card list**
  Desktop table + mobile stacked cards using Granford tokens. Clicking a row navigates to `/bills/[id]`.

- [x] **Step 3: Type-check & commit**
  Run: `npx tsc --noEmit` -> Expected: exit 0.
  ```bash
  git add src/app/ledger src/app/api/ledger
  git commit -m "feat: add role-scoped company ledger view"
  ```

---

## Phase 5: Dashboard, Exports & PWA Polish

**UI Rules for Phase 5:** Read `design-system/billsnap/MASTER.md` and `design-system/billsnap/pages/dashboard.md`. Run `ui-ux-pro-max` `--domain chart` rules (accessible tooltips, brand-harmonized chart palette from Granford theme, no rainbow defaults, readable axis labels on 375px mobile). Run the full `ui-ux-pro-max` Pre-Delivery Checklist before finishing.

### Task 13: Dashboard Metrics & Charts (Director & Manager Only)

**Files:**
- Create: `src/lib/dashboard.ts`
- Create: `src/app/api/dashboard/route.ts`
- Create: `src/app/dashboard/page.tsx`
- Create: `src/components/dashboard/spend-charts.tsx`
- Test: `tests/lib/dashboard.test.ts`

- [x] **Step 1: Write failing tests in `tests/lib/dashboard.test.ts`**
  Verify: counts only `APPROVED` (excludes `PENDING`, `SENT_BACK`, `REJECTED`, `DELETED`) for totals/trends/category breakdown; filters by `billDate`; `pendingCount` counts **all** company `PENDING` bills (both Director and Assistant) for both Director and Manager.

- [x] **Step 2: Run tests to verify failure**
  Run: `npx vitest run tests/lib/dashboard.test.ts` -> Expected: FAIL.

- [x] **Step 3: Implement `src/lib/dashboard.ts`, `GET /api/dashboard` (403 for Assistant), and `/dashboard`**
  Show KPI cards (Total Spend in INR, Approved Bills, Pending Company Bills), Recharts monthly trend bar/area chart, and spend-by-category horizontal bar breakdown — all styled with Granford tokens.

- [x] **Step 4: Run tests to verify pass & commit**
  Run: `npx vitest run tests/lib/dashboard.test.ts` -> Expected: PASS.
  ```bash
  git add src/lib/dashboard.ts src/app/api/dashboard src/app/dashboard src/components/dashboard tests/lib/dashboard.test.ts
  git commit -m "feat: add Director and Manager dashboard with INR spend charts"
  ```

### Task 14: Excel, CSV & ZIP Export (with Bill Files)

**Files:**
- Create: `src/lib/exports.ts`
- Create: `src/app/api/exports/route.ts`
- Create: `src/app/exports/page.tsx`
- Test: `tests/lib/exports.test.ts`

- [x] **Step 1: Write failing tests in `tests/lib/exports.test.ts`**
  Verify CSV escaping (commas/quotes/newlines in notes & vendor), INR formatted amounts, `billFileName` column populated when bill exists, and `.xlsx` buffer generation containing expected headers.

- [x] **Step 2: Run tests to verify failure**
  Run: `npx vitest run tests/lib/exports.test.ts` -> Expected: FAIL.

- [x] **Step 3: Implement `src/lib/exports.ts`, `GET /api/exports` (403 for Assistant), and `/exports`**
  Month picker or custom `from`–`to` range (filtered by `billDate`, `APPROVED` only), format toggle (`.xlsx` / `.csv`), and **"Include bill files (.zip)"** checkbox bundling the spreadsheet + `bills/` folder fetched from R2.

- [x] **Step 4: Run tests to verify pass & commit**
  Run: `npx vitest run tests/lib/exports.test.ts` -> Expected: PASS.
  ```bash
  git add src/lib/exports.ts src/app/api/exports src/app/exports tests/lib/exports.test.ts
  git commit -m "feat: add Excel, CSV, and ZIP expense exports with bill files"
  ```

### Task 15: PWA Manifest, Icons, Health Check & Final UI Audit

**Files:**
- Create: `src/app/manifest.ts`
- Create: `src/app/api/health/route.ts`
- Create: `public/icons/icon-192.png`, `public/icons/icon-512.png`, `public/sw.js` (or minimal Next.js PWA service worker)

- [x] **Step 1: Add PWA manifest (`display: "standalone"`, Granford theme_color & background_color), Granford-branded app icons, and `/api/health` endpoint for Railway**

- [x] **Step 2: Run full test suite, type-check, and production build**
  Run: `npx vitest run && npx tsc --noEmit && npm run build` -> Expected: all pass with 0 errors.

- [x] **Step 3: Walk through `ui-ux-pro-max` Pre-Delivery Checklist**
  Check: 375px mobile + desktop layouts, touch targets ≥ 44px, `>= 4.5:1` contrast, no emojis as icons, consistent Phosphor strokes, safe-area insets, visible focus rings, `prefers-reduced-motion`.

- [x] **Step 4: Commit**
  ```bash
  git add .
  git commit -m "feat: add PWA manifest, Railway health check, and final UI polish"
  ```
