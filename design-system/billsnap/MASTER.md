# BillSnap Design System — Granford Hospitality Master

> **Source of Truth:** Extracted directly from `https://granfordhospitality.com/` (`assets/css/style.css` & `assets/img/granford-resort-logo.svg`) and merged with `ui-ux-pro-max` UX/accessibility/mobile-PWA rules.
> **Rule:** Every UI screen and component must consume these semantic CSS custom properties. Do not use ad-hoc hardcoded hex values inside components.

## 1. Brand Identity
- **Company:** Granford Hospitality / Granford Resorts
- **Logo asset:** `/brand/granford-logo.svg` (keep proportions intact, clear space around mark; never recolor)
- **Aesthetic:** Refined luxury hospitality meets Swiss-clean financial precision — warm ivory/stone surfaces, deep obsidian `#1B1B1B` typography, antique gold `#AA8453` accents, and the logo's deep teal (`#09515E` → `#148587`) for data/trust signals.
- **Avoid:** Playful cartoon styles, neon/AI purple-pink gradients, emojis as structural icons.

## 2. Color Tokens (CSS Custom Properties)

| Token | Hex | Source / Role | Contrast Note |
|---|---|---|---|
| `--color-background` | `#F7F7F5` | Granford `--gray` (warm stone app canvas) | Base surface |
| `--color-surface` | `#FFFFFF` | Granford `--web-wash` (cards, modals, sheets) | Clean elevation |
| `--color-surface-muted` | `#F1F0EC` | Warm tint derived from `--gray` / `#E8E0D4` | Hover/table stripe |
| `--color-primary` | `#1B1B1B` | Granford `--primary` (obsidian CTA, nav ink, headings) | `17.2:1` on white |
| `--color-on-primary` | `#FFFFFF` | Text/icons on `--color-primary` | `17.2:1` |
| `--color-accent` | `#AA8453` | Granford `--accent` (champagne antique gold highlights) | Decorative, active underline, badge accent |
| `--color-accent-strong` | `#8A683C` | Darkened Granford gold for text/CTA with white ink | `>= 4.9:1` with `#FFFFFF` |
| `--color-teal` | `#09515E` | Granford logo gradient dark stop (primary chart/approved) | `>= 8.7:1` with `#FFFFFF` |
| `--color-teal-light` | `#148587` | Granford logo gradient light stop (secondary chart series) | Use with `#FFFFFF` for large text / icons |
| `--color-border` | `#EAEAEA` | Granford `--border` | Hairline dividers & card borders |
| `--color-border-strong` | `#D8D8D7` | Granford `--ternary` | Input outlines, focus fallback |
| `--color-text` | `#1B1B1B` | Primary text | `17.2:1` on `#FFFFFF` |
| `--color-text-muted` | `#575856` | Accessible darkened companion to site `--secondary` (`#7D7E7C`) | `>= 7.0:1` on `#FFFFFF` (use `#7D7E7C` only for large/decorative text) |
| `--color-success` | `#09515E` | Brand-aligned deep teal (`APPROVED`) | Always pair with icon + `"Approved"` label |
| `--color-success-bg` | `#E6F2F3` | Soft teal tint | For `APPROVED` badge background |
| `--color-warning` | `#8A683C` | Darkened gold (`PENDING` / `SENT_BACK`) | Always pair with icon + label |
| `--color-warning-bg` | `#F7F1E8` | Soft champagne tint | For `PENDING` / `SENT_BACK` badge background |
| `--color-danger` | `#B42318` | High-contrast muted crimson (`REJECTED` / `DELETED`) | `>= 6.2:1` on `#FFFFFF` |
| `--color-danger-bg` | `#FEF3F2` | Soft crimson tint | For `REJECTED` / `DELETED` badge background |
| `--color-ring` | `#09515E` | Visible keyboard focus ring | `2px solid` + `2px` offset |

## 3. Typography (`next/font/google`)
- **Heading Font (`--font-heading`):** `Libre Caslon Display`, serif (400) — page titles, KPI hero numerals only where display fits, brand wordmark.
- **Body & UI Font (`--font-body`):** `Poppins`, sans-serif (400, 500, 600, 700) — labels, tables, buttons, inputs, INR numbers (`tabular-nums`).
- **Base scale:** `16px` body (never below `14px` for readable table/meta text), clear hierarchy (`h1: 28–36px`, `h2: 22–26px`, `h3: 18px`).

## 4. Layout, Spacing & Elevation
- **Spacing rhythm:** `4px / 8px` grid (`--space-1: 4px`, `--space-2: 8px`, `--space-3: 12px`, `--space-4: 16px`, `--space-6: 24px`, `--space-8: 32px`).
- **Border radius:** Refined & architectural (`--radius-sm: 6px`, `--radius-md: 10px`, `--radius-lg: 14px`, `--radius-full: 9999px` for chips/badges).
- **Shadows:** Flat-border first (`1px solid var(--color-border)`), subtle elevation only for modals/sticky bars (`0 4px 20px rgba(27, 27, 27, 0.06)`).
- **Responsive breakpoints:** `375px` (small phone), `768px` (tablet), `1024px`, `1440px`.
- **Safe areas:** Apply `env(safe-area-inset-top)` / `env(safe-area-inset-bottom)` to fixed headers and mobile bottom navigation / sticky CTA bars.

## 5. Icons, Motion & Accessibility Rules (`ui-ux-pro-max`)
- **Icon library:** `@phosphor-icons/react` exclusively (no emojis as structural icons).
  - Consistent stroke weight (`regular` for inactive, `bold`/`fill` for active nav).
  - Decorative icons beside visible text: `aria-hidden="true"`.
  - Icon-only buttons: explicit `aria-label`.
- **Touch targets:** Minimum `44x44px` (iOS) / `48x48px` (Android) for all buttons, nav items, chips, and inputs.
- **Status indicators:** Never color-only. Always combine tinted background + high-contrast text + Phosphor icon.
- **Forms & validation:** Visible `<label>` on every field (never placeholder-only), inline field error linked via `aria-describedby`, `role="alert"` focusable error summary on multi-error form submit, password paste allowed.
- **Motion:** Subtle `150–250ms` transitions for hover/press/modals; respect `@media (prefers-reduced-motion: reduce)` globally.
- **Keyboard:** Logical focus order, visible `:focus-visible` ring, modals trap focus & close on `Escape`.
