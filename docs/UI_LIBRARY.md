# UI library ledger

The approved UI stack for Repoint. This file records the pick, the reason and
the components actually installed; `DESIGN.md` owns the visual contract.

## Tailwind CSS (chosen 2026-12-16, issue #1; re-baselined in issue #2)

- Why: the UI is server-rendered EJS with no React or Next.js. Tailwind is the factory's required styling foundation for a web frontend and matches the existing template style.
- Version: **Tailwind CSS 4.3.5**, installed as `tailwindcss@4.3.5` plus `@tailwindcss/cli@4.3.5`.
- Entry: `src/dashboard/styles/app.css` (`@import "tailwindcss"`), compiled by `npm run build:css` into `public/css/app.css` (generated, not committed).
- Theme: the DESIGN.md tokens live in one `@theme static` block; dark mode overrides the same `--color-*` names under `[data-theme="dark"]`.

## Preline (chosen 2026-12-16, issue #1; re-baselined in issue #2)

- Why: no React means the `ui` skill routes this repo to the plain-Tailwind lane, where Preline is the approved library. It supplies accessible markup patterns without adding a client-side framework.
- Version: **Preline 5.1.0**, installed with `npm install preline@5.1.0`.
- Entry: `src/dashboard/styles/app.css` imports `preline/variants.css` only. Preline's own theme palette is not imported; every pattern is restyled with the DESIGN.md tokens.
- Installed components (free blocks only): navbar/header, dropdown, card, button, alert, badge, form controls (input, label, hint), modal, skeleton.
- Login page (`/login`, issue #5): reuses the card, button and alert patterns above; no new component or library. The GitHub control is a primary-button link with a click-time `Redirecting...` label from `public/js/login.js`.
- JavaScript: no Preline JS plugin is bundled. The account-menu dropdown uses Preline's `.hs-dropdown*` markup and `hs-dropdown-open` variant, driven by the first-party `public/js/account-menu.js` disclosure script (toggle, outside click, Escape, focus return, focusout close).
- Dashboard (`/dashboard`, issue #8): reuses the installed navbar, card, form-controls, button, alert, badge, skeleton and table patterns - no new library and no `@ui-sdk` layer. The create form posts JSON through `public/js/create-link.js`; the link list is one semantic table that stacks into cards below `sm`.
- Link detail (`/links/:slug`, issue #10): reuses the same Preline free patterns - breadcrumb, card, form controls, button, alert, badge and table - plus the responsive stacked-row pattern from the dashboard list. No new library, no `@ui-sdk` layer and no Preline JS. The repoint form is `public/js/repoint-link.js`; the health confirmation is inline (warning alert + explicit checkbox) because the acceptance contract needs the checkbox in the form. The delete dialog (issue #11) reuses the Preline modal layout on a native `<dialog>` element, driven by first-party `public/js/delete-dialog.js`; no Preline plugin bundle and no `@ui-sdk` layer.
- Link expiry (issue #12): reuses the installed form controls (`datetime-local`), badge and alert patterns on the dashboard list, link detail and the public expired page. No new library, no Preline Pro block and no `@ui-sdk` behavior layer; `public/js/create-link.js` only converts the UTC form value and maps `invalid_expiry` back to its field.
- Analytics (issue #16): reuses the installed Preline free patterns - card, form controls, button, badge, alert, skeleton - for the filter bar, summary cards and chart card on `/links/:slug`. The chart itself is hand-rolled SVG (Preline ships no chart widget) styled with the DESIGN.md chart tokens; the segmented kind control is Tailwind `peer`/`peer-checked` on radio labels, not a new component. `public/js/filter-form.js` only adds the loading/disabled state to the plain GET filter forms. No new library and no `@ui-sdk` layer.
- Analytics range-cap note (issue #95): reuses the installed `alert` pattern on `/links/:slug` for the `Showing the last year only` note when the default analytics range hides hits. No new library, no Preline JS bundle and no `@ui-sdk` layer.
- Raw hits and export (issue #17): reuses the same free patterns - card, table, form controls, button, badge, alert, skeleton - for the collapsible raw-hit card and its filter bar. The disclosure is a native `<details open>`, the export controls are plain links to the owner-only CSV/JSON routes, and `public/js/filter-form.js` only adds the loading/disabled state to any `[data-filter-form]`. No new library, no Preline JS bundle and no `@ui-sdk` layer.
- QR downloads (issue #19): reuses the installed Preline button and dropdown styling for the `QR SVG` / `QR PNG` action group on dashboard rows and the link-detail summary. From `sm` up it is a plain anchor pair; below `sm` it is a native `<details>` disclosure with the Preline menu panel, driven by first-party `public/js/qr-actions.js` (busy state, blob download, `QR failed` toast). `qrcode` is a server-side encoder in `src/links/qr.ts`, not a UI library. No new library, no Preline JS bundle and no `@ui-sdk` layer.
- Repoint allowance display (issue #74): reuses the installed table, summary and form-control text patterns on the dashboard list and link detail; an uncapped plan renders `Unlimited` / `Unlimited repoints` in the same mono slot. No new library, no Preline JS bundle and no `@ui-sdk` layer.
- Account sessions (`/account/sessions`, issue #63): reuses the installed card, table, badge, button, alert and form-control patterns for the live-session list and its revoke actions. Revocation is plain HTML forms guarded by the existing CSRF hook; no new library, no Preline JS bundle and no `@ui-sdk` layer.
- Rate-limited browser forms (issue #135): the session revoke forms render the shared error page and the sign-in limits render the login card with a danger alert, instead of bare JSON. Reuses the installed error/alert/button patterns; `/api/*` keeps its JSON 429. No new library, no Preline JS bundle and no `@ui-sdk` layer.

## Not used

- `components.json` does not apply: it is a shadcn/React registry artifact and this is an EJS app, not React/Next.
- No `@ui-sdk/*` behavior layer: no custom composite widget in this lap needs one.
- No Preline Pro block: free blocks only, never vendor paid or license-gated components.
- No MCP server, no second component library, no React/Next migration.
