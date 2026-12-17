# UI library ledger
## Preline (chosen 2026-12-16, issue #1)
- Why: the UI is server-rendered EJS + Tailwind CSS v4 with no React, so the `ui` skill routes this repo to the plain-Tailwind lane, where Preline is the approved library. It ships accessible, copyable markup patterns without adding a client-side framework.
- Installed: `npm install preline` (5.1.0); `src/styles/app.css` imports `preline/variants.css`. Free patterns only - navbar/header, card, input + label, button, badge and alert - used by `views/partials/header.ejs`, `views/home.ejs`, `views/dashboard.ejs` and `views/not-found.ejs`. No Preline Pro block and no Preline JS plugin.
- Theme: the DESIGN.md tokens are defined in `src/styles/app.css`; Preline markup is restyled with them and Preline's own theme palette is not imported. `components.json` (a shadcn/React registry artifact) and a `@ui-sdk` behavior layer are not applicable: this is an EJS repo and no custom composite widget needs one in this lap.
