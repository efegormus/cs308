---
version: alpha
name: Siesta
description: The design system of Siesta, the CS 308 online store. A light catalog UI under a dark header, on a pale gray page with white surfaces, one blue action color (#024ad8), Poppins for headings, buttons and the header, Open Sans for text and forms, and an unchanged dark theme. It adapts parts of an HP design analysis (docs/design/reference-hp-DESIGN.md) to the project's existing tokens; HP brand elements are not used. The React styles define the implemented values.

# Labels used in the comments below:
#   [HP]         taken from the HP reference as is
#   [Existing]      the project's current value, kept
#   [Adapted]  adapted: an HP idea fitted to the project, or a decided value that is new to the project
#   [Undecided]   not decided yet
# Color keys match the CSS custom properties without "--", except for the primary alias.
# Light theme values only. Dark values are in the Colors section.

colors:
  primary: "{colors.accent}"  # Design tool alias for the CSS accent token
  accent: "#024ad8"           # [HP] primary; primary button fill, active nav underline
  accent-hover: "#0e3191"     # [HP] primary-deep; pressed and hover fill (light theme), link hover
  accent-fg: "#ffffff"        # [Existing] text on accent
  bg: "#f6f7f9"               # [Existing] page background (HP cloud #f7f7f7)
  surface: "#ffffff"          # [Existing] cards, inputs
  fg: "#222222"               # [Existing] main text (HP ink #1a1a1a)
  muted: "#505966"            # [Existing] secondary text (HP graphite #636363 / charcoal #3d3d3d)
  line: "#dce0e6"             # [Existing] card borders, header bottom line (HP hairline #e8e8e8)
  field-line: "#6b7280"       # [Existing] input border
  link: "#174a8b"             # [Existing] links (HP uses primary)
  focus: "#b66d00"            # [Existing] focus ring
  danger: "#a32b12"           # [Existing] error border and field message (HP bloom-deep #b3262b)
  danger-bg: "#fdecea"        # [Existing] error banner background
  danger-fg: "#7a1f0d"        # [Existing] error banner text
  ok: "#1a7f37"               # [Existing] success fill
  ok-fg: "#1a7f37"            # [Adapted] new; success text such as "In stock" (dark #3fb950)
  header: "#0a0f17"           # [Adapted] dark nav bar in both themes (the dark theme's value)
  header-fg: "#ffffff"        # [Adapted] header text
  header-fg-soft: "#cfd5df"   # [Adapted] secondary header text, panel links
  header-hover: "rgba(255, 255, 255, 0.12)"  # [Adapted] hover fill and the panel's highlight pill
  header-panel: "#111826"     # [Adapted] new; categories panel, search field, open account menu
  header-line: "#2f3b50"      # [Adapted] new; header bottom line, Categories button and name pill edge
  header-accent: "#3b78f5"    # [Adapted] new; search focus, avatar, cart count, active lines in the header
  header-danger: "#ff8a73"    # [Adapted] new; "Sign out" in the account menu
  footer: "#1f2937"           # [Adapted] new; the old light --header value
  footer-fg: "#ffffff"        # [Adapted] new; the old light --header-fg value
  footer-fg-soft: "#e5e7eb"   # [Adapted] new; the old light --header-fg-soft value
  sale-bg: "#b3262b"          # [Adapted] new; HP bloom-deep as the discount badge fill
  sale-fg: "#ffffff"          # [Adapted] new; discount badge text
  star: "#c27c0e"             # [Adapted] new; gold of the rating stars and bars (dark #f5b82e)
  heart: "#c4283a"            # [Adapted] new; the saved wishlist heart (dark #ff7a8a)
  warn: "#9a6700"             # [Adapted] new; edge and tint of "Waiting for approval" (dark #e3b341)

typography:
  heading-lg:                 # [Adapted] page title (h1)
    fontFamily: Poppins
    fontSize: 32px
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: 0px
  heading-md:                 # [Adapted] section title (h2)
    fontFamily: Poppins
    fontSize: 24px
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: 0px
  heading-sm:                 # [Adapted] card and sub-section title (h3)
    fontFamily: Poppins
    fontSize: 20px
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: 0px
  body-md:                    # [Adapted] default text; line height [Existing]
    fontFamily: Open Sans
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: 0px
  body-sm:                    # [Adapted] secondary text, spec rows
    fontFamily: Open Sans
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: 0px
  label:                      # [Existing] form label, error banner
    fontFamily: Open Sans
    fontSize: 14px
    fontWeight: 600
    lineHeight: 1.5
    letterSpacing: 0px
  caption:                    # [Adapted] stock line, fine print
    fontFamily: Open Sans
    fontSize: 12px
    fontWeight: 600
    lineHeight: 1.5
    letterSpacing: 0px
  field-error:                # [Existing] 13px is outside the scale
    fontFamily: Open Sans
    fontSize: 13px
    fontWeight: 600
    lineHeight: 1.5
    letterSpacing: 0px
  logo:                       # [Existing]
    fontFamily: Poppins
    fontSize: 23px
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: 0px
  nav-link:                   # [Existing]
    fontFamily: Poppins
    fontSize: 16px
    fontWeight: 500
    lineHeight: 1.5
    letterSpacing: 0px
  button:                     # [Existing] weight and size; no uppercase, no tracking
    fontFamily: Poppins
    fontSize: 16px
    fontWeight: 500
    lineHeight: 1.2
    letterSpacing: 0px
  price:                      # [Adapted] 24px decided; weight [Existing]
    fontFamily: Poppins
    fontSize: 24px
    fontWeight: 500
    lineHeight: 1.2
    letterSpacing: 0px
  badge:                      # [Adapted] 14px bold; 600 is the heaviest loaded weight
    fontFamily: Open Sans
    fontSize: 14px
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: 0px

rounded:
  badge: 3px                  # [HP] sm; discount badge
  button: 10px                # [Adapted] shared rounded controls
  field: 10px                 # [Adapted] inputs, textarea and error banners
  tile: 12px                  # [Adapted] small surfaces and cart lines
  card: 16px                  # [Adapted] form and content cards
  panel: 18px                 # [Adapted] filters and panels
  product: 22px               # [Adapted] product card and detail surfaces
  full: 9999px                # [Existing] round arrow buttons

spacing:
  xxs: 4px                    # [Existing]
  label-gap: 6px              # [Existing] label to input
  xs: 8px                     # [Existing]
  sm: 12px                    # [Existing] spacing for cart lines
  md: 16px                    # [Existing] page side gutter, minimum
  field-gap: 18px             # [Existing] between form fields
  lg: 20px                    # [Existing] product grid gap, product card padding (1.25rem)
  xl: 24px                    # [Existing]
  xxl: 32px                   # [Existing] header side padding, gap between home rows
  form-card-y: 36px           # [Existing] form card padding top and bottom
  header-height: 72px         # [Adapted] header bar height
  header-height-compact: 56px # [Adapted] header bar while scrolling down
  touch-target: 44px          # [Adapted] minimum touch target
  form-max: 420px             # [Existing] form card max width
  catalog-max: 1200px         # [Existing] catalog main max width
  page-max: 1280px            # [Existing] header inner and home main max width

components:
  button-primary:             # [Adapted]
    backgroundColor: "{colors.accent}"
    textColor: "{colors.accent-fg}"
    typography: "{typography.button}"
    rounded: "{rounded.button}"
    padding: 0 20px
    height: 44px
  button-primary-hover:       # [Adapted] light theme; dark keeps accent, see Components
    backgroundColor: "{colors.accent-hover}"
    textColor: "{colors.accent-fg}"
  button-secondary:           # [Existing] the catalog's plain button
    backgroundColor: "{colors.surface}"
    textColor: "{colors.link}"
    typography: "{typography.button}"
    rounded: "{rounded.button}"
    padding: 0 16px
    height: 44px
  text-input:                 # [Existing]
    backgroundColor: "{colors.surface}"
    textColor: "{colors.fg}"
    typography: "{typography.body-md}"
    rounded: "{rounded.field}"
    padding: 0 12px
    height: 44px
  select:                     # [Existing] home sort dropdown
    backgroundColor: "{colors.surface}"
    textColor: "{colors.fg}"
    typography: "{typography.body-sm}"
    rounded: "{rounded.tile}"
    padding: 0 12px
    height: 40px
  error-banner:               # [Existing]
    backgroundColor: "{colors.danger-bg}"
    textColor: "{colors.danger-fg}"
    typography: "{typography.label}"
    rounded: "{rounded.field}"
    padding: 12px 14px
  field-error:                # [Existing]
    textColor: "{colors.danger}"
    typography: "{typography.field-error}"
  form-card:                  # [Existing]
    backgroundColor: "{colors.surface}"
    textColor: "{colors.fg}"
    rounded: "{rounded.card}"
    padding: 36px 32px
    width: 420px
  card-product:               # [Adapted] /products grid only
    backgroundColor: "{colors.surface}"
    textColor: "{colors.fg}"
    rounded: "{rounded.product}"
    padding: 20px
  card-product-title:         # [Adapted]
    textColor: "{colors.fg}"
    typography: "{typography.heading-sm}"
  card-product-spec:          # [Adapted]
    textColor: "{colors.muted}"
    typography: "{typography.body-sm}"
  card-product-price:         # [Adapted]
    textColor: "{colors.fg}"
    typography: "{typography.price}"
  stock-in:                   # [Adapted] ok-fg
    textColor: "{colors.ok-fg}"
    typography: "{typography.caption}"
  stock-out:                  # [Existing]
    textColor: "{colors.danger}"
    typography: "{typography.caption}"
  badge-sale:                 # [Adapted]
    backgroundColor: "{colors.sale-bg}"
    textColor: "{colors.sale-fg}"
    typography: "{typography.badge}"
    rounded: "{rounded.badge}"
    padding: 4px 8px
  nav-bar:                    # [Adapted] dark, one row, 56px while scrolling down
    backgroundColor: "{colors.header}"
    textColor: "{colors.header-fg}"
    typography: "{typography.nav-link}"
    padding: 0 32px
    height: 72px
  nav-logo:                   # [Existing]
    textColor: "{colors.header-fg}"
    typography: "{typography.logo}"
  nav-user-name:              # [Adapted] the name in the account pill
    textColor: "{colors.header-fg}"
    typography: "{typography.label}"
  nav-logout-hover:           # [Existing] a hovered account menu entry: the header-hover fill over header-panel
    backgroundColor: "{colors.header-panel}"
    textColor: "{colors.header-fg}"
  nav-signout:                # [Adapted] "Sign out" in the account menu
    backgroundColor: "{colors.header-panel}"
    textColor: "{colors.header-danger}"
    typography: "{typography.nav-link}"
  nav-divider:                # [Adapted] header bottom line, pill and button edges, menu divider
    backgroundColor: "{colors.header-line}"
  nav-highlight:              # [Adapted] hover fill and the categories panel's highlight pill
    backgroundColor: "{colors.header-hover}"
  nav-panel:                  # [Adapted] categories panel and account menu
    backgroundColor: "{colors.header-panel}"
    textColor: "{colors.header-fg-soft}"
    typography: "{typography.nav-link}"
  nav-avatar:                 # [Adapted] initials avatar, 34px circle
    backgroundColor: "{colors.header-accent}"
    textColor: "{colors.header}"
    typography: "{typography.caption}"
    rounded: "{rounded.full}"
    width: 34px
    height: 34px
  nav-link-active:            # [Adapted] plus a 2px header-accent underline
    textColor: "{colors.header-fg}"
    typography: "{typography.nav-link}"
  footer:                     # [Adapted]
    backgroundColor: "{colors.footer}"
    textColor: "{colors.footer-fg}"
    typography: "{typography.body-sm}"
    padding: 24px 16px
  footer-soft:                # [Adapted]
    backgroundColor: "{colors.footer}"
    textColor: "{colors.footer-fg-soft}"
    typography: "{typography.body-sm}"
  page:                       # [Existing]
    backgroundColor: "{colors.bg}"
    textColor: "{colors.fg}"
    typography: "{typography.body-md}"
  page-muted:                 # [Existing]
    backgroundColor: "{colors.bg}"
    textColor: "{colors.muted}"
    typography: "{typography.body-sm}"
  text-link:                  # [Existing]
    textColor: "{colors.link}"
  text-link-hover:            # [Existing]
    textColor: "{colors.accent-hover}"
  card-border:                # [Existing] 1px line on surface
    backgroundColor: "{colors.line}"
  field-border:               # [Existing] 1px field-line around inputs
    backgroundColor: "{colors.field-line}"
  focus-ring:                 # [Existing] 3px outline
    backgroundColor: "{colors.focus}"
  heading-page:               # [Adapted]
    textColor: "{colors.fg}"
    typography: "{typography.heading-lg}"
  heading-section:            # [Adapted]
    textColor: "{colors.fg}"
    typography: "{typography.heading-md}"
  success-fill:               # [Existing] login and register success
    backgroundColor: "{colors.ok}"
    textColor: "{colors.accent-fg}"
  rating-fill:                # [Adapted] gold of the stars and distribution bars (on line-colored ones)
    backgroundColor: "{colors.star}"
    textColor: "{colors.fg}"
  wishlist-heart-saved:       # [Adapted] the saved heart on the product page
    backgroundColor: "{colors.surface}"
    textColor: "{colors.heart}"
    rounded: "{rounded.button}"
    width: 44px
    height: 44px
  review-pending-edge:        # [Adapted] edge of "Waiting for approval" (the pill: 16% warn tint, fg text)
    backgroundColor: "{colors.warn}"
    textColor: "{colors.surface}"
    typography: "{typography.badge}"
    rounded: "{rounded.full}"
---

# Siesta design system

This is the design reference for the [React storefront](frontend/README.md). See the
[implementation notes](docs/design/README.md) for page behavior and [design-system.css](frontend/src/styles/design-system.css)
for the values applied by the application. The [responsive browser checks](scripts/verify_responsive_browser.py)
exercise the rendered layouts and report controls smaller than 44px.

The [original design research](docs/design/reference-hp-DESIGN.md) explains the inspiration behind the palette.

## Overview

Siesta uses a dark navigation bar, a light storefront and a blue primary action.
The [implementation guide](docs/design/README.md) maps store features to React components.
Keep the token names above aligned with [design-system.css](frontend/src/styles/design-system.css).

## Colors and typography

Use Poppins for headings, buttons and navigation and Open Sans for body text and form controls.
Set color, spacing, corners and font sizes through the shared CSS variables. Use the semantic stock,
error and discount colors for their stated purpose. Every status also needs a text label or icon.
The following contrast calculations describe the reference palette.

### Contrast

Measured with the WCAG 2 formula. Text needs at least 4.5:1, interface parts (borders that
identify a control, focus rings, indicators) at least 3:1.

Method: take each sRGB channel of the hex value as c = value / 255 and linearize it (c / 12.92
when c ≤ 0.04045, otherwise ((c + 0.055) / 1.055)^2.4). The relative luminance is
L = 0.2126 R + 0.7152 G + 0.0722 B, and the ratio is (L1 + 0.05) / (L2 + 0.05) with L1 the
lighter color. Ratios are rounded to two decimals. Example, dark `--ok-fg` `#3fb950` on dark
`--surface` `#18202c`: L = 0.3633 and 0.0141, so (0.3633 + 0.05) / (0.0141 + 0.05) = 6.45:1.

| Pair | Ratio | Need | Result |
| --- | --- | --- | --- |
| `#ffffff` on `--accent` `#024ad8` (button text) | 7.06:1 | 4.5 | Pass |
| `#ffffff` on `--accent-hover` `#0e3191` (pressed button) | 11.25:1 | 4.5 | Pass |
| `--accent` `#024ad8` on `--surface` `#ffffff` (active underline, text) | 7.06:1 | 3 / 4.5 | Pass |
| `--accent` `#024ad8` on `--bg` `#f6f7f9` | 6.59:1 | 4.5 | Pass |
| `--accent-hover` `#0e3191` on `--bg` `#f6f7f9` (link hover) | 10.49:1 | 4.5 | Pass |
| `--sale-fg` `#ffffff` on `--sale-bg` `#b3262b` (badge text) | 6.50:1 | 4.5 | Pass |
| `--sale-bg` `#b3262b` on `--bg` `#f6f7f9` (badge edge) | 6.07:1 | 3 | Pass |
| `--sale-bg` `#b3262b` on dark `--surface` `#18202c` (badge edge) | 2.52:1 | 3 | Below 3; text inside still 6.50:1 |
| `--header-fg` `#ffffff` on `--header` `#0a0f17` / `--header-panel` `#111826` | 19.20:1 / 17.76:1 | 4.5 | Pass |
| `--header-fg-soft` `#cfd5df` on `--header` / `--header-panel` | 13.02:1 / 12.04:1 | 4.5 | Pass |
| `--header-fg` on `--header-hover` over `--header-panel` (`#2e3440`, highlight pill, menu hover) | 12.49:1 | 4.5 | Pass |
| `--header-accent` `#3b78f5` on `--header` / `--header-panel` (focus edge, active lines) | 4.75:1 / 4.39:1 | 3 | Pass |
| `--header` `#0a0f17` on `--header-accent` `#3b78f5` (initials, cart count) | 4.75:1 | 4.5 | Pass; white would be 4.05:1, so the text is dark |
| `#ffffff` icon on `--header-accent` (search button) | 4.05:1 | 3 | Pass (icon only) |
| `--field-line` `#6b7280` / dark `#7b8799` on `--header` (search field edge; 3.67:1 / 4.88:1 against the field) | 3.97:1 / 5.27:1 | 3 | Pass |
| `--header-line` `#2f3b50` on `--header` | 1.70:1 | — | Decorative only: the Categories button and the pill are known by their text and icons |
| `--header-danger` `#ff8a73` on `--header-panel` / on the hover fill | 7.73:1 / 5.43:1 | 4.5 | Pass |
| `--focus` `#b66d00` / dark `#f0a64a` on `--header` | 4.73:1 / 9.38:1 | 3 | Pass |
| `--focus` `#b66d00` / dark `#f0a64a` on `--header-panel` | 4.38:1 / 8.68:1 | 3 | Pass |
| `--footer-fg` `#ffffff` on `--footer` `#1f2937` | 14.68:1 | 4.5 | Pass |
| `--footer-fg-soft` `#e5e7eb` on `--footer` `#1f2937` | 11.86:1 | 4.5 | Pass |
| `--focus` `#b66d00` on `--footer` `#1f2937` | 3.62:1 | 3 | Pass |
| Dark `--footer-fg` `#ffffff` on dark `--footer` `#0a0f17` | 19.20:1 | 4.5 | Pass |
| Dark `--footer-fg-soft` `#cfd5df` on `#0a0f17` | 13.02:1 | 4.5 | Pass |
| Dark `--focus` `#f0a64a` on `#0a0f17` | 9.38:1 | 3 | Pass |
| Dark `--accent` `#2d6bcf` on dark `--header` `#0a0f17` (active underline) | 3.76:1 | 3 | Pass |
| `#ffffff` on dark `--accent` `#2d6bcf` (button text) | 5.10:1 | 4.5 | Pass |
| `#ffffff` on dark `--accent-hover` `#4a84e0` | 3.70:1 | 4.5 | Fail, so never a button fill |
| `--focus` `#b66d00` on `--surface` `#ffffff` / `--bg` `#f6f7f9` | 4.06:1 / 3.78:1 | 3 | Pass |
| `--focus` `#b66d00` on `--accent` `#024ad8` | 1.74:1 | 3 | Fail without offset; keep the 2px offset |
| `--field-line` `#6b7280` on `--surface` `#ffffff` | 4.83:1 | 3 | Pass |
| `--fg` `#222222` on `--surface` / `--bg` | 15.91:1 / 14.84:1 | 4.5 | Pass |
| `--muted` `#505966` on `--surface` / `--bg` | 7.09:1 / 6.61:1 | 4.5 | Pass |
| `--link` `#174a8b` on `--surface` / `--bg` | 8.79:1 / 8.20:1 | 4.5 | Pass |
| `--danger` `#a32b12` on `--surface` / `--danger-bg` | 7.21:1 / 6.31:1 | 4.5 | Pass |
| `--danger-fg` `#7a1f0d` on `--danger-bg` `#fdecea` | 9.05:1 | 4.5 | Pass |
| `--ok` `#1a7f37` on `--surface`; `#ffffff` on `--ok` | 5.08:1 | 4.5 | Pass |
| `--ok-fg` `#1a7f37` on `--surface` `#ffffff` / `--bg` `#f6f7f9` (in-stock text) | 5.08:1 / 4.74:1 | 4.5 | Pass |
| Dark `--ok-fg` `#3fb950` on dark `--surface` `#18202c` / `--bg` `#0e131a` | 6.45:1 / 7.34:1 | 4.5 | Pass |
| Dark `--ok` `#238636` on dark `--surface` `#18202c` | 3.54:1 | 4.5 | Fail for text, so `--ok` stays a fill and text uses `--ok-fg` |
| Dark `--danger` `#ff8a73` on dark `--surface` `#18202c` (out-of-stock text) | 7.13:1 | 4.5 | Pass |
| Dark `--fg` `#e8ebf0` / `--muted` `#a4aebc` on dark `--surface` `#18202c` (card name, spec row) | 13.71:1 / 7.30:1 | 4.5 | Pass |
| Dark `--link` `#8db9ff` on dark `--surface` `#18202c` ("View cart") | 8.20:1 | 4.5 | Pass |
| Dark `--focus` `#f0a64a` on dark `--surface` `#18202c` | 8.00:1 | 3 | Pass |
| `--line` `#dce0e6` on `--surface` `#ffffff` | 1.33:1 | — | Decorative only; never the only edge of a control |

## Components

| Area | Rules |
| --- | --- |
| Header | Keep the logo, category menu, search and account actions accessible by keyboard. Return focus after closing menus. |
| Home page | Show the hero and shopping action before product data arrives. Follow with category cards, deals and popular products. |
| Product card | Show a clear price and stock label. Keep sold-out products discoverable and disable purchasing them. |
| Product page | Keep gallery selection visible, use a low-stock warning and preserve the previous list when going back. |
| Forms | Use persistent labels, field-specific errors and a visible focus indicator. Retain valid fields when validation fails. |
| Cart and checkout | Keep quantities and totals readable. Prevent duplicate submissions and show the next step after payment. |
| Wishlist | Show saved state on the heart button. Keep keyboard focus in the list after removal when possible. |
| Admin panel | Group actions by role and label preview counts. Keep tables readable on small screens and confirm irreversible actions. |
| Live chat | Announce state changes, preserve draft text on transient failures and restore focus after sending. |
| Modal and sheet | Name the dialog, keep focus inside and restore it to the opening control on close. |
| Toast | Use a live region. Keep actionable errors next to the relevant control. |

## Motion and reduced motion [Existing]

- One curve for entrances: `cubic-bezier(0.22, 1, 0.36, 1)`. Keyframes are prefixed with the page
  (`auth-`, `home-`), because they cannot be scoped.
- Login and register: masked reveal-up, shake on an invalid field, button spotlight, spinner, and
  the success fill. See [form styles](frontend/src/styles/auth.css).
- Home sections use [storefront styles](frontend/src/styles/home.css).
- Admin panel: section content enters 8px from above (220ms), KPI cards rise one after another
  (220ms, 80ms apart) and count from 0 (700ms, easeOutCubic), skeleton rows shimmer (1.2s), and the
  review approval runs 200ms (button to circle), 120ms + 250ms (tick), 800ms (hold) and 250ms (close).
  The values live in `frontend/src/lib/motion.js`; keyframes start with `admin-`.
- Sales manager screens: the chart draws in from the left, a clip widening over 1.1s on
  `cubic-bezier(0.85, 0, 0.15, 1)`, again when the period changes. The crosshair, dots, tooltip and numbers
  glide to another day in 260ms (easeOutCubic, from where they are), and a changed tooltip number rolls up
  8px (220ms). Axis labels near the date pill fade (200ms). Overview cards lift 2px on hover (200ms). The side
  sheet slides in 24px (240ms). The values live in `frontend/src/lib/motion.js`.
- Modal and Toast: the panel and a new toast rise 8px and fade in (200ms, the entrance curve); the
  veil fades in (200ms). Closing has no animation. Keyframes start with `ui-`.
- Customer profile: the login and register motion (masked reveal of the title, text, note, every field
  and the button; shake; spotlight; spinner; the 0.95s `--ok` fill and the check), plus the two cards rising 24px
  in 0.85s on the same curve, 140ms apart (`profile-card-in`). After a save the check and "Saved" stay about 1.8s,
  then the button reads "Save changes" again.
- Header: the tokens `--ease-standard` `cubic-bezier(0.4, 0, 0.2, 1)`, `--dur-fast` 200ms and
  `--dur-base` 320ms (`design-system.css`) drive every header transition; the header's own steps are custom
  properties on `.site-header` in `site-header.css`. Bar height 240ms; Categories chevron 200ms; panel reveal
  (`clip-path`) 260ms; scrim fade 240ms; highlight pill `top` 240ms; panel links 8px up and a fade, 240ms, 35ms
  apart; link hover 4px, 200ms; featured card rise and image zoom 320ms; search focus ring 200ms; typing hint
  65ms / 1.5s / 28ms with a 1s caret blink; name pill width 320ms and name 240ms after 80ms; account menu reveal
  200ms and its entries 220ms, 50ms apart from 60ms. Keyframes start with `site-header-`.
- Product page: flights to the header 800ms (heart) and 850ms (48px picture to the cart), x ease-in
  `cubic-bezier(0.55, 0, 1, 0.45)` and y ease-out `cubic-bezier(0, 0.55, 0.45, 1)`; the bubble bump on landing; the
  guest note's 3.6s life with a 900ms fade; the quantity slide 180ms and button press 120ms; rating bars 700ms, 70ms
  apart; review cards 260ms, 40ms apart; the chosen star's bounce 300ms. The values live in
  `frontend/src/lib/product-motion.js` and reach CSS as custom properties on `.product-detail`; keyframes start with
  `product-` and `reviews-`.
- Product card: the card's heart and Add to cart use the product page's flights and note. Card to product
  page: a view transition under `html.product-transition` (`styles/product-transition.css`): the picture's group
  650ms `cubic-bezier(.65, 0, .35, 1)`, the old page fading out in 300ms and the new one in, then the page's items
  rising 16px in 420ms (`cubic-bezier(0.22, 1, 0.36, 1)`), 380ms after it is drawn and 90ms apart. The numbers live in
  `PRODUCT_TRANSITION` (`frontend/src/lib/product-transition.js`); a test keeps the CSS equal to them.
- No animation library.
- `prefers-reduced-motion: reduce` turns these off and shows the final state at once. The reveal
  masks must come off in that mode too, or they clip the focus ring. On the home page side cards
  scale instead of turning and the VIEW circle sits on the pointer. In the admin panel KPI values
  show their final value at once and an approved review's tick and green show at once; the row still
  waits 800ms, then goes without a fade. The sales chart appears whole, the hover jumps to the day, cards do
  not lift and the side sheet appears without the slide. On the profile page the cards do not rise, and after a save
  the check and "Saved" show at once without the fill. A Modal and a toast appear at once, without the rise
  or the fade. In the header no animation or transition runs at all: the bar, panel, scrim, pill and menu
  change at once, and the search shows one hint term without the typing or the caret. On the product page nothing
  flies, the quantity changes without sliding, the bars and review cards are there at once, the stars do not bounce,
  and the guest note leaves after its 3.6s without fading. The product card's heart and Add to cart fly nothing, its
  note leaves without fading, and a card's link moves to the product page without the view transition or the rising
  items.

## Accessibility patterns [Existing]

- Every input has a `<label>`. Errors use `aria-invalid` and `aria-describedby`, and the first
  invalid field gets focus.
- Every focusable element shows a 3px `--focus` outline with a 2px to 4px offset.
- Status messages use `role="status"`, errors `role="alert"`.
- The current page's nav link has `aria-current="page"`.
- The header's Categories button and name pill follow the disclosure pattern: `aria-expanded` and
  `aria-controls`, opened by Enter, Space or Down arrow, closed by Escape, which returns the focus to the
  button.
- Every page has a "Skip to content" link (`Layout.jsx`) that appears on focus.
- Images have `alt` text; a missing image shows a text placeholder.
- Text contrast is at least 4.5:1 and control contrast at least 3:1 (see Contrast).
- Touch targets are at least 44px.
- No sideways scroll at 375px.

## Responsive checks

Check the layout at 375, 768, 1024 and 1280 px. Aim for 44px touch targets.
Wide data tables scroll in their own container. The page itself must fit the viewport.
Use the [responsive browser test](scripts/verify_responsive_browser.py) and inspect the keyboard focus ring in each view.

## Maintaining the guide

Change tokens in the shared stylesheet and update the corresponding definitions here.
Check the affected screens and run `npx --yes @google/design.md lint DESIGN.md`.
Record implementation details in the [UI guide](docs/design/README.md) and keep the design reference focused on reusable rules.
