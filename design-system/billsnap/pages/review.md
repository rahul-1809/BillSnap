# Page Override: Review & Bill Detail (`/review`, `/bills/[id]`)

Inherits all tokens from `MASTER.md`.

- **Desktop Split Layout (`>= 1024px`):** Left column (`50%`) sticky private bill image/PDF preview with zoom/open-in-tab button; Right column (`50%`) editable fields (for `PENDING` reviewer) or read-only details (for `APPROVED`/`REJECTED`/`DELETED`), decision actions, and audit log timeline.
- **Mobile Stacked Layout (`< 1024px`):** Bill preview at top (collapsible or `max-height: 360px` with full-screen tap link), fields below, sticky bottom decision bar respecting safe-area insets.
- **Action Hierarchy:**
  - Primary: **Approve** (`--color-success` / `#09515E` fill, `#FFFFFF` ink)
  - Secondary: **Send back** (outlined `--color-warning` / `#8A683C`)
  - Destructive: **Reject permanently** / **Delete record** (outlined `--color-danger` / `#B42318`, opens confirmation modal requiring non-empty reason)
- **Concurrency Conflict Banner:** If another reviewer already acted, display `role="alert"` banner with `"Already handled by [name]"` and disable action buttons.
