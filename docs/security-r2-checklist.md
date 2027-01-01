# Cloudflare R2 Security Verification Checklist

BillSnap enforces private bill-file access in application code (`src/app/api/expenses/[id]/file/route.ts` + `src/lib/r2.ts`). Because Cloudflare R2 bucket settings live in the Cloudflare Dashboard rather than this repository, verify the following directly on the production bucket (`R2_BUCKET_NAME`):

1. **Public Access Disabled:**
   - Ensure the `r2.dev` public development URL is **Disabled**.
   - Ensure no unauthenticated custom domain is bound to the bucket.
2. **CORS Policy:**
   - All uploads go server-side through `POST /api/expenses/upload`, so no permissive browser CORS rules (`AllowedOrigins: ["*"]`) are needed. Leave CORS empty or restrict strictly to your production app origin.
3. **API Token Least Privilege:**
   - Scope `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY` strictly to **Object Read & Write** on the single BillSnap bucket (not account-wide Admin).
4. **Backups / Object Lifecycle:**
   - Enable periodic replication or backups of the R2 bucket independently of PostgreSQL backups (DB backups do not include bill files).
   - Configure an optional lifecycle rule or periodic cleanup job to prune abandoned uploads under `bills/` that are not referenced by any `expenses.file_key` row (e.g., users who closed `/submit` after uploading without submitting).
5. **Key Rotation:**
   - Rotate `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY` periodically (and immediately on suspected exposure). Rotate `AUTH_SECRET` (invalidates active sessions), `GEMINI_API_KEY`, and `HEALTHCHECK_TOKEN` via Railway environment variables and redeploy.
