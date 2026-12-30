# Page Override: Dashboard (`/dashboard`)

Inherits all tokens from `MASTER.md`.

- **Audience:** Director & Financial Manager only (403 for Assistant).
- **KPI Cards:** Top row — 3 clean cards (`Total Spend`, `Approved Bills`, `Pending Company Bills`). Use `Poppins` `tabular-nums` for INR figures so columns align cleanly; optional subtle `2px` top border in `--color-accent` or `--color-teal`.
- **Charts (`recharts`):**
  - **Monthly Trend:** Line/Area or clean vertical Bar chart using `--color-teal` (`#09515E`) with `15–20%` fill opacity; solid stroke + clear axis labels.
  - **Category Breakdown:** Horizontal bar chart using harmonized Granford hues (`#09515E`, `#148587`, `#AA8453`, `#50483B`, `#8A683C`, `#1B1B1B`).
  - **A11y fallback:** Always render concise text values alongside bars or an accessible summary table for screen readers; never rely on hue alone.
- **Mobile (`375px`):** Stack KPI cards vertically (or 2-up compact + full-width total), ensure chart height `>= 220px` with no clipped labels.
