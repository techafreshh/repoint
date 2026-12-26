# UI library ledger

The approved UI stack for Repoint. This file records the pick, the reason and the
components actually installed; `DESIGN.md` owns the visual contract.

## techa-ui (chosen 2026-12-20, operator decision)

- Why: the operator judged the first EJS UI inadequate and asked for techa-ui
  across the product. It is the house suite (`@techa/app-ui` app components,
  `@techa/blocks` marketing blocks) of React 18+ / Tailwind v4 source files.
- License: Repoint is the operator's own product (Teza/Techa), covered by the
  operator's React Bits Pro license. Never vendor into a client repo without
  confirmed license coverage.
- Source: the private registry `https://npm.techa.pro`, vendored as editable
  source with
  `npx --yes --registry=https://npm.techa.pro @techa/cli add <Name> --dir web/src/components/techa`.
- Vendored components:
  - `AppShell1` (`app-ui/app-shell`) - the app's shell: sidebar navigation,
    mobile navigation overlay, account menu and theme toggle. Its demo content
    was replaced with Repoint's routes and a routed outlet. Repoint edits:
    React Router `NavLink`s instead of full-page anchors, a `h-dvh` layout so
    the shell fills the viewport, a section-context header (`Repoint /
    Dashboard`, and `Repoint / Docs` on every `/docs/*` path), the privacy
    footer, overlay-close on navigation and route-change scroll reset. Demo
    table/shipment data was removed.
  - `Authentication1` (`app-ui/authentication`) - the sign-in card, adapted to
    Repoint's single GitHub provider, callback errors and the app's brand.
    Rendered standalone on `/login` (outside the shell) with the flat accent
    button; the demo email/password fields are gone.
  - `HeroSection36`, `Features6`, `HowItWorks4`, `Cta1`, `Footer1`
    (`blocks/*`) - the home page, section by section, with Repoint's copy and a
    link-version mock replacing the demo visuals. Repoint edits: removed the
    `--rb-section-min-h`/`100vh` sizing, replaced demo dead links and the
    oversized footer boxes, rebuilt `Footer1` on the semantic tokens and mapped
    all blocks onto the shared token palette (accent CTAs, semantic borders
    and text, no Unsplash assets). `Footer1`'s Evidence and Operations links
    now point at their real docs pages (`/docs/analytics`, `/docs/export`,
    `/docs/privacy`, `/docs/abuse`) instead of all landing on `/docs`.
- Shared files live in `web/src/components/techa/app-ui/shared/` and
  `web/src/components/techa/blocks/shared/` and keep their `../shared/...`
  import paths. Never rename, flatten or move them.
- Dark mode is class strategy: the existing `[data-theme="dark"]` attribute is
  declared as the `dark` variant in `web/src/styles/app.css`, matching the
  suite's `@custom-variant dark` requirement.
- `--rb-*` extension tokens (`--rb-accent`, `--rb-accent-fg`, `--rb-r-xs/sm/lg`)
  are defined once in `web/src/styles/app.css`: `--rb-r-sm: 8px` (controls),
  `--rb-r-lg: 12px` (cards), and the dark theme overrides `--rb-accent` /
  `--rb-accent-fg` to the DESIGN.md dark accent pair.
- Repoint's own app primitives (`web/src/components/ui/controls.tsx`) and
  pages are not extra techa components: they read the same semantic tokens
  (`bg-surface`, `border-border`, `text-ink`, `text-muted`, `bg-accent`,
  `rounded-control`, `rounded-card`) exposed by `web/src/styles/app.css`.
- Self-hosted fonts: `public/fonts/inter-latin-var.woff2` (Inter variable,
  weights 400-700) and `public/fonts/jetbrains-mono-latin-var.woff2`
  (JetBrains Mono variable, 400-600), both under the SIL Open Font License
  1.1, loaded with `@font-face` from `/static/fonts/` in both the SPA and the
  server-rendered stylesheets.

## React + Vite (chosen 2026-12-20)

- React 19, React Router 7, Vite 8, `@vitejs/plugin-react`, `@tailwindcss/vite`.
- The SPA lives in `web/`, builds to `public/spa` under the `/static/spa/` base
  and is served by Fastify's existing `@fastify/static` mount (root `public`,
  prefix `/static/`) - no extra Fastify plugin. `assetsInlineLimit: 0` keeps the
  CSP's `img-src 'self'` intact.
- The redirect path and its 404/410 pages stay server-rendered EJS; the SPA
  document is served only for the app and public pages, behind the same
  server-side session guards as before.

## Tailwind CSS (chosen 2026-12-16, issue #1; re-baselined in issue #2)

- Why: Tailwind is the factory's required styling foundation for a web frontend and matches the techa-ui component source. The SPA and the remaining server-rendered pages share one design-system definition.
- Version: **Tailwind CSS 4.3.5**, installed as `tailwindcss@4.3.5` plus `@tailwindcss/cli@4.3.5` and `@tailwindcss/vite@4.3.5`.
- Entries: `src/dashboard/styles/app.css` for the remaining server-rendered pages (compiled by `npm run build:css` into `public/css/app.css`, generated, not committed) and `web/src/styles/app.css` for the SPA (compiled by the Vite build). Both mirror the same `@theme static` tokens, base element styles and component classes (`card`, `field`, `label`, `hint`, `badge`, `alert`, `skeleton`, `nav-link`, `menu-item`, `btn`), plus the `@font-face` declarations.
- Theme: the DESIGN.md tokens live in one `@theme static` block; dark mode overrides the same names under `[data-theme="dark"]`.

## Preline (chosen 2026-12-16, issue #1; re-baselined in issue #2)

- Why: no React means the `ui` skill routes this repo to the plain-Tailwind lane, where Preline is the approved library. It supplies accessible markup patterns without adding a client-side framework.
- Version: **Preline 5.1.0**, installed with `npm install preline@5.1.0`.
- Entry: `src/dashboard/styles/app.css` imports `preline/variants.css` only. Preline's own theme palette is not imported; every pattern is restyled with the DESIGN.md tokens.
- Installed components (free blocks only): navbar/header, dropdown, card, button, alert, badge, form controls (input, label, hint), modal, skeleton.
- Scope: after the 2026-12-20 SPA move, Preline markup remains only in the server-rendered shell (`src/dashboard/layout.ejs` + `components/`) used by the public error pages; the SPA does not import Preline.
- JavaScript: no Preline plugin is bundled. `public/js/theme.js` sets the theme before first paint (the SPA document loads it too), `public/js/account-menu.js` drives the EJS shell's account-menu disclosure (toggle, outside click, Escape, focus return, focusout close), and `public/js/app.js` drives the shell's theme toggle.

## components.json (added 2026-12-26, issue #170)

- Why: the UI contract gate requires a shadcn-compatible registry file at the
  repo root for React/Next UI changes. It declares the SPA's Tailwind entry
  (`web/src/styles/app.css`), the `web/src` aliases and the approved `@coss`
  registry (`https://raw.githubusercontent.com/cosscom/ui/main/apps/ui/public/r/{name}.json`).
- Installed from it: none yet. techa-ui stays the vendored suite; a coss
  primitive is added through `npx shadcn@latest add @coss/<name>` only when a
  screen needs one, and is recorded here with that reason.

## Not used

- No `@ui-sdk/*` behavior layer.
- No second component library: techa-ui is the only vendored suite.
- No MCP server for UI work.
