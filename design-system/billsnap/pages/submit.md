# Page Override: Submit Bill (`/submit`)

Inherits all tokens from `MASTER.md`.

- **Primary Flow (Mobile-first):** Large dashed upload/camera dropzone (`>= 120px` height) with Phosphor `Camera` / `UploadSimple` icons, supporting `JPG`, `PNG`, `WebP`, `HEIC`, `PDF` (up to `15 MB`).
- **Director Simplicity Mandate:** After upload, render **only** category suggestion chips + custom category input + notes box (and send-back reason banner if resubmitting). Never render `billDate`, `vendorName`, or `amountPaise` for the Director on bill uploads.
- **AI Extraction State:** Subtle inline shimmer/progress note (`"Reading bill details…"`), respecting `prefers-reduced-motion`. On failure, show warm neutral notice (not alarming red): `"Couldn't read this bill automatically — our team will fill in the details."` and keep Submit enabled.
- **Category Chips:** `min-height: 44px`, `nowrap`, wrapping cleanly onto multiple rows; selected chip uses `--color-primary` background + `#FFFFFF` text + `Check` icon.
- **Sticky Bottom Submit Bar:** On mobile, pin primary Submit button to bottom with `padding-bottom: max(16px, env(safe-area-inset-bottom))`.
