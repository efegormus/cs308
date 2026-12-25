---
version: alpha
name: Siesta
description: The design system of Siesta, the CS 308 online store. A light catalog UI under a dark header, on a pale gray page with white surfaces, one blue action color (#024ad8), Poppins for headings, buttons and the header, Open Sans for text and forms, and an unchanged dark theme. It adapts parts of an HP design analysis (docs/design/reference-hp-DESIGN.md) to the project's existing tokens; HP brand elements are not used. This file is the target. The code does not fully match it yet; see "Migration status".

# Labels used in the comments below:
#   [HP]         taken from the HP reference as is
#   [Proje]      the project's current value, kept
#   [Uyarlandı]  adapted: an HP idea fitted to the project, or a decided value that is new to the project
#   [Belirsiz]   not decided yet
# Every color key is the name of the CSS custom property without "--" (accent -> --accent).
# Light theme values only. Dark values are in the Colors section.

colors:
  accent: "#024ad8"           # [HP] primary; primary button fill, active nav underline
  accent-hover: "#0e3191"     # [HP] primary-deep; pressed and hover fill (light theme), link hover
  accent-fg: "#ffffff"        # [Proje] text on accent
  bg: "#f6f7f9"               # [Proje] page background (HP cloud #f7f7f7)
  surface: "#ffffff"          # [Proje] cards, inputs
  fg: "#222222"               # [Proje] main text (HP ink #1a1a1a)
  muted: "#505966"            # [Proje] secondary text (HP graphite #636363 / charcoal #3d3d3d)
  line: "#dce0e6"             # [Proje] card borders, header bottom line (HP hairline #e8e8e8)
  field-line: "#6b7280"       # [Proje] input border
  link: "#174a8b"             # [Proje] links (HP uses primary)
  focus: "#b66d00"            # [Proje] focus ring
  danger: "#a32b12"           # [Proje] error border and field message (HP bloom-deep #b3262b)
  danger-bg: "#fdecea"        # [Proje] error banner background
  danger-fg: "#7a1f0d"        # [Proje] error banner text
  ok: "#1a7f37"               # [Proje] success fill
  ok-fg: "#1a7f37"            # [Uyarlandı] new; success text such as "In stock" (dark #3fb950)
  header: "#0a0f17"           # [Uyarlandı] dark nav bar in both themes since SCRUM-164 (the dark theme's value)
  header-fg: "#ffffff"        # [Uyarlandı] header text
  header-fg-soft: "#cfd5df"   # [Uyarlandı] secondary header text, panel links
  header-hover: "rgba(255, 255, 255, 0.12)"  # [Uyarlandı] hover fill and the panel's highlight pill
  header-panel: "#111826"     # [Uyarlandı] new; categories panel, search field, open account menu
  header-line: "#2f3b50"      # [Uyarlandı] new; header bottom line, Categories button and name pill edge
  header-accent: "#3b78f5"    # [Uyarlandı] new; search focus, avatar, cart count, active lines in the header
  header-danger: "#ff8a73"    # [Uyarlandı] new; "Sign out" in the account menu
  footer: "#1f2937"           # [Uyarlandı] new; the old light --header value
  footer-fg: "#ffffff"        # [Uyarlandı] new; the old light --header-fg value
  footer-fg-soft: "#e5e7eb"   # [Uyarlandı] new; the old light --header-fg-soft value
  sale-bg: "#b3262b"          # [Uyarlandı] new; HP bloom-deep as the discount badge fill
  sale-fg: "#ffffff"          # [Uyarlandı] new; discount badge text
  star: "#c27c0e"             # [Uyarlandı] new (SCRUM-185); gold of the rating stars and bars (dark #f5b82e)
  heart: "#c4283a"            # [Uyarlandı] new (SCRUM-185); the saved wishlist heart (dark #ff7a8a)
  warn: "#9a6700"             # [Uyarlandı] new (SCRUM-185); edge and tint of "Waiting for approval" (dark #e3b341)

typography:
  heading-lg:                 # [Uyarlandı] page title (h1)
    fontFamily: Poppins
    fontSize: 32px
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: 0
  heading-md:                 # [Uyarlandı] section title (h2)
    fontFamily: Poppins
    fontSize: 24px
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: 0
  heading-sm:                 # [Uyarlandı] card and sub-section title (h3)
    fontFamily: Poppins
    fontSize: 20px
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: 0
  body-md:                    # [Uyarlandı] default text; line height [Proje]
    fontFamily: Open Sans
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: 0
  body-sm:                    # [Uyarlandı] secondary text, spec rows
    fontFamily: Open Sans
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: 0
  label:                      # [Proje] form label, error banner
    fontFamily: Open Sans
    fontSize: 14px
    fontWeight: 600
    lineHeight: 1.5
    letterSpacing: 0
  caption:                    # [Uyarlandı] stock line, fine print
    fontFamily: Open Sans
    fontSize: 12px
    fontWeight: 600
    lineHeight: 1.5
    letterSpacing: 0
  field-error:                # [Proje] 13px is outside the scale, see Open questions
    fontFamily: Open Sans
    fontSize: 13px
    fontWeight: 600
    lineHeight: 1.5
    letterSpacing: 0
  logo:                       # [Proje]
    fontFamily: Poppins
    fontSize: 23px
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: 0
  nav-link:                   # [Proje]
    fontFamily: Poppins
    fontSize: 16px
    fontWeight: 500
    lineHeight: 1.5
    letterSpacing: 0
  button:                     # [Proje] weight and size; no uppercase, no tracking
    fontFamily: Poppins
    fontSize: 16px
    fontWeight: 500
    lineHeight: 1.2
    letterSpacing: 0
  price:                      # [Uyarlandı] 24px decided; weight [Proje] (coverflow price)
    fontFamily: Poppins
    fontSize: 24px
    fontWeight: 500
    lineHeight: 1.2
    letterSpacing: 0
  badge:                      # [Uyarlandı] 14px bold; 600 is the heaviest loaded weight
    fontFamily: Open Sans
    fontSize: 14px
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: 0

rounded:
  badge: 3px                  # [HP] sm; discount badge
  button: 10px                # [Uyarlandı] shared rounded controls
  field: 10px                 # [Uyarlandı] inputs, textarea and error banners
  tile: 12px                  # [Uyarlandı] small surfaces and cart lines
  card: 16px                  # [Uyarlandı] form and content cards
  panel: 18px                 # [Uyarlandı] filters and panels
  product: 22px               # [Uyarlandı] product card and detail surfaces
  full: 9999px                # [Proje] round arrow buttons

spacing:
  xxs: 4px                    # [Proje]
  label-gap: 6px              # [Proje] label to input
  xs: 8px                     # [Proje]
  sm: 12px                    # [Proje] gap between cards in a coverflow and cart lines
  md: 16px                    # [Proje] page side gutter, minimum
  field-gap: 18px             # [Proje] between form fields
  lg: 20px                    # [Proje] product grid gap, product card padding (1.25rem)
  xl: 24px                    # [Proje]
  xxl: 32px                   # [Proje] header side padding, gap between home rows
  form-card-y: 36px           # [Proje] form card padding top and bottom
  header-height: 72px         # [Uyarlandı] header bar height (SCRUM-164)
  header-height-compact: 56px # [Uyarlandı] header bar while scrolling down
  touch-target: 44px          # [Uyarlandı] minimum touch target
  form-max: 420px             # [Proje] form card max width
  catalog-max: 1200px         # [Proje] catalog main max width
  page-max: 1280px            # [Proje] header inner and home main max width

components:
  button-primary:             # [Uyarlandı]
    backgroundColor: "{colors.accent}"
    textColor: "{colors.accent-fg}"
    typography: "{typography.button}"
    rounded: "{rounded.button}"
    padding: 0 20px
    height: 44px
  button-primary-hover:       # [Uyarlandı] light theme; dark keeps accent, see Components
    backgroundColor: "{colors.accent-hover}"
    textColor: "{colors.accent-fg}"
  button-secondary:           # [Proje] the catalog's plain button
    backgroundColor: "{colors.surface}"
    textColor: "{colors.link}"
    typography: "{typography.button}"
    rounded: "{rounded.button}"
    padding: 0 16px
    height: 44px
  text-input:                 # [Proje]
    backgroundColor: "{colors.surface}"
    textColor: "{colors.fg}"
    typography: "{typography.body-md}"
    rounded: "{rounded.field}"
    padding: 0 12px
    height: 44px
  select:                     # [Proje] home sort dropdown
    backgroundColor: "{colors.surface}"
    textColor: "{colors.fg}"
    typography: "{typography.body-sm}"
    rounded: "{rounded.tile}"
    padding: 0 12px
    height: 40px
  error-banner:               # [Proje]
    backgroundColor: "{colors.danger-bg}"
    textColor: "{colors.danger-fg}"
    typography: "{typography.label}"
    rounded: "{rounded.field}"
    padding: 12px 14px
  field-error:                # [Proje]
    textColor: "{colors.danger}"
    typography: "{typography.field-error}"
  form-card:                  # [Proje]
    backgroundColor: "{colors.surface}"
    textColor: "{colors.fg}"
    rounded: "{rounded.card}"
    padding: 36px 32px
    width: 420px
  card-product:               # [Uyarlandı] /products grid only
    backgroundColor: "{colors.surface}"
    textColor: "{colors.fg}"
    rounded: "{rounded.product}"
    padding: 20px
  card-product-title:         # [Uyarlandı]
    textColor: "{colors.fg}"
    typography: "{typography.heading-sm}"
  card-product-spec:          # [Uyarlandı]
    textColor: "{colors.muted}"
    typography: "{typography.body-sm}"
  card-product-price:         # [Uyarlandı]
    textColor: "{colors.fg}"
    typography: "{typography.price}"
  stock-in:                   # [Uyarlandı] ok-fg since SCRUM-123
    textColor: "{colors.ok-fg}"
    typography: "{typography.caption}"
  stock-out:                  # [Proje]
    textColor: "{colors.danger}"
    typography: "{typography.caption}"
  badge-sale:                 # [Uyarlandı]
    backgroundColor: "{colors.sale-bg}"
    textColor: "{colors.sale-fg}"
    typography: "{typography.badge}"
    rounded: "{rounded.badge}"
    padding: 4px 8px
  nav-bar:                    # [Uyarlandı] SCRUM-164: dark, one row, 56px while scrolling down
    backgroundColor: "{colors.header}"
    textColor: "{colors.header-fg}"
    typography: "{typography.nav-link}"
    padding: 0 32px
    height: 72px
  nav-logo:                   # [Proje]
    textColor: "{colors.header-fg}"
    typography: "{typography.logo}"
  nav-user-name:              # [Uyarlandı] the name in the account pill (SCRUM-164)
    textColor: "{colors.header-fg}"
    typography: "{typography.label}"
  nav-logout-hover:           # [Proje] a hovered account menu entry: the header-hover fill over header-panel
    backgroundColor: "{colors.header-panel}"
    textColor: "{colors.header-fg}"
  nav-signout:                # [Uyarlandı] SCRUM-164 "Sign out" in the account menu
    backgroundColor: "{colors.header-panel}"
    textColor: "{colors.header-danger}"
    typography: "{typography.nav-link}"
  nav-divider:                # [Uyarlandı] SCRUM-164 header bottom line, pill and button edges, menu divider
    backgroundColor: "{colors.header-line}"
  nav-highlight:              # [Uyarlandı] SCRUM-164 hover fill and the categories panel's highlight pill
    backgroundColor: "{colors.header-hover}"
  nav-panel:                  # [Uyarlandı] SCRUM-164 categories panel and account menu
    backgroundColor: "{colors.header-panel}"
    textColor: "{colors.header-fg-soft}"
    typography: "{typography.nav-link}"
  nav-avatar:                 # [Uyarlandı] SCRUM-164 initials avatar, 34px circle
    backgroundColor: "{colors.header-accent}"
    textColor: "{colors.header}"
    typography: "{typography.caption}"
    rounded: "{rounded.full}"
    width: 34px
    height: 34px
  nav-link-active:            # [Uyarlandı] plus a 2px header-accent underline
    textColor: "{colors.header-fg}"
    typography: "{typography.nav-link}"
  footer:                     # [Uyarlandı]
    backgroundColor: "{colors.footer}"
    textColor: "{colors.footer-fg}"
    typography: "{typography.body-sm}"
    padding: 24px 16px
  footer-soft:                # [Uyarlandı]
    backgroundColor: "{colors.footer}"
    textColor: "{colors.footer-fg-soft}"
    typography: "{typography.body-sm}"
  page:                       # [Proje]
    backgroundColor: "{colors.bg}"
    textColor: "{colors.fg}"
    typography: "{typography.body-md}"
  page-muted:                 # [Proje]
    backgroundColor: "{colors.bg}"
    textColor: "{colors.muted}"
    typography: "{typography.body-sm}"
  text-link:                  # [Proje]
    textColor: "{colors.link}"
  text-link-hover:            # [Proje]
    textColor: "{colors.accent-hover}"
  card-border:                # [Proje] 1px line on surface
    backgroundColor: "{colors.line}"
  field-border:               # [Proje] 1px field-line around inputs
    backgroundColor: "{colors.field-line}"
  focus-ring:                 # [Proje] 3px outline
    backgroundColor: "{colors.focus}"
  heading-page:               # [Uyarlandı]
    textColor: "{colors.fg}"
    typography: "{typography.heading-lg}"
  heading-section:            # [Uyarlandı]
    textColor: "{colors.fg}"
    typography: "{typography.heading-md}"
  success-fill:               # [Proje] login and register success
    backgroundColor: "{colors.ok}"
    textColor: "{colors.accent-fg}"
  rating-fill:                # [Uyarlandı] SCRUM-185; gold of the stars and distribution bars (on line-colored ones)
    backgroundColor: "{colors.star}"
    textColor: "{colors.fg}"
  wishlist-heart-saved:       # [Uyarlandı] SCRUM-185; the saved heart on the product page
    backgroundColor: "{colors.surface}"
    textColor: "{colors.heart}"
    rounded: "{rounded.button}"
    width: 44px
    height: 44px
  review-pending-edge:        # [Uyarlandı] SCRUM-185; edge of "Waiting for approval" (the pill: 16% warn tint, fg text)
    backgroundColor: "{colors.warn}"
    textColor: "{colors.surface}"
    typography: "{typography.badge}"
    rounded: "{rounded.full}"
---

# Siesta design system

This file describes how the store should look. It is the target for the React frontend in
`frontend/`. It does not change any code: the "Migration status" table at the end lists every
place where the code still differs. `docs/ui-design.md` stays the record of what is built today,
including the home page coverflow, which this file does not change.

Every section and token carries a label:

| Label | Meaning |
| --- | --- |
| [HP] | Taken from the HP reference as it is |
| [Proje] | The project's current value, kept |
| [Uyarlandı] | An HP idea fitted to the project, or a decided value that is new to the project |
| [Belirsiz] | Not decided yet. Nothing is specified until the team decides |

The HP reference is [docs/design/reference-hp-DESIGN.md](docs/design/reference-hp-DESIGN.md), an
outside analysis of HP's site, copied unchanged. "Notes on the HP reference" below lists what
this project does not take from it and the mistakes in it.

## Overview [Uyarlandı]

A clean, light catalog. The page is pale gray (`--bg`), content sits on white surfaces
(`--surface`) with thin gray borders, and one blue (`--accent`, `#024ad8`) marks the main action
on a screen. Headings, buttons and the header use Poppins; text, labels and inputs use Open Sans.
Buttons are nearly square (4px corners) while product cards are soft (16px corners). Depth comes
from borders and one light shadow, not from heavy elevation.

- The header is a dark bar (SCRUM-164) with the Siesta wordmark, a Categories panel and the search. The footer is dark
  too.
- The home page keeps its coverflow rows exactly as they are [Proje].
- The `/products` grid uses the HP product card layout [Uyarlandı].
- The dark theme keeps every current dark token [Proje].
- There is no separate mobile design. The same layout wraps down to 375px.

## Colors

### Light theme

| Token | Value | Label | Use |
| --- | --- | --- | --- |
| `--accent` | `#024ad8` | [HP] | Primary button fill, active nav underline, coverflow arrow hover |
| `--accent-hover` | `#0e3191` | [HP] | Pressed and hover fill of the primary button, link hover |
| `--accent-fg` | `#ffffff` | [Proje] | Text on `--accent` and `--ok` |
| `--bg` | `#f6f7f9` | [Proje] | Page background |
| `--surface` | `#ffffff` | [Proje] | Cards, inputs, form card |
| `--fg` | `#222222` | [Proje] | Main text |
| `--muted` | `#505966` | [Proje] | Secondary text, spec rows, counts |
| `--line` | `#dce0e6` | [Proje] | Card borders |
| `--field-line` | `#6b7280` | [Proje] | Input, textarea and select border |
| `--link` | `#174a8b` | [Proje] | Links |
| `--focus` | `#b66d00` | [Proje] | Focus ring |
| `--danger` | `#a32b12` | [Proje] | Error border, field error, out-of-stock text |
| `--danger-bg` | `#fdecea` | [Proje] | Error banner background |
| `--danger-fg` | `#7a1f0d` | [Proje] | Error banner text |
| `--ok` | `#1a7f37` | [Proje] | Success fill |
| `--ok-fg` | `#1a7f37` (dark `#3fb950`) | Matches; in-stock text on the product list and product page, approved review status | `design-system.css`, `products.css`, `product-detail.css`, `reviews.css` |
| `--header` | `#0a0f17` | [Uyarlandı] | Header bar. Dark in both themes since SCRUM-164 (the dark theme's value) |
| `--header-fg` | `#ffffff` | [Uyarlandı] | Header text |
| `--header-fg-soft` | `#cfd5df` | [Uyarlandı] | Secondary header text, panel and menu links, search hint label |
| `--header-hover` | `rgba(255, 255, 255, 0.12)` | [Uyarlandı] | Hover fill in the header, the panel's highlight pill |
| `--header-panel` | `#111826` | [Uyarlandı] | New (SCRUM-164). Categories panel, search field, open account pill and menu |
| `--header-line` | `#2f3b50` | [Uyarlandı] | New. Header bottom line, Categories button and name pill edge, panel dividers |
| `--header-accent` | `#3b78f5` | [Uyarlandı] | New. Search focus edge, avatar, cart count, search button, active lines in the header |
| `--header-accent-ring` | `rgba(59, 120, 245, 0.28)` | [Uyarlandı] | New. The 3px ring around the focused search field, the logo's sun |
| `--header-danger` | `#ff8a73` | [Uyarlandı] | New. "Sign out" (the dark theme's `--danger`) |
| `--header-scrim` | `rgba(10, 15, 26, 0.5)` | [Uyarlandı] | New. The veil behind the categories panel, with `blur(4px)` |
| `--footer` | `#1f2937` | [Uyarlandı] | New. Footer background (the old light `--header`) |
| `--footer-fg` | `#ffffff` | [Uyarlandı] | New. Footer text and links |
| `--footer-fg-soft` | `#e5e7eb` | [Uyarlandı] | New. Footer secondary text |
| `--sale-bg` | `#b3262b` | [Uyarlandı] | New. Discount badge fill (HP bloom-deep) |
| `--sale-fg` | `#ffffff` | [Uyarlandı] | New. Discount badge text |
| `--star` | `#c27c0e` | [Uyarlandı] | New (SCRUM-185). Gold of the rating stars, the distribution bars and the chosen stars of the review form; 3.4:1 on `--surface`. The empty stars are `--line` (display) or `--field-line` (form) |
| `--heart` | `#c4283a` | [Uyarlandı] | New (SCRUM-185). The saved (filled) wishlist heart and its edge; 5.66:1 on `--surface` |
| `--warn` | `#9a6700` | [Uyarlandı] | New (SCRUM-185). Edge of the "Waiting for approval" pill, which has a 16% `--warn` tint and `--fg` text |
| `--chart-revenue` | `#2563eb` | [Uyarlandı] | New (SCRUM-172). Revenue drawn as its own line (the prototype's overlapping mode). The stacked chart draws revenue as the profit band's top edge in `--chart-profit`, so nothing uses this token yet |
| `--chart-cost` | `#dc5b5b` | [Uyarlandı] | New (SCRUM-172). The sales chart's cost band and line. Softer than `--danger`: a cost is not an error |
| `--chart-profit` | `#16a34a` | [Uyarlandı] | New (SCRUM-172). The sales chart's profit band, above the cost edge only |
| `--chart-fill-top` | `0.32` | [Uyarlandı] | New. Top opacity of a band's fade (to 0 at the bottom) |
| `--glow-corner` | `0.10` | [Uyarlandı] | New. Strength of the Net revenue card's corner glow (Overview only; see Elevation) |
| `--glow-halo` | `0.35` | [Uyarlandı] | New. Strength of the halo behind Overview icons and sparklines and of the hover shadow |

Non-color tokens that stay as they are [Proje]: `--shadow` `0 1px 3px rgba(31, 41, 55, 0.08)`,
`--btn-glow` `rgba(255, 255, 255, 0.28)`, `--ring-glow` `rgba(23, 74, 139, 0.22)`. `--ring-glow`
and the home page's `--halo` are tints of the old accent `#174a8b`; see Open questions.
`--backdrop` `rgba(31, 41, 55, 0.5)` [Uyarlandı] is new: the veil behind a Modal (see Modal).

### Dark theme [Proje]

The dark values stay as they are. They live in `frontend/src/styles/design-system.css` with every
other token (moved from `auth.css` in SCRUM-123). Since SCRUM-255 the light theme is the default on every
page, whatever the visitor's system setting; the dark values only apply under `[data-theme="dark"]`,
which nothing sets yet. Since SCRUM-164 the header
is dark in both themes: the light `--header`, `--header-fg`, `--header-fg-soft` and `--header-hover`
now hold the dark values below, and the new `--header-*` tokens have one value for both themes.

| Token | Dark value | Label |
| --- | --- | --- |
| `--bg` | `#0e131a` | [Proje] |
| `--surface` | `#18202c` | [Proje] |
| `--header` | `#0a0f17` | [Proje] |
| `--header-fg` | `#ffffff` | [Proje] |
| `--header-fg-soft` | `#cfd5df` | [Proje] |
| `--header-hover` | `rgba(255, 255, 255, 0.12)` | [Proje] |
| `--fg` | `#e8ebf0` | [Proje] |
| `--muted` | `#a4aebc` | [Proje] |
| `--line` | `#2a3445` | [Proje] |
| `--field-line` | `#7b8799` | [Proje] |
| `--accent` | `#2d6bcf` | [Proje] |
| `--accent-hover` | `#4a84e0` | [Proje] |
| `--accent-fg` | `#ffffff` | [Proje] |
| `--link` | `#8db9ff` | [Proje] |
| `--focus` | `#f0a64a` | [Proje] |
| `--danger` | `#ff8a73` | [Proje] |
| `--danger-bg` | `#3a1c17` | [Proje] |
| `--danger-fg` | `#ffd1c7` | [Proje] |
| `--ok` | `#238636` | [Proje] |
| `--ok-fg` | `#3fb950` | [Uyarlandı] New; the value of the home page's `--home-ok` |
| `--shadow` | `0 1px 3px rgba(0, 0, 0, 0.4)` | [Proje] |
| `--ring-glow` | `rgba(77, 132, 224, 0.35)` | [Proje] |
| `--backdrop` | `rgba(0, 0, 0, 0.7)` | [Uyarlandı] New; the Modal veil |
| `--footer` | `#0a0f17` | [Uyarlandı] New; today's dark `--header` |
| `--footer-fg` | `#ffffff` | [Uyarlandı] New |
| `--footer-fg-soft` | `#cfd5df` | [Uyarlandı] New |
| `--sale-bg`, `--sale-fg` | `#b3262b`, `#ffffff` | [Uyarlandı] New; same as light, see Open questions |
| `--star`, `--heart`, `--warn` | `#f5b82e`, `#ff7a8a`, `#e3b341` | [Uyarlandı] New (SCRUM-185); 9.19:1, 6.56:1 and 8.42:1 on `--surface` |
| `--chart-revenue`, `--chart-cost`, `--chart-profit` | `#6d8cff`, `#f47c7c`, `#3fb950` | [Uyarlandı] New (SCRUM-172) |
| `--chart-fill-top`, `--glow-corner`, `--glow-halo` | `0.42`, `0.18`, `0.55` | [Uyarlandı] New; stronger than light, where the glow would look washed out |

Never use `#024ad8` on a dark surface: it measures 2.64:1 on `--bg` `#0e131a`, 2.32:1 on
`--surface` `#18202c` and 2.72:1 on `--header` `#0a0f17` (2.46:1 on HP's `#1a1a1a`). The dark
theme keeps `#2d6bcf`.

The home page tokens on `.home-page` (`--home-ok`, `--card-shadow`, `--placeholder`,
`--placeholder-fg`, `--halo`, `--floor`, `--view-bg`, `--view-fg`) stay as `docs/ui-design.md`
lists them [Proje].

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

## Typography

### Fonts [Proje]

The fonts come from the Google Fonts link in `frontend/index.html`, which loads Poppins 500 and
600 and Open Sans 400 and 600. Use only those weights.

| Use | Font | Fallback | Weights |
| --- | --- | --- | --- |
| Headings, buttons, header, logo, prices | Poppins | Arial, sans-serif | 500, 600 |
| Text, labels, inputs, badges | Open Sans | Arial, sans-serif | 400, 600 |

HP's font (Forma DJR Micro) is not used. Manrope could be considered later as a single family;
nothing is planned.

### Scale [Uyarlandı]

| Token | Font | Size | Weight | Line height | Use |
| --- | --- | --- | --- | --- | --- |
| `heading-lg` | Poppins | 32px | 600 | 1.2 | Page title (`h1`) |
| `heading-md` | Poppins | 24px | 600 | 1.2 | Section title (`h2`) |
| `heading-sm` | Poppins | 20px | 600 | 1.2 | Card and sub-section title (`h3`) |
| `body-md` | Open Sans | 16px | 400 | 1.5 | Default text, input text |
| `body-sm` | Open Sans | 14px | 400 | 1.5 | Secondary text, spec rows, footer |
| `label` | Open Sans | 14px | 600 | 1.5 | Form label, error banner [Proje] |
| `caption` | Open Sans | 12px | 600 | 1.5 | Stock line, fine print |
| `field-error` | Open Sans | 13px | 600 | 1.5 | Field error message [Proje] |
| `logo` | Poppins | 23px | 600 | 1.2 | Header logo [Proje] |
| `nav-link` | Poppins | 16px | 500 | 1.5 | Header links [Proje] |
| `button` | Poppins | 16px | 500 | 1.2 | Button labels [Proje] |
| `price` | Poppins | 24px | 500 | 1.2 | Product card and detail price |
| `badge` | Open Sans | 14px | 600 | 1.2 | Discount badge |

- Headings: 32 / 24 / 20. Text: 16 / 14 / 12. Price: 24.
- A heading that runs over more than one line uses line height 1.2.
- Weights stay as the project uses them today: 600 for headings and the logo, 500 for links,
  buttons and prices, 400 for text, 600 for labels and emphasis.
- Button labels are never uppercase and have no letter spacing.
- The home coverflow keeps its own sizes (32px panel title, 18px row heading, 16px card name,
  18px card price, 15px text) [Proje].

## Layout

### Containers [Proje]

| Area | Max width | Padding |
| --- | --- | --- |
| Header inner, home `main` | 1280px | 32px sides in the header (16px up to 768px); at least 16px sides on the page |
| Catalog `main` | 1200px | 40px 24px (32px 16px up to 480px) |
| Purchase layout | 920px | `clamp(16px, 3vw, 32px)` in the card |
| Form card (login, register) | 420px | 36px 32px (28px 20px up to 480px) |

HP's 1366px container is not used.

### Spacing [Proje]

The project's spacing stays: 4, 6, 8, 12, 16, 18, 20, 24, 32 and 36px, as the tokens in the front
matter list them. Form fields sit 18px apart, with 6px from label to input. The product grid gap
and product card padding are 20px. Home rows are 32px apart. HP's 80px section gap is not used.

### Page frame [Proje]

Header, then `main` taking the remaining height, then the footer (`.app-shell` in `layout.css`).
Each page has a wrapper class, and its CSS starts every selector with it, because all CSS files
load at once.

## Elevation [Uyarlandı]

| Level | Treatment | Use | Label |
| --- | --- | --- | --- |
| 0, flat | No border, no shadow | Page background, header, footer | [Proje] |
| 1, outline | 1px `--line` border | Cart lines, order cards, coverflow cards, request states | [Proje] |
| 2, card | 1px `--line` border and `--shadow` `0 1px 3px rgba(31, 41, 55, 0.08)` | Form card, coverflow row | [Proje] |
| 2, product card | `0 2px 8px rgba(26, 26, 26, 0.08)` | `/products` product card | [HP] |
| 3, front card | `--card-shadow` `0 22px 44px rgba(31, 41, 55, 0.18)` | Coverflow front card | [Proje] |
| 3, menu | `--shadow-menu` `0 10px 28px rgba(31, 41, 55, 0.18)`; dark `0 10px 28px rgba(0, 0, 0, 0.55)` | Header account menu, categories panel, Modal, side sheet, Toast | [Uyarlandı] |
| Soft glow | Level 2 plus a colored hairline, corner glow and halo (below) | The sales manager's Overview only | [Uyarlandı] |

The product card shadow is the token `--shadow-product`. It has no dark value yet, so the dark
theme uses the same value; see Open questions. HP's modal level
(`0 8px 24px`) is not used: the Modal takes `--shadow-menu` over the `--backdrop` veil.

**The Overview exception (SCRUM-172).** "Depth comes from borders and one light shadow" holds everywhere except
the sales manager's Overview, the one dashboard screen. There, and only under `.admin-overview`, cards get a soft
glow in their own KPI color (`--kpi-c`): a 1px hairline of light along the top edge, a radial corner glow on the
Net revenue card (`--glow-corner`), a blurred halo behind the icon boxes and the sparklines (`--glow-halo`), and
on hover a 2px lift (`translate`) with a colored shadow under the card. The glow is decoration: no text sits on
it, and every number keeps its contrast against `--surface`. Other admin screens, Invoices, Pricing and Discounts
included, stay flat. Reduced motion keeps the glow and drops the lift.

## Shapes

| Token | Value | Use | Label |
| --- | --- | --- | --- |
| `rounded.badge` | 3px | Discount badge | [HP] |
| `rounded.button` | 4px | All buttons except the round arrows | [HP] |
| `rounded.field` | 6px | Text inputs, textarea, error banner | [Proje] |
| `rounded.tile` | 8px | Sort select, cart line, coverflow track | [Proje] |
| `rounded.card` | 10px | Form card, coverflow card | [Proje] |
| `rounded.panel` | 12px | Coverflow row | [Proje] |
| `rounded.product` | 16px | `/products` product card | [HP] |
| `rounded.full` | 9999px | Coverflow arrows | [Proje] |

Buttons stay nearly square, product cards stay soft. That split comes from HP.

## Components

### Buttons [Uyarlandı]

**Primary button.** Height 44px, 4px corners, `--accent` fill, `--accent-fg` text, Poppins 16px
500, no uppercase. Forms keep it full width.

- Hover and pressed in the light theme: fill `--accent-hover` (`#0e3191`).
- Hover and pressed in the dark theme: the fill stays `--accent` (`#2d6bcf`), because white on
  the dark `--accent-hover` is 3.70:1. Hover shows the current `--ring-glow` ring [Proje].
- Disabled: opacity 0.7 and the matching cursor [Proje].
- Unavailable (`unavailable`, such as "Out of stock"): `--line` fill and `--muted` text at full
  opacity, 5.35:1 light and 5.59:1 dark (open question 17) [Uyarlandı].
- Focus: 3px `--focus` outline with a 2px offset [Proje].
- Loading and success follow `docs/ui-design.md` (spinner, then the `--ok` fill and a check)
  [Proje].

**Secondary button.** Height 44px, 4px corners, `--surface` fill, `--link` text [Proje colors].
Its edge is 1px `--field-line`, drawn inside so the height stays 44px; hover and pressed show `--bg` and a `--link` edge. It is the shared `Button` with `variant="secondary"` (SCRUM-134).

### Inputs and forms [Proje]

- **Text input:** height 44px, 6px corners, 1px `--field-line` (`#6b7280`) border, 16px Open Sans
  text, padding 0 12px. Always has a `<label>`.
- **Focus:** 3px `--focus` outline with a 2px offset. HP's light gray border and its focus without
  a ring are not used.
- **Textarea:** same rules, at least 88px high, padding 10px 12px.
- **Select:** 40px high, 8px corners, 1px `--field-line` border, 14px text.
- Vertical gap between fields 18px, label to input 6px.

### Validation errors [Proje]

- The message sits below the field in `--danger`, 13px, weight 600.
- The input gets `aria-invalid="true"`, a 2px `--danger` border and `aria-describedby` pointing to
  the message.
- The first invalid field gets focus. An invalid field shakes once (0.45s).
- A form-level error is a banner: `role="alert"`, `--danger-bg` background, 1px `--danger` border,
  `--danger-fg` text, 14px, weight 600, 6px corners.

### Cart and checkout forms [Proje]

From `cart.css`, `purchases.css` and `docs/ui-design.md`:

- A cart line is a grid of image (72px, 56px below 576px), product info, line total and remove
  button, on `--surface` with a 1px `--line` border and 8px corners. Lines sit 12px apart.
- Quantity uses minus and plus buttons around an `<output>`. A line with a stock problem shows its
  warning in `--danger-fg`.
- The total row puts the label and amount on opposite sides. The checkout link is a primary
  button.
- Checkout fields sit in two columns, one column up to 480px; the address field spans both.
- The payment section collects the mock card details (requirement 15). The full card number and
  CVV must not be kept (`docs/project-requirements.md`).

### Header [Uyarlandı]

SCRUM-164 replaced SCRUM-123's white two-row header (logo, search and account, then a category bar
that wrapped onto two lines) with the Siesta header: one dark row, with every category in a panel.
`components/Header.jsx`, `CategoryMenu.jsx`, `HeaderSearch.jsx`, `AccountMenu.jsx` and
`styles/site-header.css`.

- **Bar.** `--header` in both themes, a 1px `--header-line` line at the bottom, inner width up to
  1280px with 32px side padding. 72px high; while the visitor scrolls down past 72px it shrinks to
  56px, and it grows back as soon as they scroll up (240ms, `--ease-standard`; moves under 6px are
  ignored). It is sticky at the top of the window. The `<header>` keeps its 72px in the page flow and
  only the bar inside shrinks, so the page never moves under the visitor (a moving page would scroll
  the window and flip the header back); the free strip lets clicks through.
- **Order, left to right:** the Siesta wordmark (`logo` type with a 14px `--header-accent` sun), the
  Categories button, the search (up to 560px), then on the right the product manager's Deliveries link,
  the wishlist, the account area and the cart.
- **Categories button.** Menu icon, "Categories" and a chevron that turns 180° while the panel is
  open (200ms). 44px high, 10px corners, 1px `--header-line` edge (`--header-accent` while open). It is a
  disclosure: `aria-expanded`, `aria-controls="category-panel"`. Down arrow opens the panel and moves
  into it.
- **Categories panel.** Full width under the bar, `--header-panel`, revealed from the top with
  `clip-path` (260ms, `--ease-standard`). Behind it a scrim covers the page: `--header-scrim` with
  `blur(4px)`, fading in over 240ms. Escape (wherever the focus is) or a click on the scrim closes it
  and returns the focus to the button; a click elsewhere, tabbing out and a new page close it too.
  - **Left column (260px):** every top-level category of `GET /api/categories` in the API's order (the
    request the product pages share), each a real `<button>`, then an "All products" link. The active
    item has a highlight pill (`--header-hover` with a 3px `--header-accent` line) that slides to it
    (`top`, 240ms). The items are one Tab stop: Up, Down, Home and End move (wrapping), focus makes an
    item active at once, Enter or a click opens `/products?categoryId=<id>`, which filters the page to
    that category (SCRUM-165; it used to scroll to a section). Hovering makes an item
    active after 150ms, and leaving it cancels that, so a quick pass changes nothing. On a touch screen
    the first tap on another item with subcategories only makes it active, so its links can be reached;
    a tap on the active item opens it. The current category keeps `aria-current="page"` and an
    underline.
  - **Middle:** the active category's name (`heading-sm`), then "All <category>" and its
    subcategories (every category below it). The links come in one after another: 8px up and a fade,
    240ms, 35ms apart, again whenever the panel opens or the active category changes. Hover turns a
    link `--header-fg` and moves it 4px to the right (200ms).
  - **Right (280px, from 1025px):** a featured card with the active category's best seller
    (`GET /api/products?categoryId=<id>&sort=popularity&pageSize=1`, asked only while the panel is open,
    200ms after the active category settles, kept per category): image, "Popular in <category>", name
    and price, linking to the product page. 1px `--header-line`, 14px corners; on hover it rises 4px
    (320ms) and the image zooms to 1.06. No product, or a failed request, means no card: never a
    placeholder.
- **Search.** The same form as before: a hidden label "Search products", at most 100 characters,
  submitting `/products?search=<text>`, the current search shown on `/products`. 44px, 10px corners,
  `--header-panel` fill, 1px `--field-line` edge; focus: a `--header-accent` edge and a 3px
  `--header-accent-ring` ring. The submit button is 44px with `--header-accent`.
  - **Submit only (SCRUM-165).** The results change only when the search is submitted (the button or
    Enter), never while typing. A submit opens a fresh search: `/products?search=<text>` without the
    other filters (the sidebar narrows it afterwards).
  - **× button (SCRUM-165).** While the field has text, a 44px × button ("Clear search",
    `--header-fg-soft`, `--header-fg` on hover) sits inside its right end; the field's right padding
    grows to 44px. It empties the field, puts the focus back in it and, on `/products`, removes the
    search and keeps the other filters. The browser's own clear button of `type="search"` is hidden.
  - **Hint.** While the field is empty and not focused, an overlay (`aria-hidden`, no pointer events)
    reads "Search" and types a term after it: 65ms a character, 1.5s on screen, deleted at 28ms a
    character, then the next term, with a blinking `--header-accent` caret. The terms alternate products
    and categories: the category names come from the categories the header already loads; the product
    names are a constant list of seeded products in `lib/search-hints.js` (asking for best sellers would
    add a request to every page). The real placeholder "Search products" stays for screen readers (it is
    transparent while the hint shows). Focus or text stops and hides the hint; it goes on when the field
    is empty and blurred. With reduced motion it shows one term and no caret. Every timer is cleared on
    unmount.
  - **Ctrl K.** Ctrl+K (Cmd+K on a Mac) focuses and selects the field from anywhere
    (`aria-keyshortcuts`); a "Ctrl K" chip sits in the field while it is empty and not focused (not
    below 769px).
- **Account area.** A guest gets the Login link (`#auth-link`) as before. A signed-in visitor gets the
  name pill (`#user-name`): 44px high, 22px corners, 1px `--header-line` edge, a 34px initials avatar
  (`--header-accent`, dark `--header` letters) and the full name in `label` type, cut with "…" at
  130px, and a chevron. On sign-in it grows from 44px to 210px (320ms) and the name fades in from 6px
  to the left (240ms, 80ms later). Its label is "Account menu, <name>"; `title` shows the full name.
  - **Menu.** The pill is a disclosure (`aria-expanded`, `aria-controls`); a click or Down arrow opens
    the account menu right under it: the same 210px and right edge, no gap, no top border,
    `--header-panel`, bottom corners 16px, revealed from the top (`clip-path`, 200ms). While it is open
    the pill's bottom corners are square and its bottom edge is gone, so the two read as one shape.
    Entries come in one after another (6px down and a fade, 220ms, 50ms apart from 60ms): a customer
    gets My orders, Wishlist and Profile (the role's own page, `/dashboard`); staff keep their panel and
    shortcuts (`accountMenuLinks` in `lib/role-routes.js`); then a thin `--header-line` line and
    "Sign out" (`#logout`) in `--header-danger`, with the same logout as before. Escape closes it and
    focuses the pill; a click outside, tabbing out or a new page close it.
- **Wishlist and cart.** 44px round icon links for guests and customers (the wishlist page asks a guest
  to log in; the cart API answers 403 to staff). The cart count sits in a `--header-accent` bubble with
  dark `--header` text (hidden at 0; the link's label says the count) and reloads on every page change,
  login, logout and cart change. A signed-in customer's wishlist link has the same bubble with the number of saved
  products (SCRUM-196; a guest's has none, since the wishlist needs an account). Both bubbles stop at "99+", and both
  links say the count ("Wishlist, 3 items"). When the wishlist count changes, its bubble bumps: 420ms, up to 1.35
  and back over 0.9, `--ease-standard`; never on the first load and never with reduced motion. SCRUM-185: when a
  copy flies from the product page to the wishlist or cart icon, that bubble bumps when the copy lands instead
  (`useBadgeBump`, `lib/fly.js`); the cart bubble bumps only then, never on a plain count change.
- **Current page.** A header link of the current page has a 2px `--header-accent` line under it (an
  inset shadow) and `aria-current="page"`.
- **Up to 1024px** the Categories label is visually hidden (the button keeps its name) and the pill
  shows only the avatar, so the search keeps its room; the featured card is left out.
- **Up to 768px** the header has two rows and keeps its height while scrolling: the logo, the
  Categories button and the actions, then the search over the full width. The panel stacks the list
  and the links in one column and scrolls inside itself. Up to 480px the Categories button is a 44px
  icon.
- Every link and button in the header is at least 44px high. No strip above the header. The panel is
  not a drawer: it opens under the header and does not slide over the page from a side. There is no
  sideways scroll at 360, 768 and 1280px.

### Footer [Uyarlandı]

- Dark bar: `--footer` background, `--footer-fg` text and links, `--footer-fg-soft` secondary
  text, 14px Open Sans, padding 24px 16px.
- Links in the footer use `--footer-fg` with an underline, not `--link`, which is too dark on
  `--footer`. Each link is at least 44px high.
- Content: the store name (`heading-sm`), the links Products, Cart and Orders (Cart and Orders only
  for guests and customers; a guest is sent to login for Orders), and the copyright line in
  `--footer-fg-soft`.
- No support link until the customer chat (requirement 13) exists: `/support` is the agents'
  panel.
- No 5-column link grid or help band from HP.

### Home page [Proje]

The coverflow stays as it is: layout, geometry, motion, tokens and rules in `docs/ui-design.md`
and `home.css`. HP's hero, chevrons and category icon cards are not used on the home page.

### Products page [Uyarlandı]

SCRUM-165 replaced the filter form, the wrapping category buttons, the global "Sort by" / "Order"
selects and the pagination of `/products` with a filter sidebar beside category sections.
`pages/ProductsPage.jsx`, `components/CatalogSidebar.jsx`, `CategorySection.jsx`,
`lib/catalog-sections.js`, `lib/catalog-query.js`, `styles/products.css`.

- **Top:** a breadcrumb (`body-sm`, "/" between items, links 44px high): Home / All products /
  the chosen category's parents / the category, the last item unlinked. Then the `heading-lg` title
  ("All products" or the category name), one `--muted` status line ("55 products in 17 sections",
  `role="status"`, "Loading products…" while loading) and the active filters as chips.
- **Chips:** category, brand, price ("₺100,00 – ₺500,00", "From …", "Up to …") and "In stock only".
  44px high, full rounding, a 10% `--accent` tint on `--surface` with a 1px `--field-line` edge
  (`--link` on hover), `label` type and a × icon; the label is "Remove filter: <name>". A click
  removes only that filter.
- **Sidebar (264px, 32px from the sections):** groups separated by a 1px `--line`:
  - Category: "All products" and every top-level category with its count (its own products and
    those of every category below it, after the brand, price and stock filters). The subcategories
    of the chosen category's top-level category are indented under it; no other subcategories are
    listed. Rows are 44px links with 6px corners; the chosen one has `aria-current="page"`, the 10%
    `--accent` tint, `--link` text and weight 600. Links keep the other filters.
  - Brand: the shared `Input` select, "All brands" first.
  - Price: Min and Max (`Input`, side by side) and a full-width secondary "Apply" `Button`; Enter in
    either field applies too. Nothing changes while typing. A negative or non-numeric value, or a
    minimum above the maximum, shows a `role="alert"` message under the fields and changes nothing.
  - "In stock only": a 20px box (2px `--field-line` edge, `--accent` fill and a drawn
    `--accent-fg` check when on) with its `label` text; the transparent check box covers the whole
    44px row.
  - "Clear filters", a full-width secondary `Button`, shown while any filter is on. It keeps the
    search (the header's × clears that).
- **Sections:** one per category that has products of its own, in the category order of the API (a
  top-level category, then the categories below it). A chosen category shows itself and every
  category below it. The header row: the `heading-md` name with "· N products" in `body-sm`
  `--muted`, then on the right the section's own sort (the `Input` select, hidden label
  "Sort <category>": Name A to Z, Price low to high, Price high to low, Popularity) and, for more
  than three products, a secondary "View all N" / "Show less" `Button` (`aria-expanded`). Each
  section shows three products first and sorts on its own; the order matches the API's (name,
  price with name for ties, units sold). Sections are 32px apart. The section id stays
  `category-<id>`.
- **Grid:** 3 columns beside the sidebar, 2 up to 1024px, 1 up to 480px (see Product card).
- **Up to 768px** the sidebar sits above the sections. From 481px the category list has two columns
  (reading down each column, so a subcategory stays under its parent) and Brand and Price sit side
  by side.
- **Search results (SCRUM-165):** the title is the quoted query in bold followed by "search
  results" in normal weight (`heading-lg` at 400, the query at 600); the line under it reads "N
  results" in `--muted` instead of "N products in M sections"; the breadcrumb ends with the quoted
  query. Only sections with a match appear, and the sidebar counts the matches and leaves out
  categories without one (the chosen category and its parents stay). Matching is by name or
  description, as in `GET /api/products?search=`; out-of-stock products are found too. No match:
  "No results for “xyz”." with the hint line "Check the spelling, try a shorter or more general
  word, or clear the filters."
- **States:** an empty catalog says "No products available yet. Please check back soon."; a chosen
  category without products "No products available in this category yet."; filters without a match
  "No products match these filters." with a hint line; a failed load "We couldn't load the
  products. Please try again." with a secondary "Try again" `Button`.
- **URL:** `?categoryId=`, `brandId`, `minPrice`, `maxPrice`, `inStock=1` and `search`. The header's
  Categories panel and the home page link with `?categoryId=<id>`; an old `/products#category-<id>`
  link is turned into `?categoryId=<id>`. Each section's sort and "View all" are page state. The old
  `sort`, `order` and `page` values are ignored.
- **Requests:** `GET /api/categories` (shared with the header), `GET /api/brands` and every product
  matching the search, brand and price (`GET /api/products?…&pageSize=100`, following
  `totalPages`). The category, "In stock only", sorting and "View all" send no request;
  Popularity asks `sort=popularity` once per filter set. See `docs/ui-design.md`, Product list data.

### Product card on `/products` [Uyarlandı]

Top to bottom:

1. Image, 1:1, `object-fit: contain`, on `--bg` with 8px corners (`rounded.tile`), with the
   "No image available" placeholder when it is missing or fails [Proje].
   A product with more than one picture gets up to four thumbnails under it (the cover first):
   44px squares on `--bg` with a 1px `--line` border and 8px corners; the one shown has an
   `--accent` border. Pointing at one or choosing it shows that picture in the card [Proje].
2. Title, `heading-sm` (Poppins 20px 600), linking to `/product?id=<id>`.
3. One spec row, `body-sm` in `--muted`: the brand, or else the first line of the description.
   It stays on one line and ends with "…" when it is too long. No row when there is neither.
4. Price, `price` (Poppins 24px 500).
5. Stock line, `caption`: "In stock" or "Out of stock", without the count (see Stock).
6. "Add to cart", the shared primary `Button`, full width and 44px high, pinned to the bottom
   of the card. It adds one unit. Its description (`aria-describedby`) is the product name.
   SCRUM-184: a 48px copy of the picture shown flies to the header's cart, as on the product page.

SCRUM-184 [Karar verildi]:

- **Heart.** On the picture's top right (in `.product-media`, under nothing but the discount badge on the left): a
  40px round button of 55% `--header` over the picture, inside a 44px touch target, with a `--header-fg` outline
  heart; saved, the heart fills with `--heart`. `aria-label` "Save <name> to wishlist" or "Remove <name> from
  wishlist", `aria-pressed`. It behaves as the product page's heart (`useWishlistHeart`): a customer saves or removes
  and the saved heart flies to the header's wishlist, whose bubble bumps once on landing; a guest gets the login note
  ("Log in with a customer account to use a wishlist.", `role="status"`) under the heart, inside the picture's width,
  for 3.6s; staff have no heart. The note and a failure message sit in the picture frame (absolute, never fixed, since
  the card lifts on hover), so the card keeps its height.
- **One wishlist request.** The header's count and every heart on the page share one `GET /api/customer/wishlist`
  (`lib/wishlist-store.js`): a page of 30 cards asks once, and once more after each change (`wishlist-changed`).
- **Rating stars.** The card's stars use `--star`, as on the product page.
- **To the product page.** The title link carries the card's product and the picture shown (`state={{ product,
  shownImage }}`), so the product page draws at once and opens on the same picture. A plain left click moves with a
  view transition: the card's picture grows into the page's picture (650ms, `cubic-bezier(.65, 0, .35, 1)`), the old
  page fades out in 300ms, and the page's items (category, title, description, price and buttons, At a glance,
  reviews) rise 16px into place 380ms later, 90ms apart. The page opens at the top. Only the clicked card's picture
  gets `view-transition-name: product-image-<id>`, at the click and through a ref, and loses it after the transition
  (1.5s at most): Deals and Popular may show one product twice, and a name on two elements cancels the transition.
  Ctrl, Shift, Alt or Meta clicks, other buttons, reduced motion and browsers without `startViewTransition` get a
  plain link. A product page opened from its URL shows at once.

The card is the shared `Card`: `--surface`, 16px corners, shadow `0 2px 8px rgba(26, 26, 26,
0.08)`, padding 20px [Proje]. Cards in a row have equal heights, and the price, stock line and
button line up at the bottom. Beside the sidebar the grid has 3 columns, 2 up to 1024px and 1 up
to 480px, with a 20px gap (SCRUM-165).

- Out-of-stock products are still shown and still found by search (requirement 7), but their
  card offers no add-to-cart action: the button is disabled and reads "Out of stock", as on the
  product page. A disabled button keeps the cards' bottoms aligned and says why nothing can be
  added; the server checks the stock again.
- Staff accounts see no button, because the cart API refuses them (the header hides their cart
  too).
- After an add, a `role="status"` line "Added to your cart. View cart" appears above the button,
  and the header's cart count follows. A failure shows a `role="alert"` line in `--danger` with
  the product page's messages. A refused CSRF token is renewed and the add tried once more.
- The button sits in an actions row, so a second action (a wishlist button, for example) can go
  next to it later.
- No discount badge yet: the product API has no discount field (see Discount badge).

### Discount badge [Uyarlandı]

`--sale-bg` (`#b3262b`) fill, `--sale-fg` (`#ffffff`) text, 6.50:1. 3px corners, padding 4px 8px,
Open Sans 14px 600. It shows the discount (for example "−20%") next to the price or on the image
corner. Discounts are set by sales managers (requirement 11). The product API returns no
discount yet, so no page shows the badge.

### Stock and out of stock [Proje]

- Every product shows its stock (requirement 3).
- In stock: `--ok-fg` text ("In stock"). Out of stock: `--danger` text ("Out of stock").
- `--ok-fg` exists because in the dark theme `--ok` (`#238636`) is too dim for 12px text
  (3.54:1 on `--surface`). `--ok` stays the success fill.
- The product card shows the status only; the product page shows the count ("In stock · 12
  available").
- The home coverflow still uses its own `--home-ok`, which has the same values as `--ok-fg`.
- Out-of-stock products are listed and searchable but cannot be added to the cart; the server
  checks stock as well (requirement 7).

### Success [Proje]

`--ok` is a fill for success, as on the login and register buttons: the button fills with `--ok`
left to right, then shows a check and "Signed in". There is no separate welcome screen.

### Loading, empty and error states [Proje]

From `components/RequestStates.js` and `styles/request-states.css`:

| State | Rule |
| --- | --- |
| Loading | `role="status"` and a short label, such as "Loading your cart…" |
| Error | `role="alert"`, a safe message from `normalizeRequestError`, and "Try again" when the page passes `onRetry`. `--danger`, `--danger-bg`, `--danger-fg` |
| Empty | Plain text, such as "Your cart is empty." with a link to the products |
| Box | 1px `--line` border, `--surface`, padding 14px 16px, line height 1.5 |

Loading, error and empty coverflow rows keep the height of a row with cards, so the page does not
jump.

### Order status badges [Karar verildi: SCRUM-178]

Processing, in-transit and delivered (requirement 3), plus cancelled and returned. Three options were compared
(dot and outlined pill, tinted pill with icon, connected step line); the team chose a **tinted pill with an icon** for
the status and a **connected step line** for the way to delivery (`components/OrderStatus.js`, `styles/order-status.css`).

- Badge: tone from the status (`--accent` processing and in transit, `--ok-fg` delivered, `--danger` cancelled,
  `--muted` returned), 16% tint on `--surface`, 55% edge, text stays `--fg`. The icon (`…` `➜` `✓` `✕` `↩`) is
  decoration (`aria-hidden`); the text carries the status, so color is never the only signal.
- Step line: three dots on a line, finished steps and the line before them `--ok-fg`, the current step `--accent`
  with a ring, the last step green when it is the current one (the order arrived). `aria-current="step"` marks the
  current step. A cancelled or returned order shows no step line.
- Skeleton and empty states of the customer lists (`SkeletonState`, `EmptyState` in `RequestStates.js`): the
  skeleton shimmer stops under `prefers-reduced-motion`.

### Product page [Karar verildi: SCRUM-185]

`/product?id=<id>` (`components/ProductDetail.jsx`, `styles/product-detail.css`):

- **Hero band.** A 12px-corner panel with a 1px `--line` edge, `--shadow` and a soft gradient: 9% `--accent` on
  `--surface` at the top left, `--surface` in the middle, 4% at the bottom right. Gallery left, details right, two
  equal columns; one column up to 768px. From 769px the gallery is sticky under the header.
- **Gallery.** A square picture with 16px corners and a 1px `--line` frame, the stock status as a pill on its top
  left (`--ok-fg` or `--danger` text on a 12% tint, 55% edge; the count stays in the stock line on the right).
  SCRUM-197's thumbnails sit under it as a 4-column strip of square, 44px-or-larger buttons (`aria-pressed`, the
  shown one with an `--accent` edge and ring); a product with one picture has no strip. The large picture (or the
  placeholder) alone carries `view-transition-name: product-image-<id>` for the card-to-page transition (see Product
  card, SCRUM-184).
  `initialImage` picks the first picture shown; an index outside the gallery means the cover.
- **Details.** Category link and brand on one line (caption type, `--muted`, lowercase, 0.08em spacing), the title
  (`heading-lg`), the description (`--muted`), the price (`Price`, with the struck list price when discounted) and the
  stock line with its count. Then one row: the quantity pill, "Add to cart" taking the rest, and the square heart.
  Up to 480px the pill and the heart share the first row and "Add to cart" fills the second.
- **Quantity pill.** − number + in one 44px pill with a `--field-line` edge; the number box still takes typing
  (SCRUM-163). − stops at 1 and + at the most that can be added; a button at its limit is disabled at 35% opacity.
  A pressed button shrinks to 0.88 (120ms); after a step the number slides in from below (more) or above (less) in
  180ms. A visually hidden live region says "Quantity 3" after a step.
- **Heart.** A 44px square icon button with a 4px corner and a `--field-line` edge, `aria-label="Save to wishlist"`
  and `aria-pressed`; saved, the heart is filled and the edge and icon are `--heart`. A click saves or removes. A
  guest's click shows a bubble under the heart: "Log in with a customer account to use a wishlist." with the login
  link, `role="status"`; it fades over its last 900ms and leaves the page after 3.6s (it pauses while hovered or
  focused). Staff see "A customer account is required to use a wishlist."
- **Flights** (`lib/fly.js`, shared with the product card). Saving: a copy of the heart flies to the header's wishlist
  icon in 800ms. Add to cart: a 48px copy of the picture (or of the button, when the picture is off screen) flies to
  the cart icon in 850ms. The path comes from the two elements' rectangles (divided by the page's CSS zoom): the x
  movement eases in, the y movement eases out, so it bends; the copy shrinks to about the icon and fades to 0.35. The
  bubble bumps when the copy lands. No icon on the page, reduced motion or no Web Animations API: no flight. A failed
  request stops the flight and shows the usual error; nothing bumps.
- **At a glance.** Four cards in a row (two per row up to 768px): Model, Warranty, Availability ("N in stock" or
  "Out of stock") and Brand; a missing value reads "Not specified".
- **Technical details and reviews.** Two columns (2 : 3), one column up to 1024px. Technical details is
  `specRows` as a zebra table (every other row 4% `--fg` on `--surface`) in a 10px-corner frame.

### Rating stars and reviews [Karar verildi: SCRUM-185]

Requirement 5. The reviews section (`components/ProductReviews.jsx`, `ProductRatingSummary.jsx`, `styles/reviews.css`)
puts a summary next to the reviews once it is 600px wide (a container query), otherwise above them.

- **Stars.** Five `--line` stars with five `--star` stars on top, cut at the average's share (4.8 → 96%). They are
  decoration (`aria-hidden`); the number next to them is the value.
- **Summary card.** The average (Poppins 48px), large stars, "Based on N ratings", then a bar per star from 5 to 1
  (`ratingDistribution`, SCRUM-195): an 8px `--line` track with a `--star` fill, the count beside it. The bars grow
  from the left (700ms, 70ms apart). Without ratings it is a card saying "No ratings yet". Under it: only customers
  with a delivered order can rate and review; ratings show at once, comments after approval.
- **Review cards.** A 40px avatar with the initials (14% `--accent` tint), the name, the date ("7 Dec 2026") and a
  green "Verified purchase" pill (only buyers of a delivered order can review), then the text. Cards rise 8px and
  fade in (260ms, 40ms apart). "More comments" is a secondary `Button`. No comments: a dashed `--field-line` box.
- **Form.** The rating is a `radiogroup` of five real radio buttons drawn as 44px stars (arrow keys move between
  them); hovering fills the stars up to the pointer, the chosen star bounces (300ms) and the word for the rating
  (Poor, Fair, Good, Very good, Excellent) stands next to them; "Clear rating" takes it back, since a rating is
  optional. The comment is the shared multiline `Input` with a "12 / 2000" counter. "Waiting for approval" is a
  yellow pill (`--warn`); approved and rejected keep their colors. A guest gets a card with "Log in to review a
  delivered purchase."
- **Loading.** Gray skeleton blocks for the summary and the list; a failed load shows the shared `ErrorState`.

### Wishlist [Belirsiz]

Requirements 11 and 14. The wishlist page is not decided yet. The product page's heart and the product card's heart
are decided (see Product page and Product card).

### Admin panel [Uyarlandı]

The product and sales managers' panel at `/manage` (SCRUM-124; requirements 8, 11 and 12). The sales manager's
four screens were redesigned in SCRUM-172: Overview, Invoices, Pricing and Discounts.

- **Frame.** From 768px up, a 240px menu on the left (`--surface`, 1px `--line`, 8px corners) and the
  content on the right. Page titles `heading-lg` (Poppins), text `body-md` (Open Sans). Inner width up to
  1280px.
- **Menu.** Product manager: Overview, Deliveries, Reviews, Low stock, Stock, Catalog. Sales manager: Overview, Invoices,
  Pricing, Discounts. Every item is 44px high. Hover shows a 3px `--accent` line on the left (an inset shadow, 200ms).
  The current page keeps `aria-current="page"`, the same line and a light `--accent` tint,
  `color-mix(in srgb, var(--accent) 10%, var(--surface))` (light `#e6edfb`, dark `#1a283c`). The tint is
  mixed from tokens, not a new token.
- **Below 768px** the menu is a disclosure at the top: a 44px "Menu" button with `aria-expanded` that shows
  the current section and opens the same list under it; choosing an item or Escape closes it. This is the
  one exception to "no hamburger drawer": it is not a drawer and does not cover the page, like the
  header's Categories panel.
- **KPI cards.** `Card` with a 1px `--line` border, `--shadow` and 10px corners; label in `label`, value in
  `heading-md` with tabular numbers, tr-TR format (amounts in TRY, whole lira). 4 columns, 2 up to 1024px, 1 up
  to 480px. No "name · role" line sits above the content any more (SCRUM-172); the header's account pill
  already says who is signed in.
- **Table.** The shared `Table` (`components/ui/Table.js`): an outline frame (1px `--line`, `--surface`,
  8px corners), a `label` caption, `th scope="col"` headers in `--muted`, a `th scope="row"` first column,
  `body-sm` cells, numbers right-aligned. A wide table scrolls sideways inside its frame, never the page.
  Loading shows skeleton rows in a `role="status"` box with an `aria-label` (and the same text for screen
  readers); empty shows its text in a `role="status"` box.
- **Review approval.** "Approve" is the shared `Button`, 110px wide. After the approval call succeeds it
  turns into a 44px `--ok` circle with a white tick and `aria-label` "Review approved", waits, then the row
  fades and closes; the list is `aria-live="polite"` and announces it. A failure brings the button back and
  shows a `--danger` message under the row. The fill is `--ok`, not `--ok-fg`: white on the dark `--ok-fg`
  is 2.54:1. "Reject" (SCRUM-141) sits next to it as the secondary button (`--surface` fill, `--link` text,
  1px `--field-line` inset ring) with the same timings: a 44px `--muted` circle with a `--surface` cross and
  `aria-label` "Review rejected". Only the chosen button stays visible while the row waits.

- **Sales Overview (SCRUM-172).** A title with the period under it ("The last 30 days, 05.11.2026 to 04.12.2026 (UTC).")
  and three period chips, 7 / 30 / 90 days, in a `role="group"` named "Period"; the chosen chip has
  `aria-pressed="true"`. The period is in the URL as `?days=7` or `?days=90`; 30 is the default and leaves the
  URL as `/manage`. Next to the chips are From, To and Show (SCRUM-249) with a note that the days are UTC; picked dates
  go in the URL as `?from=…&to=…` and no chip is pressed. Dates that are not valid get the field error style and hide the
  cards and the chart. A card shows "—" while its period loads or after it failed. Then four KPI cards: Gross revenue, Refunds, Net revenue and Profit. Each has an icon in a
  36px tinted box, a badge against the previous period of the same length ("▲ 12% vs prev. 30 days", words
  for screen readers) and, for Net revenue and Profit, a sparkline of the daily values. A rise is `--ok-fg`
  and a fall `--danger`, except for Refunds, where a rise is bad. A previous value of 0 shows "New" when the
  current one is above 0 and no badge when both are 0; a previous value below 0 shows no badge. Then the
  chart, and two panels side by side (one column below 768px): the five latest invoices and the running
  discounts, each with "See all".
- **Sales chart (SCRUM-172).** A stacked area chart of the period's days in a `Card`: the cost band
  (`--chart-cost`) at the bottom, the profit band (`--chart-profit`) on top of it, so the band's top edge is
  revenue, drawn as a 2px `--chart-profit` line (the legend's "Net revenue"); a 2px `--chart-cost` line marks
  the cost edge. Curves are monotone, so they never overshoot a day's value. Each
  band fades from `--chart-fill-top` to 0. On a loss day revenue drops under the cost edge; profit is only
  painted above that edge, so nothing green shows there, and the tooltip gives the negative profit. Axis
  amounts read ₺1.5M, ₺500K, ₺750. Hover or the arrow keys pick a day: a crosshair, two dots with a 14px halo,
  a pill with the date on the x axis (the axis labels near it fade) and a tooltip with revenue, cost and
  profit, kept inside the card. Below 448px wide the chart is 220px high and the numbers sit in a fixed row
  above the plot instead of a tooltip. The chart is an `img` with a summary as its name, the chosen day is
  announced in a live region, and "Show the numbers as a table" opens the same data as a `Table`.
- **Invoices (SCRUM-172).** One card. A toolbar with a summary on the right ("10 invoices · ₺X"); its left side
  is kept for SCRUM-154's date filter. The invoices are grouped by the manager's own calendar day under a
  header with the day, the count and the total. A row has a document icon, the invoice number in a monospace
  font, "Order #N · 19:51" and the total on the right; hover tints the row with a 3px `--accent` inset line.
  Opening, printing and downloading an invoice are SCRUM-154's.
- **Pricing (SCRUM-172).** A switch, "Needs a price (n)" / "All products", and a search over name and model.
  The table has a checkbox column (the header box selects every product shown and shows the mixed state),
  the product with its model, and the price: "No price" as an amber pill, or the list price struck through,
  the price now and "−10%", and a 44px pencil. The pencil opens a price box in the same cell (Save, and a
  cross or Escape to close; focus goes back to the pencil). A product with no price has the box open at
  once. Ticking products shows a bar, "2 products selected", with Clear and "Create discount", which opens
  the side sheet: name, the rate with 10 / 15 / 20% chips, start and end, and a preview of the new prices.
  Products that are inactive or have no price cannot be ticked. Results come as toasts.
- **Discounts (SCRUM-172).** The title with "2 running · 1 scheduled" under it and "Create discount", a link
  to Pricing. Running and scheduled discounts are cards in a grid (`minmax(270px, 1fr)`), running ones ending
  soonest first: a status badge, the name, the rate in `heading-lg` `--ok-fg`, a bar from start to end with
  today marked, the dates, the time left ("9 days left", "Starts in 11 days") and the number of products, and
  a secondary Cancel button. Cancel opens a `Modal` that says how many products lose the discount, with "Keep
  discount" (focused) and "Cancel discount", a `--danger` button with `--surface` text. After the server's
  answer the card moves to History and the focus to that heading. History is a `Table` of expired and
  cancelled discounts, newest first, with "Load older discounts". With nothing running, a card says "No
  discount is running" and offers "Create discount".
- **Status badges.** A dot and a word on an 8% tint of the status color: Active `--ok-fg`, Scheduled
  `--link`, Expired `--muted`, Cancelled `--danger`. The word is always there, so color is never the only
  signal. KPI change badges and the "−10%" price pill use the same 8% tint.

| Pair | Ratio | Need | Result |
| --- | --- | --- | --- |
| `--fg` `#222222` on the light tint `#e6edfb` | 13.54:1 | 4.5 | Pass |
| `--accent` `#024ad8` line on the light tint | 6.01:1 | 3 | Pass |
| `--focus` `#b66d00` on the light tint | 3.45:1 | 3 | Pass |
| Dark `--fg` `#e8ebf0` on the dark tint `#1a283c` | 12.44:1 | 4.5 | Pass |
| Dark `--accent` `#2d6bcf` line on the dark tint / on dark `--surface` | 2.91:1 / 3.21:1 | 3 | Below 3 on the tint; the tint and `aria-current` mark the item too |
| Dark `--focus` `#f0a64a` on the dark tint | 7.26:1 | 3 | Pass |
| `#ffffff` tick on `--ok` `#1a7f37` / dark `#238636` | 5.08:1 / 4.63:1 | 3 | Pass |
| `--chart-revenue` on `--surface`, light / dark (not used by the stacked chart yet) | 5.17:1 / 5.34:1 | 3 | Pass |
| `--chart-cost` on `--surface`, light / dark | 3.69:1 / 6.26:1 | 3 | Pass |
| `--chart-profit` on `--surface`, light / dark | 3.30:1 / 6.45:1 | 3 | Pass |
| `--chart-cost` against `--chart-profit`, light / dark | 1.12:1 / 1.03:1 | — | Told apart by order (cost always below), the revenue line between them, the legend and the tooltip, not by color |
| Badge text on its 8% tint: `--ok-fg` / `--link` / `--muted` / `--danger`, light | 4.57 / 7.74 / 6.33 / 6.33:1 | 4.5 | Pass |
| The same, dark | 5.71 / 7.05 / 6.35 / 6.31:1 | 4.5 | Pass |
| Rate `--ok-fg` on `--surface`, light / dark | 5.08:1 / 6.45:1 | 3 (large) | Pass |
| `--surface` text on the `--danger` button, light / dark | 7.21:1 / 7.13:1 | 4.5 | Pass |
| `--ok-fg` progress against its track, light / dark | 3.63:1 / 4.18:1 | 3 | Pass; the bar is decoration, the time left is written under it |

Motion is listed under "Motion and reduced motion".

### Product manager operations [Uyarlandı]

SCRUM-173: the compact operations option was chosen on 4 December 2026 before
implementation. ProductManager uses three aligned workload cards and quick links
to deliveries, comments, stock and catalog. Dashboard preview counts are labelled
as a preview rather than totals for unloaded data. Overview tables share white
surfaces, spacing and borders; narrow screens use the shared accessible table
scroller. Delivery rows show delivery/order IDs, address, original item details,
status pills and the next allowed action. The existing versioned transition API
is reused; a conflict requires refresh and a write is never retried automatically.
Reviews keep their approval/rejection behavior; stock/catalog retain their forms,
validation and data APIs. New rules live in product-operations.css under the
admin-product role scope, preserving the sales layout and theme tokens. Motion
on quick links is disabled for prefers-reduced-motion. Screenshots and validation:
docs/review/product-manager/README.md.

### Customer profile [Uyarlandı]

The customer's `/profile` page (SCRUM-103), where name, tax ID and home address are corrected. It is built
from the login and register parts (`.auth-page`, `useAuthForm`): a `heading-lg` (32px) title and the shared 44px
`Button` with 4px corners, as on login (SCRUM-134).

- **Layout.** One column up to 420px (`--form-max`): the title, one line of `--muted` text, then two form cards in
  one form, "Account" and "Invoice and delivery", 24px apart, and one full-width "Save changes" button under them.
  Each card is the shared `Card` with `variant="form"` (`--surface`, 1px `--line`, `--shadow`, 10px corners, padding
  36px 32px; 28px 20px up to 480px) with a `heading-sm` title.
- **Email.** Shown read-only for reference: `--bg` fill and `--muted` text in the normal input frame, with the note
  "Email cannot be changed here." in `body-sm` `--muted` under it.
- **Incomplete-profile note.** A legacy account without a tax ID or home address sees "Add your tax ID and home
  address before you pay." above the cards. It is a note, not an error: `role="status"`, `--surface` fill, 1px
  `--line` border, a 3px `--accent` line on the left (an inset shadow, as in the admin menu), `--fg` text in
  `label`, 6px corners. No new token. Errors keep the red error banner.
- **After a save** the button shows the `--ok` fill and "Saved", then returns to "Save changes" (see Motion), and a
  `role="status"` line "Your changes are saved." appears under it, with "Continue to checkout" when the page was
  opened from checkout.

| Pair | Ratio | Need | Result |
| --- | --- | --- | --- |
| `--fg` `#222222` on `--surface` `#ffffff` (note text) | 15.91:1 | 4.5 | Pass |
| `--accent` `#024ad8` line on `--surface` `#ffffff` | 7.06:1 | 3 | Pass |
| Dark `--fg` `#e8ebf0` on dark `--surface` `#18202c` | 13.71:1 | 4.5 | Pass |
| Dark `--accent` `#2d6bcf` line on dark `--surface` `#18202c` | 3.21:1 | 3 | Pass |
| `--muted` `#505966` on `--bg` `#f6f7f9` (read-only email) / dark `#a4aebc` on `#0e131a` | 6.61:1 / 8.31:1 | 4.5 | Pass |
| `--field-line` `#6b7280` on `--bg` `#f6f7f9` (read-only frame) / dark `#7b8799` on `#0e131a` | 4.51:1 / 5.12:1 | 3 | Pass |

### Live chat [Uyarlandı]

The support chat for guests and customers (requirement 13, SCRUM-228). `ChatLauncher` sits in the shared `Layout`, so it is on
every route and keeps its conversation while the customer moves between pages. Staff accounts do not get it.

- **Launcher.** A round button, fixed 16px from the bottom right corner: `--accent` fill, `--accent-fg` text, `--shadow-menu`,
  44px high (`--touch-target`), speech-bubble icon and "Chat with support". Under 480px only the icon shows; the label stays for
  screen readers. It is the `aria-expanded` control of the panel and gets the focus back when the panel closes.
- **Panel.** A non-modal `role="dialog"` named "Customer support", up to 380px wide (the screen width minus 16px on each
  side), `--surface`, 1px `--line`, `--radius-panel`, `--shadow-menu`. It never covers the header: under 480px its
  height stops 200px above the bottom. Escape and the close button close it.
- **Messages.** A `role="log"` with `aria-live="polite"`. The customer's own messages are right-aligned on `--accent`; the
  agent's are left-aligned on `--surface`. Each shows "You" or "Support" and the time. Text is always rendered as text.
- **Attachments.** "Attach a file" is a secondary button under the message field; a chosen file shows its name, size and a
  Remove button, an upload shows a progress bar with a percent and Cancel. Images show a preview (up to 180px high), videos
  play inline, every file has "Download" and "Open" links.
- **States.** Starting (loading state), start failed (error state with "Try again"), waiting for an agent, an agent is with
  you, reconnecting, closed (a "Start a new conversation" button replaces the message field). The field disables while a
  message is being sent, so it cannot be sent twice.

### Modal [Uyarlandı]

The shared `Modal` (`components/ui/Modal.jsx`, SCRUM-134), for a question or a short form that must be answered
before the page goes on. The order cancel and the Discounts cancel use it; use it only where a page really needs one.

- **Frame.** The form card lifted over the page: `--surface`, 1px `--line`, 10px corners (`rounded.card`) and
  `--shadow-menu`. Up to 480px wide, with at least 16px around it on a narrow screen; the body scrolls when it
  is taller than the window. Title `heading-sm` (Poppins 20px 600), text `body-md`, actions on the right in
  the footer.
- **Veil.** `--backdrop` (light `rgba(31, 41, 55, 0.5)`, dark `rgba(0, 0, 0, 0.7)`) behind it. New token.
- **Close.** A 44px icon button with `aria-label` "Close" at the top right, `--muted`, `--bg` on hover.
- **Behaviour.** It is a `<dialog>` opened with `showModal()`, so the page behind is inert. `aria-modal="true"`,
  named by its title. Focus goes to the first field or action (the close button only when there is nothing
  else), Tab and Shift+Tab stay inside, and focus goes back to the element that opened it. Escape, the close
  button and a click on the veil close it (a drag that starts inside does not). The parent owns `open` and
  closes it in `onClose`.
- A toast shown while a modal is open sits under the veil.

| Pair | Ratio | Need | Result |
| --- | --- | --- | --- |
| `--surface` `#ffffff` panel on the light veil over `--bg` (`#8a9098`) | 3.22:1 | 3 | Pass |
| Dark `--surface` `#18202c` panel / its `--line` on the dark veil (`#040608`) | 1.24:1 / 1.62:1 | — | Decorative; the page behind is inert and the panel holds the focus |
| `--muted` close icon on `--surface` / dark | 7.09:1 / 7.30:1 | 3 | Pass |

### Side sheet [Uyarlandı]

The shared `Sheet` (`components/ui/Sheet.jsx`, SCRUM-172), for a form that needs more room than a Modal while the
page behind stays in view: Pricing's "Create discount". It shares the Modal's behaviour (`useDialog.js`):
`<dialog>` with `showModal()`, focus kept inside and returned to the opener, Escape, the close button and the veil
close it.

- **Frame.** A `--surface` panel on the right, full height, 400px wide, with a 1px `--line` left edge and
  `--shadow-menu`, over the `--backdrop` veil. At 600px and below it takes the whole screen. A head with the
  title (`heading-sm`) and the 44px close button, a body that scrolls, and a footer with the actions on the
  right (Cancel, then the primary action).
- **Motion.** The panel slides 24px in from the right and fades in (240ms, the entrance curve); the veil fades
  in (200ms). Reduced motion shows it at once.

### Toast [Uyarlandı]

The shared `Toast` (`components/ui/Toast.jsx`, SCRUM-134): `useToasts()` keeps the list and `ToastRegion` shows it.
For a short notice that does not need an answer. Pricing and Discounts use it for saved prices and created or
cancelled discounts (SCRUM-172); other pages keep their inline `role="status"` lines, which stay on screen.

- **Look.** A `--surface` card with a 1px `--line` border, 6px corners (`rounded.field`), `--shadow-menu` and a 3px
  line on the left (an inset shadow, as on the profile note): `--accent` for information, `--ok-fg` for success,
  `--danger` for an error. Text `body-sm` in `--fg`. A 44px icon close button (`aria-label` "Dismiss
  notification") on the right. No new token.
- **Place.** Bottom right, 16px from the edges, up to 360px wide; on a narrow screen the window width minus 16px on
  each side. At most three; a fourth pushes the oldest out. The newest is at the bottom.
- **Timing.** A toast closes after 5s, paused while the pointer is over it or focus is in it. A toast can stay until
  it is closed (`duration: 0`), as an error that must be read should.
- **Screen readers.** The region is a `role="status"`, `aria-live="polite"` region that stays on the page; an error's
  text has `role="alert"`.

| Pair | Ratio | Need | Result |
| --- | --- | --- | --- |
| `--fg` on `--surface` / dark | 15.91:1 / 13.71:1 | 4.5 | Pass |
| `--accent` line on `--surface` / dark `#2d6bcf` on `#18202c` | 7.06:1 / 3.21:1 | 3 | Pass |
| `--ok-fg` line on `--surface` / dark | 5.08:1 / 6.45:1 | 3 | Pass |
| `--danger` line on `--surface` / dark | 7.21:1 / 7.13:1 | 3 | Pass |
| `--muted` close icon on `--surface` / dark | 7.09:1 / 7.30:1 | 3 | Pass |

## Motion and reduced motion [Proje]

- One curve for entrances: `cubic-bezier(0.22, 1, 0.36, 1)`. Keyframes are prefixed with the page
  (`auth-`, `home-`), because they cannot be scoped.
- Login and register: masked reveal-up, shake on an invalid field, button spotlight, spinner, and
  the success fill. Values in `docs/ui-design.md`.
- Home: row and card entrances, coverflow transitions and the VIEW cursor. Values in
  `docs/ui-design.md`.
- Admin panel (SCRUM-124): section content enters 8px from above (220ms), KPI cards rise one after another
  (220ms, 80ms apart) and count from 0 (700ms, easeOutCubic), skeleton rows shimmer (1.2s), and the
  review approval runs 200ms (button to circle), 120ms + 250ms (tick), 800ms (hold) and 250ms (close).
  The values live in `frontend/src/lib/motion.js`; keyframes start with `admin-`.
- Sales manager screens (SCRUM-172): the chart draws in from the left, a clip widening over 1.1s on
  `cubic-bezier(0.85, 0, 0.15, 1)`, again when the period changes. The crosshair, dots, tooltip and numbers
  glide to another day in 260ms (easeOutCubic, from where they are), and a changed tooltip number rolls up
  8px (220ms). Axis labels near the date pill fade (200ms). Overview cards lift 2px on hover (200ms). The side
  sheet slides in 24px (240ms). The values live in `frontend/src/lib/motion.js`.
- Modal and Toast (SCRUM-134): the panel and a new toast rise 8px and fade in (200ms, the entrance curve); the
  veil fades in (200ms). Closing has no animation. Keyframes start with `ui-`.
- Customer profile (SCRUM-103): the login and register motion (masked reveal of the title, text, note, every field
  and the button; shake; spotlight; spinner; the 0.95s `--ok` fill and the check), plus the two cards rising 24px
  in 0.85s on the same curve, 140ms apart (`profile-card-in`). After a save the check and "Saved" stay about 1.8s,
  then the button reads "Save changes" again.
- Header (SCRUM-164): the tokens `--ease-standard` `cubic-bezier(0.4, 0, 0.2, 1)`, `--dur-fast` 200ms and
  `--dur-base` 320ms (`design-system.css`) drive every header transition; the header's own steps are custom
  properties on `.site-header` in `site-header.css`. Bar height 240ms; Categories chevron 200ms; panel reveal
  (`clip-path`) 260ms; scrim fade 240ms; highlight pill `top` 240ms; panel links 8px up and a fade, 240ms, 35ms
  apart; link hover 4px, 200ms; featured card rise and image zoom 320ms; search focus ring 200ms; typing hint
  65ms / 1.5s / 28ms with a 1s caret blink; name pill width 320ms and name 240ms after 80ms; account menu reveal
  200ms and its entries 220ms, 50ms apart from 60ms. Keyframes start with `site-header-`.
- Product page (SCRUM-185): flights to the header 800ms (heart) and 850ms (48px picture to the cart), x ease-in
  `cubic-bezier(0.55, 0, 1, 0.45)` and y ease-out `cubic-bezier(0, 0.55, 0.45, 1)`; the bubble bump on landing; the
  guest note's 3.6s life with a 900ms fade; the quantity slide 180ms and button press 120ms; rating bars 700ms, 70ms
  apart; review cards 260ms, 40ms apart; the chosen star's bounce 300ms. The values live in
  `frontend/src/lib/product-motion.js` and reach CSS as custom properties on `.product-detail`; keyframes start with
  `product-` and `reviews-`.
- Product card (SCRUM-184): the card's heart and Add to cart use the product page's flights and note. Card to product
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
  items (SCRUM-184).

## Accessibility patterns [Proje]

- Every input has a `<label>`. Errors use `aria-invalid` and `aria-describedby`, and the first
  invalid field gets focus.
- Every focusable element shows a 3px `--focus` outline with a 2px to 4px offset.
- Status messages use `role="status"`, errors `role="alert"`.
- The current page's nav link has `aria-current="page"`.
- The header's Categories button and name pill follow the disclosure pattern: `aria-expanded` and
  `aria-controls`, opened by Enter, Space or Down arrow, closed by Escape, which returns the focus to the
  button (see Header).
- Every page has a "Skip to content" link (`Layout.jsx`) that appears on focus.
- Images have `alt` text; a missing image shows a text placeholder.
- Text contrast is at least 4.5:1 and control contrast at least 3:1 (see Contrast).
- Touch targets are at least 44px.
- The coverflow is fully usable with the keyboard; only the front card of a row is a Tab stop.
- No sideways scroll at 375px.

## Do's and Don'ts

### Do

- Use the tokens; never write a color directly in a rule [Proje].
- Keep `--accent` for the main action on a screen; in the dark header use `--header-accent` [Uyarlandı].
- Use 4px corners on buttons and 16px on product cards [HP].
- Keep form fields at 44px with a visible `--field-line` border and the 3px focus ring [Proje].
- Change a dark value in both dark blocks [Proje].
- Check contrast for any new color pair and write the ratio here [Proje].

### Don't

- Don't use `#024ad8` on a dark surface [Uyarlandı].
- Don't uppercase button labels [Uyarlandı].
- Don't use HP brand elements: Forma DJR Micro, the chevron decoration, the HP logo rule, the
  storm colors, the printer plan cards, the "How can we help?" band or the strip above the header.
- Don't change the coverflow's geometry or motion here; `docs/ui-design.md` owns it [Proje].
- Don't add a hamburger drawer or a separate mobile layout [Uyarlandı]. The admin panel's menu
  disclosure below 768px is one exception (see Admin panel); the header's Categories panel opens under the
  header, not from the side, and is not a drawer either.
- Don't load more font weights than `index.html` loads [Proje].

## Responsive

| Breakpoint | Width | Label |
| --- | --- | --- |
| Small phone | up to 480px | [Uyarlandı] |
| Phone | 481px to 768px | [Uyarlandı] |
| Tablet | 769px to 1024px | [Uyarlandı] |
| Desktop | 1025px to 1280px | [Uyarlandı] |
| Wide | above 1280px | [Uyarlandı] |

- Write media queries at 480, 768, 1024 and 1280px.
- Touch targets are at least 44 × 44px.
- No mobile-specific design: the header puts the search on a second row up to 768px, grids reflow,
  and there is no sideways scroll at 360px. The product grid steps from 3 columns to 2 (up to 1024px) and 1 (up
  to 480px), and the `/products` sidebar goes above the sections up to 768px; other grids use `auto-fit`.
- Existing max widths stay (see Layout) [Proje].
- Thresholds that belong to a component stay as they are: the coverflow's 700px track width and
  733px status height [Proje]. Other current thresholds are in "Migration status".
- `scripts/verify_responsive_browser.py` opens every route of `App.jsx` at 375, 768, 1024 and 1280px, as a
  guest or as the demo account that may see it, and fails when the page is wider than the window. CI runs it.
  It also lists controls under 44px, for information.

## Iteration guide

1. Change one component at a time.
2. Name tokens and components as this file does (`--accent`, `card-product`); don't paraphrase
   them into raw hex or px in code. In CSS, a color key is `--<key>`, a typography key
   `--type-<key>` (for the `font` shorthand), a spacing key `--space-<key>` (except
   `--header-height`, `--touch-target` and the three max widths, which keep their names) and a
   rounded key `--radius-<key>`.
3. A new token goes on `:root` in `frontend/src/styles/design-system.css`; a new color also gets
   its dark value in both dark blocks there. Then it goes into this file with its label and, for a
   color, its contrast ratio.
4. When a [Belirsiz] item is decided, replace its "Decision pending" note and remove it from Open
   questions.
5. When a row of "Migration status" is done, update its current value in the same PR.
6. Run `npx --yes @google/design.md lint DESIGN.md` after editing this file.
7. Keep `docs/ui-design.md` in step: it describes what is built, this file what is wanted.

## Notes on the HP reference

Not taken from it: Forma DJR Micro, the chevron decoration, the HP logo rule, the storm colors,
the printer plan and pricing tier cards, the "How can we help?" band, the strip above the header,
the hamburger drawer, the uppercase button labels, the light gray input border with no focus ring,
the hero and category icon cards, and the 1366px container.

Mistakes in it, corrected here:

- Its breakpoint table speaks of a "hero serif". HP's system has no serif; every face is Forma
  DJR Micro.
- It calls the dark bands "dark navy". The color is `ink` `#1a1a1a`, a near-black with no blue.
- It credits Forma DJR Micro to "Commercial Type / Mark Caneso". The typeface is by David
  Jonathan Ross (DJR).
- It calls button labels both "capitalize" and "uppercase".
- It speaks of "six pre-defined surface modes" and lists four.
- It calls the 40px search field a pill but gives it 4px corners.

## Open questions

1. **Product card details.** Decided in SCRUM-123: "Add to cart" (disabled "Out of stock" when
   there is none), the spec row shows the brand or the first line of the description, and the
   padding stays 20px [Proje] (24px in HP). Model and warranty can join the spec row when the
   list API returns them. The number stays so the numbers below do not change.
2. **Input size.** Inputs stay 44px high with 6px corners [Proje]; HP uses 4px corners, the same
   as buttons. The 40px sort select differs too (purchase inputs match since SCRUM-134).
3. **`--danger` and `--sale-bg`.** Keep two reds (`#a32b12` for errors, `#b3262b` for discounts)
   or merge them into one.
4. **`--link`.** Stays `#174a8b` [Proje]; HP uses the primary color for links. Changing it to
   `#024ad8` would be 7.06:1 on white.
5. **Tints of the old accent.** `--ring-glow` (`rgba(23, 74, 139, 0.22)`) and `--halo`
   (`rgba(23, 74, 139, 0.13)`) are built from `#174a8b`. Retint them to `#024ad8` or keep them.
6. **Neutral colors from HP.** `--fg` `#222222` vs HP ink `#1a1a1a`, `--bg` `#f6f7f9` vs HP cloud
   `#f7f7f7`, `--line` `#dce0e6` vs HP hairline `#e8e8e8`, `--muted` `#505966` vs HP graphite
   `#636363` / charcoal `#3d3d3d`. All kept [Proje].
7. **Dark theme for new parts.** The product card shadow has no dark value: on the dark `--bg`
   it is barely visible, and the card stands out by its `--surface` fill alone (SCRUM-123
   screenshots). The discount badge uses the light colors and its edge is 2.52:1 on the dark
   surface.
8. **Dark theme button hover.** The fill stays `--accent` and the ring shows hover. A separate
   pressed token for dark could come later.
9. **Secondary button border.** Decided in SCRUM-134: a 1px `--field-line` edge drawn inside (4.83:1), as on the admin panel's Reject button; HP's 1px primary border is not used. The number stays so the numbers below do not change.
10. **Sizes outside the scale.** Field errors are 13px and home text 15px [Proje]; the scale is
    16 / 14 / 12.
11. **Badge weight.** "Bold" is written as 600, the heaviest loaded weight. 700 would need another
    font weight in `index.html`.
12. **Body line height.** 1.5 [Proje]; the login lead and the catalog text use it since SCRUM-134 (they had 1.55 and 1.6). HP's 1.38 is not used. The number stays so the numbers below do not change.
13. **Breakpoints in the code.** The cart switches at 576px (36rem); keep it or move it to 480. The
    product detail moved from 700px to 768px in SCRUM-134.
14. **Touch targets under 44px.** The home sort select (40px). The cart quantity and Remove buttons
    are 44px since SCRUM-138, the header's controls since SCRUM-123 (the SCRUM-164 header keeps them at
    44px). The full list is in
    "Migration status" (Touch targets).
15. **Header search and mega menu.** Decided in SCRUM-123 (two rows, a 200px search, a panel per
    top-level category) and replaced in SCRUM-164: one dark row, a search up to 560px and one Categories
    panel (see Header). The number stays so the numbers below do not change.
18. **Header colors and the avatar.** SCRUM-164 makes the header dark in both themes with new
    `--header-*` tokens and `#3b78f5` as the header's blue. White initials on `#3b78f5` would be 4.05:1,
    so the avatar and the cart count use dark `--header` text (4.75:1). Open: whether the light theme
    should get a light header back one day, and whether `#3b78f5` should become the dark theme's
    `--accent`.
16. **Manrope.** Could be considered later; nothing planned.
17. **Disabled button look.** Decided in SCRUM-134 (option A): an unavailable action such as "Out of
    stock" is the `Button` with `unavailable`, a `--line` fill with `--muted` text at full opacity
    (5.35:1 light, 5.59:1 dark), no new token. A busy button ("Adding…") keeps the `--accent` fill at
    opacity 0.7. The number stays so the numbers below do not change.

## Migration status

Target is this file. "Current" is what the code has on this branch. SCRUM-123 moved every token to
`frontend/src/styles/design-system.css`, added the type scale (`--type-*`), spacing (`--space-*`) and
corner (`--radius-*`) tokens and the shared `Button`, `Input`, `Card` and `Badge`, and rebuilt the
header, footer and `/products` product card on them. SCRUM-134 moved the remaining pages (login,
register, profile, cart, checkout, order confirmation, orders, deliveries, product page, wishlist,
dashboard, support and the `/products` page itself) to the tokens and shared parts, added `Modal`,
`Toast`, the secondary and unavailable `Button` and the form `Card`, and added
`scripts/verify_responsive_browser.py`. SCRUM-164 renamed the store to Siesta and rebuilt the header
(dark single row, Categories panel, typing search hint, name pill) with the motion tokens. What is still open
is the home page (SCRUM-126) and the items DESIGN.md marks [Belirsiz]; the rows below say which.

### Colors

| Token | Target (light) | Current (light) | File |
| --- | --- | --- | --- |
| `--accent` | `#024ad8` | `#024ad8` | `design-system.css` |
| `--accent-hover` | `#0e3191` | `#0e3191` | `design-system.css` |
| `--accent-fg` | `#ffffff` | `#ffffff` | `design-system.css` |
| `--bg` | `#f6f7f9` | `#f6f7f9` | `design-system.css`, `products.css` |
| `--surface` | `#ffffff` | `#ffffff` | `design-system.css`, `products.css`, `purchases.css`, `cart.css`, `orders.css` |
| `--fg` | `#222222` | `#222222` | `design-system.css`, `products.css` |
| `--muted` | `#505966` | `#505966` | `design-system.css`, `products.css`, `purchases.css`, `cart.css`, `orders.css` |
| `--line` | `#dce0e6` | `#dce0e6` | `design-system.css`, `products.css`, `purchases.css`, `cart.css`, `orders.css` |
| `--field-line` | `#6b7280` | `#6b7280` | `design-system.css`, `components/ui/Button.css`, `products.css` |
| `--link` | `#174a8b` | `#174a8b` | `design-system.css`, `products.css` |
| `--focus` | `#b66d00` | `#b66d00` | `design-system.css`, `products.css` |
| `--danger` | `#a32b12` | `#a32b12` | `design-system.css`, `products.css`, `orders.css` |
| `--ok` | `#1a7f37` | `#1a7f37` | `design-system.css` |
| `--ok-fg` | `#1a7f37` (dark `#3fb950`) | Matches; in-stock text on the product list, product page and wishlist | `design-system.css`, `products.css` |
| `--header` | `#0a0f17` (both themes, SCRUM-164) | `#0a0f17` | `design-system.css`, `site-header.css` |
| `--header-fg` | `#ffffff` | `#ffffff` | `design-system.css`, `site-header.css` |
| `--header-fg-soft` | `#cfd5df` | `#cfd5df` | `design-system.css`, `site-header.css` |
| `--header-hover` | `rgba(255, 255, 255, 0.12)` | `rgba(255, 255, 255, 0.12)` | `design-system.css`, `site-header.css` |
| `--header-panel`, `--header-line`, `--header-accent`, `--header-accent-ring`, `--header-danger`, `--header-scrim` | `#111826`, `#2f3b50`, `#3b78f5`, `rgba(59, 120, 245, 0.28)`, `#ff8a73`, `rgba(10, 15, 26, 0.5)` | Match (SCRUM-164) | `design-system.css`, `site-header.css` |
| `--footer` | `#1f2937` | `#1f2937` | `design-system.css`, `site-footer.css` |
| `--footer-fg` | `#ffffff` | `#ffffff` | `design-system.css`, `site-footer.css` |
| `--footer-fg-soft` | `#e5e7eb` | `#e5e7eb` | `design-system.css`, `site-footer.css` |
| `--sale-bg` | `#b3262b` | `#b3262b`; used by `Badge`, which no page shows yet | `design-system.css`, `components/ui/Badge.css` |
| `--sale-fg` | `#ffffff` | `#ffffff`; used by `Badge` | `design-system.css`, `components/ui/Badge.css` |
| Dark tokens | Unchanged | As listed in Colors | `design-system.css`, `home.css` |
| Dark `--footer`, `--footer-fg`, `--footer-fg-soft` | `#0a0f17`, `#ffffff`, `#cfd5df` | `#0a0f17`, `#ffffff`, `#cfd5df` | `design-system.css` |

### Typography

| Item | Target | Current | File |
| --- | --- | --- | --- |
| Catalog and purchase font | Poppins / Open Sans | Matches on every page: the `.catalog-page` base is `body-md` with Poppins headings (SCRUM-134) | `products.css`, `cart.css`, `purchases.css`, `product-detail.css`, `wishlist.css` |
| Page title | 32px 600, line height 1.2 | Login, register, profile and the catalog pages match (SCRUM-134); home `clamp(24px, 3vw, 30px)` | `auth.css`, `products.css`, `home.css` |
| Product card title | 20px 600 Poppins | Matches | `products.css` |
| Price | 24px 500 Poppins | Matches: product card, product page, wishlist and purchase total | `products.css`, `product-detail.css`, `wishlist.css`, `purchases.css` |
| Order card title | 20px | Matches (`heading-sm`) | `orders.css` |
| Stock line | 12px 600 | Matches: product card and product page (with the count) | `products.css`, `product-detail.css` |
| Button label | Poppins 16px 500 | Matches: every button on a page is the shared `Button`; no plain-button rule is left | `components/ui/Button.css` |

### Components

| Item | Target | Current | File |
| --- | --- | --- | --- |
| Primary button height | 44px | Matches: `Button` 44px on every page | `components/ui/Button.css` |
| Primary button corners | 4px | Matches: `Button` 4px on every page | `components/ui/Button.css` |
| Primary button hover | Fill `--accent-hover` (light) | `Button` matches; login, register and profile add their ring glow and spotlight on top | `components/ui/Button.css`; `auth.css` |
| Secondary button | 44px, 4px corners | Matches: `Button` `variant="secondary"` (cart, checkout, deliveries, product page, wishlist, /products, the error box) | `components/ui/Button.css`, `products.css` |
| Header | Dark single row, 72px, 56px while scrolling down, sticky, 1px `--header-line` bottom | Matches (SCRUM-164) | `site-header.css`, `Header.jsx` |
| Header content | Siesta wordmark, Categories panel (API categories, pill, links, best-seller card), search with typing hint and Ctrl K, wishlist, name pill with account menu, cart count | Matches (SCRUM-164) | `Header.jsx`, `CategoryMenu.jsx`, `HeaderSearch.jsx`, `AccountMenu.jsx`, `lib/search-hints.js`, `lib/site-header.js`, `lib/role-routes.js` |
| Active nav link | 2px `--header-accent` underline | Matches | `site-header.css` |
| Motion tokens | `--ease-standard`, `--dur-fast`, `--dur-base` | Defined; used by the header only (other parts keep their own curves) | `design-system.css`, `site-header.css` |
| Store name | Siesta | Header, footer and every page title; the invoice PDF still says "Online Store" (backend, outside SCRUM-164) | `Header.jsx`, `Footer.jsx`, `pages/*.jsx`, `index.html` |
| Footer | `--footer` dark | Matches | `site-footer.css`, `Footer.jsx` |
| Product card | 16px corners, product shadow, 1:1 image, CTA at the bottom | Matches: `Card`, 1:1 image, "Add to cart" `Button`; the heart on the picture, one shared wishlist request, the picture's flight to the cart, `--star` stars and the view transition to the product page (SCRUM-184) | `components/ui/Card.css`, `products.css`, `product-transition.css`, `ProductCard.jsx`, `ProductCardHeart.jsx`, `hooks/useWishlistHeart.js`, `lib/wishlist-store.js`, `lib/product-transition.js` |
| Products page | Breadcrumb, title, status line, chips; 264px sidebar (category counts, brand, price, in stock, clear); category sections with their own sort and View all | Matches (SCRUM-165), search results heading and the header's × button included | `pages/ProductsPage.jsx`, `components/CatalogSidebar.jsx`, `CategorySection.jsx`, `lib/catalog-sections.js`, `products.css` |
| Product card spec row | One `body-sm` row | Matches: brand, or the first line of the description | `ProductCard.jsx`, `lib/product-display.js` |
| Discount badge | `--sale-bg`, 3px, 14px 600 | `Badge` matches; no page shows a discount yet | `components/ui/Badge.css` |
| Modal | Form card over `--backdrop`, focus kept inside, Escape and veil close | `Modal` matches (SCRUM-134); order cancel and the Discounts cancel use it | `components/ui/Modal.jsx`, `Modal.css` |
| Side sheet | 400px right panel over `--backdrop`, Modal behaviour | `Sheet` matches (SCRUM-172); Pricing's "Create discount" | `components/ui/Sheet.jsx`, `Sheet.css`, `useDialog.js` |
| Toast | `--surface` card, 3px tone line, 44px close, 5s, polite live region | `Toast` matches (SCRUM-134); Pricing and Discounts use it | `components/ui/Toast.jsx`, `Toast.css` |
| Admin panel | Menu, KPI cards, `Table`, review approval; the sales screens of SCRUM-172 | Matches (SCRUM-124, SCRUM-172) | `pages/AdminPanelPage.jsx`, `components/admin/`, `components/ui/Table.js`, `styles/admin.css` |
| Customer profile | Form cards, neutral note, 32px title and 44px button | Matches: `Card` (form), `Input` and `Button` (SCRUM-134) | `pages/ProfilePage.jsx`, `styles/profile.css`, `auth.css` |
| Purchase card | `--surface`, `--line` | Matches: `--surface`, 1px `--line`, `--shadow`, 10px corners | `purchases.css` |
| Purchase input | 44px, 6px, `--field-line` | Matches: the checkout fields are `Input`, as is the header search | `components/ui/Input.css` |
| Purchase message | `--danger-bg` / `--danger-fg` for errors | Matches: errors use the shared error state; the unused `.purchase-message` rules are gone | `request-states.css` |
| Product page | See Product page (SCRUM-185) | Matches: hero band, square picture with the stock pill and a 4-column thumbnail strip (sticky from 769px), quantity pill, flexible "Add to cart" and the heart, flights to the header, At a glance, Technical details next to the reviews (SCRUM-185) | `pages/ProductPage.jsx`, `components/ProductDetail.jsx`, `AddToCart.jsx`, `WishlistButton.jsx`, `ProductReviews.jsx`, `styles/product-detail.css`, `add-to-cart.css`, `reviews.css` |
| Wishlist | Product-card frame, `Button` | Matches: `Card`, secondary Remove `Button`, 44px title links (SCRUM-134); the look is still [Belirsiz] | `pages/WishlistPage.jsx`, `styles/wishlist.css` |
| Dashboard and support | Tokens, type scale, 44px links | Matches (SCRUM-134); the order status badge is the SCRUM-178 pill | `pages/DashboardPage.jsx`, `pages/RoleHomePages.jsx`, `styles/role-home.css` |
| Error box "Try again" | Secondary button | Matches: `ui-button ui-button--secondary` (SCRUM-134) | `components/RequestStates.js`, `styles/request-states.css` |
| Order status badge and step line | Decided (see Order status badges) | Matches: tinted pill with icon, connected step line, on the orders page and the dashboard (SCRUM-178) | `components/OrderStatus.js`, `order-status.css` |
| Rating stars and reviews | See Rating stars and reviews (SCRUM-185) | Matches on the product page: `--star` stars over `--line` ones, summary card with distribution bars, review cards, star radio group, `--warn` pending pill (SCRUM-185). The product card's rating line uses `--star` too (SCRUM-184) | `components/ProductReviews.jsx`, `ProductRatingSummary.jsx`, `reviews.css` |

### Layout and responsive

| Item | Target | Current | File |
| --- | --- | --- | --- |
| Breakpoints | 480 / 768 / 1024 / 1280 | 480 (form card, Modal, catalog, purchase, reviews, header, admin), 768 (product grid, product detail, header; the admin panel's `767.98px` is the same step), 1024 (product grid, admin), 1280 (admin); 576 (cart, open question 13) and 733 (home status, kept as a component threshold) | `components/ui/Card.css`, `components/ui/Modal.css`, `products.css`, `purchases.css`, `product-detail.css`, `reviews.css`, `site-header.css`, `admin.css`; `cart.css`, `home.css` |
| Touch targets | 44px | Matches everywhere but the home page: header, footer, card, cart and purchase-page buttons; order review links and the order and invoice PDF links; the product page's back, category and wishlist login links and quantity field; the wishlist title links; the dashboard section and order links; and the `/products` breadcrumb links, chips, sidebar category links, fields, "In stock only" row, buttons and card title links are 44px (SCRUM-134, SCRUM-165). Under 44px (`verify_responsive_browser.py`): home sort select 40px and coverflow panel link 21px (home page, SCRUM-126) | `home.css` |
| No sideways scroll | None at 375, 768, 1024 and 1280px | Matches on every route (`verify_responsive_browser.py`, 92 checks); with the SCRUM-164 header also at 360px (72 checks at 360, 768 and 1280px) | `scripts/verify_responsive_browser.py` |
| Max widths | Kept | 1280 / 1200 / 920 / 420px | `auth.css`, `home.css`, `products.css`, `purchases.css` |
| Product card shadow | `0 2px 8px rgba(26, 26, 26, 0.08)` | Matches, through `Card` | `design-system.css`, `components/ui/Card.css` |


## Category photography and product metadata — 11 December 2026

The home category cards use up to three existing manufacturer product photos per
category, including its descendants, preferring different brands/models rather
than colour variants. Photography sits on a pale blue neutral stage; category
name and real product count are centered below, without an extra arrow. Cards use five columns
on desktop, three on tablet and two on mobile. Existing SVG category art/initials
remain fallbacks when images are unavailable. These are category-level groupings,
not product recommendations or new promotional campaigns; source image credits
remain in IMAGE-CREDITS.md. Reduced motion disables the hover lift.

Product details use a rounded category link with a chevron, followed by a quiet
“by Brand” signature. Category and brand retain their natural capitalization;
normal-state underlines, forced lowercase and wide tracking are removed. The
category link retains its 44px target, keyboard focus and real category-ID route.


Catalog breadcrumbs use rounded secondary links, decorative chevron separators
and an unlinked current-page label. Product details use a matching rounded back
link with a small arrow icon. Both keep their real destinations, 44px touch targets
and keyboard focus; normal-state underlines are removed.


## Storefront finishing pass — 11 December 2026

Section headings group their title and supporting copy together. Section actions
use rounded secondary links with a decorative chevron; document/order actions
use matching secondary controls. Links use color, weight, hover surfaces and
visible keyboard focus rather than browser underlines. Header current-location
states retain aria-current and an accent color; sale-price strike-throughs stay.
Shared button/field/card radii are softened consistently across the application.

The home hero prioritizes phone/laptop/audio photography and lists only supported
features (stock visibility, PDF invoices, order tracking). Its blue backdrop and
restrained decorative ring carry the Siesta identity in both themes. Product
cards gain subtle edges and the catalog filters a distinct panel. No commerce,
authentication, pricing or delivery behavior changes in this finishing pass.
