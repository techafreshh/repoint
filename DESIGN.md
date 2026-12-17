# DESIGN.md - Repoint

Visual source of truth for the Repoint dashboard. Derived from the PRD and the
operator's design answers. This is an original identity - no brand is imitated.

## 1. Visual direction

**Minimal dev-tool, data-first.** The product is a link, a redirect and a log.
The UI should feel like a well-kept instrument: quiet surfaces, one signal
accent, monospaced where the data is machine-shaped (slugs, URLs, hashes,
timestamps), generous vertical rhythm, and no decoration that does not carry
information.

- Density over airiness on data screens; airiness on forms and empty states.
- One accent color. Color is reserved for state (health, bot/human, warnings).
- Charts are thin, labeled and honest; no 3D, no gradients, no drop shadows.
- Numbers are tabular. Tables are the raw truth; the chart is a view.

## 2. Color tokens

Semantic tokens only; components never use raw hex. Light and dark are first
class, following the OS preference with a manual toggle persisted locally.

Quick reference (light / dark):

- Background: #FBFBFA / #0B0C0F
- Surface: #FFFFFF / #12141A
- Text: #16161A / #ECEDEF
- Accent: #2D5BFF / #6B8CFF
- Success: #1A7F4B / #3DDC97
- Warning: #B45309 / #F5A623
- Danger: #C13333 / #FF6B6B

### Light

| Token | Value | Use |
|---|---|---|
| `--bg` | `#FBFBFA` | Page background |
| `--surface` | `#FFFFFF` | Cards, panels |
| `--surface-2` | `#F4F4F2` | Table stripes, code blocks |
| `--border` | `#E4E4E0` | Default borders, dividers |
| `--border-strong` | `#CFCFC8` | Focused inputs, table header rule |
| `--text` | `#16161A` | Primary text |
| `--text-muted` | `#6B6B66` | Secondary text, captions |
| `--accent` | `#2D5BFF` | Primary action, links, active nav |
| `--accent-hover` | `#1E45D6` | Hover/pressed |
| `--accent-contrast` | `#FFFFFF` | Text on accent |
| `--success` | `#1A7F4B` | Healthy target |
| `--warning` | `#B45309` | Health warning, last repoint |
| `--danger` | `#C13333` | Errors, expired, blocked |
| `--info` | `#0B6FA4` | Neutral notices |

### Dark

| Token | Value | Use |
|---|---|---|
| `--bg` | `#0B0C0F` | Page background |
| `--surface` | `#12141A` | Cards, panels |
| `--surface-2` | `#191C24` | Table stripes, code blocks |
| `--border` | `#262A33` | Default borders, dividers |
| `--border-strong` | `#3A404D` | Focused inputs, table header rule |
| `--text` | `#ECEDEF` | Primary text |
| `--text-muted` | `#9AA0AA` | Secondary text, captions |
| `--accent` | `#6B8CFF` | Primary action, links, active nav |
| `--accent-hover` | `#86A1FF` | Hover/pressed |
| `--accent-contrast` | `#0B0C0F` | Text on accent |
| `--success` | `#3DDC97` | Healthy target |
| `--warning` | `#F5A623` | Health warning, last repoint |
| `--danger` | `#FF6B6B` | Errors, expired, blocked |
| `--info` | `#5BC0EB` | Neutral notices |

### Chart series

| Token | Light | Dark | Meaning |
|---|---|---|---|
| `--chart-human` | `#2D5BFF` | `#6B8CFF` | Human clicks |
| `--chart-bot` | `#9CA3AF` | `#6B7280` | Bot / preview hits |
| `--chart-dupe` | `#C4B5FD` | `#4C1D95` | Duplicates |
| `--chart-swap` | `#B45309` | `#F5A623` | Target swap marker |

Color is never the only signal: every state also carries an icon or a label.

### CSS custom properties (canonical)

```css
:root {
  --bg: #FBFBFA;
  --surface: #FFFFFF;
  --surface-2: #F4F4F2;
  --border: #E4E4E0;
  --border-strong: #CFCFC8;
  --text: #16161A;
  --text-muted: #6B6B66;
  --accent: #2D5BFF;
  --accent-hover: #1E45D6;
  --accent-contrast: #FFFFFF;
  --success: #1A7F4B;
  --warning: #B45309;
  --danger: #C13333;
  --info: #0B6FA4;
  --chart-human: #2D5BFF;
  --chart-bot: #9CA3AF;
  --chart-dupe: #C4B5FD;
  --chart-swap: #B45309;
}

[data-theme="dark"] {
  --bg: #0B0C0F;
  --surface: #12141A;
  --surface-2: #191C24;
  --border: #262A33;
  --border-strong: #3A404D;
  --text: #ECEDEF;
  --text-muted: #9AA0AA;
  --accent: #6B8CFF;
  --accent-hover: #86A1FF;
  --accent-contrast: #0B0C0F;
  --success: #3DDC97;
  --warning: #F5A623;
  --danger: #FF6B6B;
  --info: #5BC0EB;
  --chart-human: #6B8CFF;
  --chart-bot: #6B7280;
  --chart-dupe: #4C1D95;
  --chart-swap: #F5A623;
}
```

## 3. Typography

- **UI:** `Inter`, fallback `ui-sans-serif, -apple-system, "Segoe UI", sans-serif`.
- **Data:** `JetBrains Mono`, fallback `ui-monospace, "Cascadia Code", Consolas, monospace`.
  Used for slugs, URLs, target versions (`v2`), visitor hashes, timestamps,
  status codes and the raw-hit table.

| Role | Size | Line height | Weight |
|---|---|---|---|
| Page title | 24px / 1.5rem | 32px | 600 |
| Section title | 18px / 1.125rem | 26px | 600 |
| Card title | 15px | 22px | 600 |
| Body | 14px | 21px | 400 |
| UI label / button | 13px | 18px | 500 |
| Caption / meta | 12px | 16px | 400 |
| Stat value | 28px | 32px | 600, tabular |

Rules: no text below 12px; `font-variant-numeric: tabular-nums` on all numbers;
never set a paragraph in mono; truncate URLs with a middle ellipsis and expose
the full value in `title` and on the detail page.

## 4. Layout & spacing

- 4px base grid: `4, 8, 12, 16, 24, 32, 48, 64`.
- Dashboard max width `1200px`, centered, `24px` side padding (`16px` on mobile).
- Form/detail reading column max width `720px`.
- Vertical rhythm: section gap `32px`, card gap `16px`, field gap `12px`.
- Radii: `6px` inputs/buttons, `10px` cards, `999px` badges.
- Borders carry structure; shadows are avoided except a single `0 1px 2px`
  hairline on menus/popovers.
- Tables: sticky header on scroll, `12px 16px` cells, right-aligned numerics,
  zebra via `--surface-2` only on wide tables.

## 5. Components

- **Button** - primary (accent fill), secondary (surface + border), ghost
  (text only), danger (danger fill, destructive confirmations only). Height
  `32px` (sm `28px`, lg `36px`); icon + label with `8px` gap.
- **Input / Select** - `32px` height, `--surface` fill, `--border`, focus ring
  `2px` `--accent` at 40% opacity. Error text in `--danger`, helper in muted.
- **Link card** - slug in mono, current target truncated, health badge,
  repoints remaining, total human clicks. Clicking opens the detail.
- **Health badge** - `ok` (success dot + "ok"), `warn` (warning triangle),
  `error` (danger octagon), `unknown` (muted question). Always a text label.
- **Version chip** - `v1`, `v2` in mono on `--surface-2`, swap marker chip in
  `--chart-swap`.
- **Stat** - label above, value below in 28px tabular; optional delta in
  success/danger.
- **Chart** - thin 2px lines, no grid except a dashed baseline, axis labels in
  12px mono muted, vertical swap markers with a `v1 -> v2` label, hover
  tooltip that shows timestamp, version and count.
- **Raw-hit table** - mono, one row per hit, bot rows tinted and labeled,
  duplicates labeled, columns: time, status, method, device, bot, version,
  referer, UA (truncated). Filters above; export buttons to the right.
- **Empty state** - one sentence explaining what would appear and why the
  data may be empty (e.g. "hits appear here within seconds of a click").
- **Toast** - bottom right, `4s`, success/info/danger.
- **Dialog** - for repoint confirmation and destructive actions; never for
  plain info.

## 6. Motion

- Micro-transitions `120ms ease-out` (hover, focus, toggle), `180ms` for panels.
- The swap marker appears instantly on a new version; no animated re-draw.
- Charts animate line draw at most once per page load, `300ms`, and only when
  `prefers-reduced-motion: no-preference`.
- No spinners longer than `200ms` without a label; use skeleton rows for tables.
- Respect `prefers-reduced-motion` everywhere.

## 7. Responsive

- Breakpoints: `sm 640px`, `md 768px`, `lg 1024px`, `xl 1280px`.
- Desktop-first dashboard; below `md`: single column, nav collapses to a top
  bar, tables scroll horizontally inside their own container, chart height
  `200px`.
- The raw-hit table never wraps a row; it scrolls.
- Touch targets `>= 40px` on mobile.

## 8. Accessibility

- WCAG AA contrast for text and UI states; verify with the axe gate.
- Visible focus ring on every interactive element; full keyboard access.
- Charts have a text alternative (the underlying table / export).
- Error messages are associated with their fields.
- No meaning conveyed by color alone.

## 9. Do / Don't

**Do**
- Put the slug and the current target at the top of every detail page.
- Show "N of 3 repoints left" next to the repoint control.
- Label every bot hit and every duplicate; never hide raw rows.
- State what a click does not prove, in one short sentence near the chart.
- Use mono for anything a user might copy.

**Don't**
- Don't use more than one accent color, gradients, glassmorphism or heavy shadows.
- Don't use emoji as icons or exclamation marks for errors.
- Don't animate numbers counting up.
- Don't show a "unique visitors" number without its same-day caveat.
- Don't render user-supplied URLs or user-agents without escaping.
- Don't copy another product's look, palette or typography.

## 10. Voice

Short, factual, calm. "Repointed to v3. 2 of 3 repoints left." Not "Oops! You
ran out of magic." Errors say what happened and what to do next. The analytics
copy always separates what was measured from what was inferred.
