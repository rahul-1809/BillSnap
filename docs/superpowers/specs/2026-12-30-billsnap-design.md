# BillSnap — Design Spec

**Date:** 2026-12-30  
**Status:** Ready for user approval (builder check complete)  
**Source:** [idea.md](../../idea.md) + brainstorming decisions

---

## 1. Intent & Why

BillSnap is an internal, installable web app (PWA) for a single Indian company to record, review, and permanently track company expenses in Indian Rupees (INR). A user snaps or uploads a bill, the app extracts details with Google Gemini, the right reviewer verifies or corrects those details, and approved entries become read-only permanent records feeding a dashboard and downloadable reports.

---

## 2. Goals, Non-Goals, and Anti-Goals

### Goals
- Works seamlessly on Android, iPhone, and desktop browsers as an installable Next.js PWA.
- Frictionless bill capture for the director (sees only category suggestions and notes; extracted fields are still saved for the reviewer).
- Full field review and correction by reviewers before an entry becomes permanent.
- Clear, enforceable role boundaries (Director, Financial Manager, Financial Assistant).
- Complete audit trail of every edit, approval, send-back, rejection, and soft-deletion.
- Private bill file storage with time-limited access URLs.
- Low operating cost (~$5–$10/month hosting + storage, plus pay-per-use Gemini API).

### Non-Goals (Out of Scope for v1)
- Reimbursements or separating "personal" vs "company" expenses.
- Multiple companies or multiple directors (schema leaves room to add directors later).
- `.doc` / `.docx` file uploads or LibreOffice conversion.
- `Draft` status / saving unfinished bills.
- Invite emails or automated "Forgot password" emails.
- Automatic duplicate bill warnings, notifications, recurring rent/EMI entries, or director-as-backup-approver.
- Extra tax/project/bill-number fields (deferred).

### Anti-Goals
- Never let an assistant view the dashboard, exports, or other users' private bills beyond pending director bills they are reviewing.
- Never allow a silent overwrite when two reviewers act on the same director bill.
- Never hard-delete approved expense records or bill files from the database audit trail.
- Never block the director from submitting a bill just because AI extraction failed.

---

## 3. Constraints

- **Currency:** Indian Rupees (INR, stored cleanly as numeric/paise integer to avoid floating-point drift).
- **Roles:**
  - Exactly **1 Director** (initially; design avoids hardcoding a single-user column so more can be added later).
  - Exactly **1 Financial Manager** (enforced on invite/role assignment).
  - **1 or more Financial Assistants**.
- **Supported upload types (v1):** Images (`JPG`, `PNG`, `WebP`, `HEIC`) and `PDF` only. Max file size: 15 MB (builder's call; configurable).
- **Stack:**
  - Next.js (App Router, TypeScript) configured as a PWA
  - PostgreSQL on Railway
  - Hosting on Railway Hobby
  - Cloudflare R2 (private bucket) for bill files
  - Auth.js (Credentials email/password + Google OAuth, invite-only allowlist)
  - Google Gemini API (paid tier, `GEMINI_MODEL` env var defaulting to `gemini-3.5-flash-lite` or `gemini-3.1-flash-lite` based on active API ID)

---

## 4. Approaches Considered

| Approach | Summary | Trade-offs | Outcome |
|---|---|---|---|
| **Option 1: Single Next.js App Router monolith** | One Railway service handles UI, Server Actions/API routes, Auth.js, PostgreSQL ORM, R2 signed URLs, and synchronous Gemini extraction during upload (with fallback on error). | Simplest to deploy, debug, and keep within ~$5–$10/mo. Upload waits ~1–3s for Gemini suggestions, which fits the director's UX since they immediately pick a category. | **Selected** |
| **Option 2: Next.js + background queue/worker** | Uploads return immediately and a separate worker (Redis/BullMQ or pg-boss) runs Gemini extraction asynchronously, updating the UI via polling. | Non-blocking for bulk uploads, but adds queue infrastructure, extra cost, and polling UX complexity for a single-company team. | Rejected |

**Why Option 1:** Keeps infrastructure minimal and cost low while giving the director immediate category suggestions after uploading a bill.

---

## 5. Users, Roles & Permissions

| Capability | Director | Financial Manager | Financial Assistant |
|---|---|---|---|
| Submit own bill (with photo/PDF) | Yes (sees only category suggestions + notes) | Yes (sees & edits all fields; auto-approved) | Yes (sees & edits all fields; `Pending` for manager) |
| Submit own no-bill expense | Yes (amount, category, notes) | Yes (all fields + no-bill reason; auto-approved) | Yes (all fields + no-bill reason; `Pending` for manager) |
| View own bill statuses & fix `Sent back` bills | Yes | Yes | Yes |
| View full company ledger (`APPROVED` bills) | Yes (read-only) | Yes (all statuses incl. `REJECTED`/`DELETED` + audit log) | No |
| Review Director's `Pending` bills | No | Yes (first reviewer wins) | Yes (first reviewer wins) |
| View bills they already reviewed | N/A | Yes (via full ledger) | Yes (read-only) |
| Review Assistant's `Pending` bills | No | Yes | No |
| Edit fields while reviewing a `Pending` bill | No | Yes | Yes (Director's bills only) |
| Approve / Send back / Reject permanently | No | Yes | Yes (Director's bills only) |
| Edit an `Approved` record | No | No (read-only) | No |
| Soft-delete an `Approved` record (with reason) | No | Yes | No |
| View Dashboard (spend totals, trends, pending count) | Yes | Yes | No |
| Export Excel/CSV (optional `.zip` with bill files) | Yes | Yes | No |
| Manage invited users & reset passwords | No | Yes | No |

---

## 6. Auth & Invite Flow (Decided)

- **Invite-only allowlist:** No public signup. No email-sending service in v1.
- The **Financial Manager** manages users in an in-app **Users** screen (add email + role + name, deactivate user, reset password).
- **Enforcing single Financial Manager:** Creating/inviting a second active `MANAGER` is blocked.
- **First manager bootstrap:** Seeded once via a CLI script/environment variables on initial deploy.
- **Google sign-in:** Succeeds only if the Google account's email matches an active invited user record; links the OAuth account automatically.
- **Email & password:** On first login for an invited user with no password set yet, the user enters their invited email and sets their own password (or uses a one-time setup token shown to the manager when inviting/resetting — **builder's call:** a copyable one-time setup link/code prevents someone else from claiming an invited email before the real user logs in).
- **Password reset:** Manager generates a new one-time setup/reset link or temporary password from the Users screen and shares it out-of-band (e.g., WhatsApp).

---

## 7. Bill Workflows & State Machine

### Statuses (Decided)
`PENDING`, `APPROVED`, `SENT_BACK`, `REJECTED`, `DELETED` (no `DRAFT`).

### Transitions
- **Director submits (with bill):** `-> PENDING`
- **Director submits (no bill):** `-> PENDING`
- **Assistant submits (with or without bill):** `-> PENDING`
- **Manager submits own (with or without bill):** `-> APPROVED` directly
- **Reviewer approves `PENDING` bill (with optional edits):** `PENDING -> APPROVED`
- **Reviewer sends back `PENDING` bill (reason required):** `PENDING -> SENT_BACK`
- **Submitter edits and resubmits `SENT_BACK` bill:** `SENT_BACK -> PENDING`
- **Reviewer rejects `PENDING` bill (reason required):** `PENDING -> REJECTED` (closed)
- **Manager soft-deletes `APPROVED` bill (reason required):** `APPROVED -> DELETED` (hidden from dashboard/exports; retained in DB with actor, timestamp, reason)

### Approved Records Are Read-Only (Decided)
Approved records cannot be edited. If an approved bill has an error, the manager soft-deletes it with a reason and records the corrected bill.

### First Reviewer Wins (Concurrency)
When a manager or assistant acts on a Director's `PENDING` bill, the transition runs inside a database transaction with a conditional update (`WHERE id = $1 AND status = 'PENDING'`). If 0 rows are updated, the server returns a conflict error naming who already handled it: `"Already handled by [name]"`.

- **Required fields on approval:** `billDate`, `amountPaise > 0`, and `category` must be non-null when transitioning to `APPROVED` (reviewer approval or Manager self-submission). `vendorName` is optional (supports cash/auto-fare no-bill expenses).
- **No-bill reason field:** The Director explains why there is no bill inside the existing `notes` box (no extra field on their minimal form). Assistants and the Manager have a dedicated required `noBillReason` field.
- **`SENT_BACK` resubmissions:** Submitters can replace the bill photo/PDF on a `SENT_BACK` bill. The previous `fileKey` is preserved in `expense_audit_logs.changes` (no separate attachments table needed), and Gemini re-runs if a new file is uploaded. When the Director opens a `SENT_BACK` bill, they see the reviewer's send-back reason, category, notes, and file upload (not `billDate`/`vendorName`/`amountPaise`).

### Rejection & Send-Back Rules
- Reason is **always required** for `SENT_BACK`, `REJECTED`, and `DELETED`.
- Blurry/cropped photo or unclear notes -> `SENT_BACK`.
- Duplicate bill or non-company/invalid expense -> `REJECTED` permanently.
- Wrong extracted value (amount, date, vendor, category) -> reviewer corrects it and approves.

---

## 8. Bill Extraction (Gemini API)

- **Model:** Controlled by `GEMINI_MODEL` env var (starting with `gemini-3.5-flash-lite` or `gemini-3.1-flash-lite` as confirmed in Google AI Studio).
- **Cost & quality settings:**
  - Structured JSON output schema: `{ billDate: string | null, vendorName: string | null, totalAmountInr: number | null, suggestedCategories: string[], confidenceNote?: string }`.
  - Pass the current list of active shared categories in the prompt so suggestions stay consistent.
  - Keep reasoning/thinking disabled or minimal to avoid unnecessary output-token spend.
- **Image handling:** Accept `JPG`, `PNG`, `WebP`, `HEIC`, and `PDF`. If a `HEIC` image isn't accepted directly by the active Gemini endpoint or browser preview, convert it server-side or client-side to JPEG before sending/previewing (**builder's call**).
- **Director fallback (Decided):** If Gemini fails, times out, or returns nothing usable:
  - The director still sees the default/shared category list and notes box with a short message: *"Couldn't read this bill automatically — our team will fill in the details."*
  - Submission is allowed (`PENDING`), and the reviewer enters the fields or sends it back if the photo is unreadable.
- **Data storage:** Raw AI-extracted values are stored on the bill record (`aiExtractedDate`, `aiExtractedVendor`, `aiExtractedAmountPaise`, `aiSuggestedCategories`, `aiStatus`) separate from the final/reviewed fields so we always know what AI read vs. what a human corrected.

---

## 9. Categories (Decided)

- **Initial seed categories:** `Food`, `Travel`, `Transport`, `Rent`, `Entertainment`, `Vehicle maintenance`, `EMI`, `Other`.
- Users can pick from existing categories or type a new category name.
- **Auto-promotion rule:** When a bill using a newly typed category is **approved** (either by reviewer approval or manager's direct save), that category is inserted into the shared `categories` table (case-insensitive dedup) so it appears in future suggestions and in Gemini's prompt. Typos on unapproved/rejected bills do not pollute the shared list.

---

## 10. Data Model (Conceptual)

Exact ORM (Drizzle or Prisma) is left to the builder. Core tables:

- **`users`**: `id`, `name`, `email` (unique, lowercase), `role` (`DIRECTOR` | `MANAGER` | `ASSISTANT`), `passwordHash` (nullable for Google-only or pending setup), `setupTokenHash` (nullable, expiring), `googleId` (nullable), `isActive`, `createdAt`, `updatedAt`.
- **`categories`**: `id`, `name` (unique, case-insensitive normalized key), `isDefault`, `createdAt`.
- **`expenses`**:
  - `id`, `submittedById`, `reviewedById` (nullable), `deletedById` (nullable)
  - `status` (`PENDING` | `APPROVED` | `SENT_BACK` | `REJECTED` | `DELETED`)
  - `hasBill` (boolean), `noBillReason` (nullable text)
  - Final/current fields: `billDate` (date, nullable for director pending until reviewed), `vendorName` (nullable text), `amountPaise` (bigint/integer, nullable only if unreadable director bill before review), `category` (text), `notes` (text)
  - AI fields: `aiStatus` (`SUCCESS` | `FAILED` | `SKIPPED`), `aiBillDate`, `aiVendorName`, `aiAmountPaise`, `aiSuggestedCategories` (jsonb), `aiError` (nullable text)
  - File fields (nullable if `hasBill = false`): `fileKey` (R2 object key), `fileName`, `fileMimeType`, `fileSizeBytes`
  - Decision fields: `decisionReason` (nullable text — used for send-back/reject/delete), `submittedAt`, `reviewedAt`, `deletedAt`, `createdAt`, `updatedAt`
- **`expense_audit_logs`**:
  - `id`, `expenseId`, `actorId`, `action` (`SUBMITTED`, `RESUBMITTED`, `EDITED`, `APPROVED`, `SENT_BACK`, `REJECTED`, `DELETED`), `changes` (jsonb before/after diff), `reason` (nullable text), `createdAt`.

---

## 11. Dashboard & Exports

Accessible **only** to `DIRECTOR` and `MANAGER` (enforced server-side on every route/API).

- **Date basis (default):** Filtered by **`billDate`** (defaulting to today on no-bill entries until a reviewer edits it).
- **Dashboard metrics (approved records only, excluding `DELETED`):**
  - Total spend (INR) for selected period
  - Monthly trend chart
  - Spend by category breakdown
  - Count of **all** currently `PENDING` company bills (for both Director and Manager)
- **Ledger & history views:**
  - **Director:** Read-only list of all `APPROVED` company bills (including Manager and Assistant submissions) + their own submissions in all statuses.
  - **Manager:** Full **All Expenses / Ledger** screen covering `PENDING`, `APPROVED`, `SENT_BACK`, `REJECTED`, and `DELETED` records, with audit log history and soft-delete action on `APPROVED` records.
  - **Assistant:** Their own submitted bills, `PENDING` Director bills awaiting review, and read-only access to Director bills they already reviewed.
- **Exports:**
  - Month picker or custom date range (`from` – `to`)
  - Format: Excel (`.xlsx`) or CSV (`.csv`)
  - Optional checkbox: **Include bill files** -> bundles the spreadsheet + a `bills/` folder inside a `.zip` archive, with filenames referenced directly in a column of the spreadsheet.

---

## 12. Security, Storage & Backups

- **Private R2 bucket:** No public bucket access. Uploads use short-lived server-generated keys; viewing/downloading bills goes through authenticated API routes or short-lived presigned URLs after verifying the caller's role and access to that specific expense.
- **Authorization on every server call:** Assistants receive 403 on dashboard, export, user management, and other assistants' bills; only Manager can delete approved records.
- **Backups:**
  - Enable automated PostgreSQL backups on Railway before entering real data and test a restore.
  - Regularly copy the Cloudflare R2 bucket to a secondary backup destination (database backups do not include bill files).

---

## 13. Build Order

1. Project scaffold, database schema, Auth.js (invite-only Google + Credentials), role guards, and Manager's Users screen.
2. Cloudflare R2 private upload/view, manual & no-bill entry forms (role-specific views for Director vs Assistant/Manager).
3. Gemini API extraction integration, prompt with shared categories, and graceful director fallback.
4. Review queue, field editing, approve/send-back/reject with required reasons, atomic "first reviewer wins", audit log, category auto-promotion, and manager soft-delete.
5. Dashboard (Director & Manager only), Excel/CSV export, `.zip` export with bill files, and PWA manifest/installability polish.

---

## 14. Left to the Builder

- **ORM choice:** Drizzle ORM or Prisma (both work great with Next.js + PostgreSQL on Railway).
- **UI component library:** Tailwind CSS with clean mobile-first components (e.g., shadcn/ui or lightweight equivalents).
- **HEIC handling:** Whether to convert HEIC→JPEG on upload (e.g., `heic-convert` / `sharp`) so all browsers can preview iPhone photos cleanly.
- **Excel/ZIP libraries:** Standard Node libraries (e.g., `exceljs` for `.xlsx`, `archiver` or `jszip` for `.zip`).
- **One-time setup link/code:** Exact format/expiry (e.g., 7 days) for invited email/password users to set or reset their password without exposing accounts to unauthorized first-login claims.
