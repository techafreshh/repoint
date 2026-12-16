# UI library ledger

## Preline UI (chosen 2026-12-16, issue #1)

- **Why:** the dashboard is server-rendered EJS + Tailwind CSS v4 with no React, so the
  `ui` skill routes this repo to the plain-Tailwind lane and Preline. It provides
  copyable, accessible markup patterns without adding a client-side framework.
- **Installed:** `npm install preline` (5.1.0). `src/styles/app.css` imports
  `preline/variants.css`; component markup follows the free Preline docs.
- **Used this lap:** navbar/header, card, input + label, button, badge and alert
  patterns - free components only. No Preline Pro/🔥 block and no Preline JS plugin
  (nothing interactive needs it yet).
- **Theme:** Preline markup is restyled with the DESIGN.md tokens; Preline's own
  theme palette is not imported.
- **No `components.json`:** that file is a shadcn/React registry artifact; this repo
  is EJS.
- **No `@ui-sdk` behavior layer:** this lap has no custom composite widget that needs
  headless behavior.
