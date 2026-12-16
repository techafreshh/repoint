# UI library ledger

## Preline (chosen 2026-12-16, issue #1)
- Why: Repoint's UI is server-rendered EJS + Tailwind CSS v4 with no React, so the `ui` skill routes this repo to the plain-Tailwind lane and Preline. It ships accessible, copyable markup patterns without adding a client-side framework.
- Installed: `npm install preline` (5.1.0). `src/styles/app.css` imports `preline/variants.css`; component markup follows the free Preline docs (navbar/header, card, input + label, button, badge, alert). No Preline Pro block and no Preline JS plugin.
- Theme: Preline markup is restyled with the DESIGN.md tokens; Preline's own theme palette is not imported.
- No `components.json`: that file is a shadcn/React registry artifact; this repo is EJS.
- No `@ui-sdk` behavior layer: no custom composite widget in this lap needs headless behavior.
