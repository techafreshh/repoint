# DESIGN.md - Repoint

Visual source of truth for the Repoint web UI. Derived from the PRD and the
operator's design direction. This is an original identity - no brand is imitated.

> **Status:** current. Issue #2 defined the original palette; the 2026-12-20
> operator decision re-baselined the product on the techa-ui suite (React SPA),
> and this file now records that look. `docs/UI_LIBRARY.md` records the installed
> libraries and components.

## 1. Visual direction

**Calm developer utility, data-first, in the techa-ui language.** The product is
a link, a redirect and a log. The UI should feel like a well-kept instrument:
white and neutral surfaces, ink text, one indigo action color, evidence colors
only where they carry state, dense readable tables, and no marketing gradients.
The React SPA in `web/` is the product UI; the server-rendered error pages keep
the same token vocabulary.

- Density over airiness on data screens; airiness on forms and empty states.
- One accent color. Color is reserved for state (health, bot/human, warnings).
- Charts are thin, labeled and honest; no 3D, no gradients, no drop shadows.
- Numbers are tabular. Tables are the raw truth; the chart is a view.
- Borders carry structure. Shadows are avoided except one hairline on menus.

## 2. Color tokens

Semantic tokens only; components never use raw hex. The thirteen `--color-*`
names below are the canonical contract. Dark mode is an extension that
overrides the same names, not a second vocabulary.

### Canonical palette (light)

The 2026-12-20 techa-ui re-baseline: neutral surfaces from the suite's
`neutral` scale, its indigo accent, and the unchanged chart series colors.

```css
@theme {
  --color-bg: #FAFAFA;
  --color-surface: #FFFFFF;
  --color-ink: #171717;
  --color-muted: #525252;
  --color-border: #E5E5E5;
  --color-accent: #6366F1;
  --color-accent-ink: #FFFFFF;
  --color-success: #15803D;
  --color-warning: #B45309;
  --color-danger: #B91C1C;
  --color-chart-human: #2563EB;
  --color-chart-bot: #94A3B8;
  --color-chart-duplicate: #F59E0B;
}
```

`--color-accent` is the suite's `--rb-accent` extension token (the SPA also
defines `--rb-accent-fg` and `--rb-r-xs/sm/lg`).

| Token | Value | Use |
|---|---|---|
| `--color-bg` | `#FAFAFA` | Page background |
| `--color-surface` | `#FFFFFF` | Cards, header, menus, panels |
| `--color-ink` | `#171717` | Primary text |
| `--color-muted` | `#525252` | Secondary text, captions, hints |
| `--color-border` | `#E5E5E5` | Borders, dividers, skeletons |
| `--color-accent` | `#6366F1` | Primary action, links, active nav |
| `--color-accent-ink` | `#FFFFFF` | Text on accent |
| `--color-success` | `#15803D` | Healthy target |
| `--color-warning` | `#B45309` | Health warning, last repoint, scheduled expiry |
| `--color-danger` | `#B91C1C` | Errors, blocked, destructive actions |
| `--color-chart-human` | `#2563EB` | Human clicks |
| `--color-chart-bot` | `#94A3B8` | Bot / preview hits |
| `--color-chart-duplicate` | `#F59E0B` | Duplicate hits |

### Extensions

These are derived from the contract palette and exist so components never
invent a hex value:

| Token | Light | Use |
|---|---|---|
| `--color-surface-2` | `#F5F5F5` | Table stripes, hover fills, code blocks |
| `--color-border-strong` | `#A3A3A3` | Focused inputs, table header rule |
| `--color-accent-hover` | `#4F46E5` | Accent hover / pressed |
| `--color-scrim` | `rgb(23 23 23 / 0.5)` | Modal backdrop (dark mode `rgb(10 10 10 / 0.7)`) |

### Dark override

Dark mode follows the OS preference with a manual toggle persisted locally. It
overrides the same token names; it does not add a parallel set.

| Token | Dark |
|---|---|
| `--color-bg` | `#0A0A0A` |
| `--color-surface` | `#171717` |
| `--color-surface-2` | `#262626` |
| `--color-ink` | `#F5F5F5` |
| `--color-muted` | `#A3A3A3` |
| `--color-border` | `#262626` |
| `--color-border-strong` | `#404040` |
| `--color-accent` | `#818CF8` |
| `--color-accent-hover` | `#A5B4FC` |
| `--color-accent-ink` | `#171717` |
| `--color-success` | `#4ADE80` |
| `--color-warning` | `#FBBF24` |
| `--color-danger` | `#F87171` |
| `--color-chart-human` | `#60A5FA` |
| `--color-chart-bot` | `#64748B` |
| `--color-chart-duplicate` | `#FBBF24` |

### Chart series

| Token | Meaning |
|---|---|
| `--color-chart-human` | Human clicks |
| `--color-chart-bot` | Bot / preview hits |
| `--color-chart-duplicate` | Duplicates |

Color is never the only signal: every state also carries an icon or a label.

## 3. Typography

- **UI:** `Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif`
- **Long-form reading and analytics caveats:** `ui-serif, Georgia, Cambria, "Times New Roman", serif`
- **Data:** `JetBrains Mono`, fallback `ui-monospace, "Cascadia Code", Consolas, monospace`.
  Used for slugs, URLs, target versions (`v2`), visitor hashes, timestamps,
  status codes and the raw-hit table.
- Both families are self-hosted as variable woff2 files in `public/fonts/`
  (served from `/static/fonts/`, keeping the CSP `font-src 'self'`), and both
  stylesheets declare them with `@font-face`.

Base size is `16px`. The scale is `14 / 16 / 20 / 24 / 32`:

| Role | Size | Line height | Weight |
|---|---|---|---|
| Caption / label / hint / badge | 14px | 20px | 400-500 |
| Body / card title | 16px | 24px | 400-600 |
| Section title | 20px | 28px | 600 |
| Page title | 24px | 32px | 600 |
| Display | 32px | 40px | 600 |

Rules: no text below 14px; `font-variant-numeric: tabular-nums` on all numbers;
never set a paragraph in mono; truncate URLs with a middle ellipsis and expose
the full value in `title` and on the detail page.

## 4. Layout and spacing

- **4px base grid:** `4, 8, 12, 16, 24, 32, 48, 64`.
- **1120px content container**, centered, with `16px` side gutters on mobile
  and `24px` from `sm` (640px) up.
- Form/detail reading column max width `720px`.
- Vertical rhythm: section gap `32px`, card gap `16px`, field gap `12px`.
- **Radii:** `8px` controls (buttons, inputs, menus, swatches) and `12px` cards;
  badges are fully rounded.
- Borders carry structure; the only shadow is a `0 1px 2px` hairline on menus.
- Tables: sticky header on scroll, `12px 16px` cells, right-aligned numerics,
  zebra via `--color-surface-2` only on wide tables. Tables scroll inside their
  own container; the page never scrolls sideways.

## 5. Components

The approved markup patterns come from Preline free blocks, restyled with the
tokens above (see `docs/UI_LIBRARY.md`).

- **Navbar / header** - brand, primary nav, theme toggle, account menu.
- **Dropdown** - the account menu; disclosure semantics (`aria-expanded`,
  `aria-controls`), Escape closes and returns focus, outside click closes,
  and focus leaving the menu closes it (Tab past the last panel item).
- **Button** - primary (accent fill), secondary (surface + border), ghost (text
  only), danger (danger fill for destructive actions). Height `40px` on mobile
  (touch target), `32px` from `sm`.
- **Input / label / hint** - `32-40px` height, `--color-surface` fill,
  `--color-border`, focus ring `2px` accent at 30% opacity. Error text in
  `--color-danger`, helper in muted.
- **Card** - the surface for every panel: `12px` radius, border, no shadow.
- **Alert** - inline status with a leading label; danger, warning and success
  variants. A live form error uses `role="alert"`; a static specimen is labeled
  and uses `role="note"`.
- **Badge** - health, version and expiry chips; always a text label (`ok`,
  `warn`, `error`, `unknown`, `Expires ...`, `Expired`), never color alone. A
  scheduled expiry uses the warning badge because something will change; an
  expired link uses the neutral muted badge because it is a settled past state,
  not an error the owner must act on (the issue #12 contract overrides the
  earlier danger-token reading).
- **Skeleton** - loading skeleton shapes, `aria-hidden`, `animate-pulse`
  with `motion-reduce:animate-none`.
- **Link card** - slug in mono, current target truncated, health badge,
  repoints remaining, total human clicks. Clicking opens the detail.
- **Stat** - label above, value below in 32px tabular; optional delta in
  success/danger.
- **Chart** - thin 2px lines, no grid except a dashed baseline, axis labels in
  14px mono muted, vertical swap markers with a `v1 -> v2` label, hover tooltip
  showing timestamp, version and count.
- **Raw-hit table** - mono, one row per hit, bot rows tinted and labeled,
  duplicates labeled. A collapsible card (`<details open>`) sits below
  analytics with the same date/kind/version filters, `Export CSV` and
  `Export JSON` buttons, a latest-window table and stacked card rows below
  `sm` - the export always carries the whole log.
- **QR actions** - compact `QR SVG` / `QR PNG` secondary-button group beside the short URL on dashboard rows and the link-detail summary. Below `sm` it collapses into a `QR` disclosure with an in-flow menu panel; controls go busy/disabled while generating and a failure shows the danger `QR failed` toast.
- **Docs page** - the docs layout owns one wrapped sub-nav (Overview, Analytics,
  Raw export, Privacy, Abuse contact, Design reference) and each document owns
  its content. Prose sits in a 720px reading column in the serif face; field
  names and copyable values stay mono. The active sub-nav item is the only
  interactive state (`aria-current` from `NavLink`).
- **Toast** - bottom right, `4s`, success/info/danger.
- **Dialog** - for destructive actions; the repoint health confirmation is an
  inline warning alert with an explicit checkbox, not a dialog. The delete-link
  dialog is a native dialog element with the Preline modal layout: a danger-tinted
  card opens it, the body explains the immediate removal, and the confirm
  button stays disabled until the owner types the exact slug. At 360px the
  dialog is `calc(100% - 2rem)` wide, scrolls internally and stacks its footer
  buttons so nothing scrolls sideways.

## 6. Motion

- Micro-transitions are **150ms ease-out** (hover, focus, menu, toggle).
- Exact properties only - never `transition: all`.
- Every transition respects `prefers-reduced-motion` (`motion-reduce:*`).
- The swap marker appears instantly on a new version; no animated re-draw.
- Charts animate line draw at most once per page load, `300ms`, and only when
  `prefers-reduced-motion: no-preference`.
- No spinners longer than `200ms` without a label; use skeleton rows for
  tables.

## 7. App shell & information architecture

Two HTML worlds share this contract:

- **The SPA** (`web/`) owns the app and public pages: `/`, `/login`,
  `/docs` (the documentation index, with `/docs/analytics`, `/docs/export`,
  `/docs/privacy`, `/docs/abuse` and `/docs/design`),
  `/dashboard`, `/links/:slug`, `/account/sessions`. Its shell is the vendored
  techa-ui `AppShell1` (`web/src/components/techa/app-ui/app-shell/AppShell1.js`):
  brand, primary nav using React Router links, section-context header, theme
  toggle, account menu and the privacy footer. It fills the viewport
  (`h-dvh`), with the sidebar fixed on desktop and the page content in its own
  scroll region. Pages live in `web/src/pages/` and `web/src/features/`.
- **`/login` is standalone**, outside the app shell: a centered auth card on
  the page background with its own brand header, theme toggle and footer, so
  signed-out visitors never see the workspace sidebar.
- **The server-rendered shell** (`src/dashboard/layout.ejs` + `components/`)
  remains only for pages on the redirect path - unknown slug (404), removed or
  expired link (410) - and the generic error page, so those stay fast and
  dependency-free.

The ASCII map below describes the SPA's information architecture.

```
+---------------+----------------------------------------------+
| Repoint       |  header: Repoint / section         theme     |
| Stable links  +----------------------------------------------+
|               |  main#main                                   |
| Workspace     |    /dashboard  -> your links, create form     |
|  Dashboard    |    /links/:slug -> summary, repoint, evidence |
|  Sessions     |    /account/sessions -> live sessions        |
|  Docs         |    /docs       -> documentation index         |
|  Home         |                                              |
| [ account ]   |                                              |
+---------------+----------------------------------------------+
| privacy statement                              self-hosted     |
+--------------------------------------------------------------+
```

`/login` (and `/auth/github` failure states) sit outside the shell as a
standalone centered sign-in card; the marketing page `/` also owns its own
header and footer (techa-ui blocks).

- Sidebar: brand `Repoint`, a `Workspace` nav group with `Dashboard`,
  `Sessions`, `Docs`, `Home`, and the account menu at the bottom.
- Below `lg` (1024px) the sidebar collapses behind the header's menu button,
  which opens the navigation overlay; following a link closes the overlay.
- Header: navigation button (mobile), brand (mobile), current section
  (`Repoint / <section>` on desktop), theme toggle.
- Link creation lives on Dashboard; per-link evidence lives on `/links/:slug`.
- `/links/:slug` is owner-only: the summary (short URL, current target, health,
  repoints left, expiry badge), the repoint form and the target history. A
  health warning is confirmed inline with a checkbox; the final repoint is
  flagged before the swap, and a used-up allowance disables the form with an
  upgrade hint. An expired link disables the repoint form with a stated reason
  and a `Link expired` notice. The danger zone at the bottom soft-deletes the
  link after a type-the-slug confirmation.
- `/:slug` is public: `302` to the active target while the link is live, `410`
  with a `This link was removed` page once its owner deletes it, `410` with a
  `This link has expired` page once its expiry passes, `404` when the slug never
  existed.
- `/login` hosts GitHub sign-in and is linked from the home hero and the
  signed-out account menu. A signed-in visitor is sent straight to Dashboard.
- Footer carries the privacy statement and links to the analytics,
  raw-export, privacy and abuse docs.
- `/dashboard` requires a session; signed-out visitors land on `/login`.
- `/account/sessions` is signed-in only: it lists each live session (this one vs others, signed in, last active, expires) and revokes one session or every other one. Revoking this session signs out.

## 8. States

Every screen reuses the same four-state vocabulary, but a screen shows only the
states it can reach. At rest the dashboard with no links shows Empty and
Disabled together; Loading appears only while a create is pending, when the
skeleton is revealed:

- **Loading** - skeleton card with pulsing shapes (`aria-hidden`) and a short
  sentence saying what is loading. It is hidden at rest and revealed only while
  a request is pending (a create on Dashboard, a filter submit on analytics and
  raw hits), then hidden again. At rest the dashboard with no links shows Empty
  and the create CTA together; Loading appears only while a create is pending.
- **Empty** - `No links yet`, one sentence explaining what will appear and why
  it may be empty, plus a create CTA. There is nothing to repoint yet, so the
  empty state offers no repoint control.
- **Error** - an alert that says what happened and what to do next. A live
  form error is `role="alert"`; a static specimen is labeled and `role="note"`.
  Create-form errors stay next to their input (code plus human copy) and are
  tied to it with `aria-invalid` and `aria-errormessage`; the target value is
  preserved so the user only fixes the wrong field.
- **Disabled** - the control stays visible, carries the `disabled` attribute
  and is explained with `aria-describedby` text. The expired repoint form is
  the current example: the reason is stated in the hint and the submit reads
  `Link expired`.

The sign-in screen (`/login`) uses the same vocabulary: the GitHub control is
replaced by a disabled button with a reason when `GITHUB_CLIENT_ID` /
`GITHUB_CLIENT_SECRET` are missing, its click-time loading label is
`Redirecting` with a trailing ellipsis, and a failed callback renders a
`role="alert"` danger alert
titled `Sign-in failed`.

## 9. Responsive behavior

- Breakpoints: `sm 640px`, `md 768px`, `lg 1024px`, `xl 1280px`.
- **360px rule:** at 360px the layout is one column, the nav is collapsed into
  the account menu, and the page has no horizontal scroll. Long values are
  `min-w-0`, `max-w-full`, `break-all` or `truncate`; tables and code scroll
  inside their own container.
- Dashboard link rows are one semantic table from `sm` (640px) up and stacked
  cards below it, so all fields stay readable at 360px without sideways scroll.
- QR actions use the same `sm` breakpoint: a button group on desktop, a `QR`
  disclosure below it, never a second row that forces horizontal scroll.
- Desktop is the dense view; mobile is the same information, stacked.
- Touch targets `>= 40px` on mobile.

## 10. Accessibility

- WCAG AA contrast for text and UI states.
- Visible focus ring on every interactive element; full keyboard access.
- All interactive controls have an accessible name; icon-only buttons use
  `aria-label`.
- Charts have a text alternative (the underlying table / export).
- Error messages are associated with their fields.
- No meaning conveyed by color alone.
- Motion respects `prefers-reduced-motion`.

## 11. Do / Don't

**Do**
- Put the slug and the current target at the top of every detail page.
- Show "N of 3 repoints left" next to the repoint control, or "Unlimited repoints" when the plan has no cap.
- Label every bot hit and every duplicate; never hide raw rows.
- State what a click does not prove, in one short sentence near the chart.
- Use mono for anything a user might copy.
- Use the 1120px container and the 4px grid for every screen.

**Don't**
- Don't use more than one accent color, gradients, glassmorphism or heavy shadows.
- Don't use emoji as icons or exclamation marks for errors.
- Don't animate numbers counting up.
- Don't show a "unique visitors" number without its same-day caveat.
- Don't render user-supplied URLs or user-agents without escaping.
- Don't copy another product's look, palette or typography.
- Don't introduce a second component library - techa-ui is the one vendored suite - and don't move the redirect path or its error pages into the React bundle.

## 12. Voice

Short, factual, calm. "Repointed to v3. 2 of 3 repoints left." Not "Oops! You
ran out of magic." Errors say what happened and what to do next. Analytics copy
always separates what was measured from what was inferred.
