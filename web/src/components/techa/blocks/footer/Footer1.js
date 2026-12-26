// footer-1 — extracted from pro.reactbits.dev docs bundle.
// Compiled form kept verbatim: JSX appears as jsx()/jsxs() calls.
// Adapted to Repoint's semantic tokens and compact information architecture.
import { iconMap } from "../shared/icons.js";
import { makeIcon } from "../shared/LucideIcon.js";
import * as l from "react/jsx-runtime";
const i = { A: makeIcon(iconMap[81779]) };
const COLUMNS = [
  {
    title: "Product",
    links: [
      { text: "Dashboard", href: "/dashboard" },
      { text: "Docs", href: "/docs" },
      { text: "Sessions", href: "/account/sessions" },
    ],
  },
  {
    title: "Evidence",
    links: [
      { text: "Analytics", href: "/docs/analytics" },
      { text: "Raw export", href: "/docs/export" },
      { text: "GitHub repository", href: "https://github.com/techafreshh/repoint", external: !0 },
    ],
  },
  {
    title: "Operations",
    links: [
      { text: "Health check", href: "/healthz" },
      { text: "Privacy", href: "/docs/privacy" },
      { text: "Abuse contact", href: "/docs/abuse" },
    ],
  },
];
function a() {
  return (0, l.jsxs)("footer", {
    className: "w-full border-t border-border bg-surface px-4 py-12 sm:px-6 lg:px-8",
    children: [
      (0, l.jsx)("div", {
        className: "mx-auto w-full max-w-[1120px]",
        children: (0, l.jsxs)("div", {
          className: "grid grid-cols-1 gap-10 md:grid-cols-[1.6fr_1fr_1fr_1fr]",
          children: [
            (0, l.jsxs)("div", {
              className: "flex min-w-0 flex-col gap-4",
              children: [
                (0, l.jsxs)("div", {
                  className: "flex items-center gap-2.5",
                  children: [
                    (0, l.jsx)("span", {
                      "aria-hidden": "true",
                      className:
                        "flex size-8 items-center justify-center rounded-control bg-accent text-sm font-semibold text-accent-ink",
                      children: "R",
                    }),
                    (0, l.jsx)("span", {
                      className: "text-[15px] font-semibold tracking-[-0.015em] text-ink",
                      children: "Repoint",
                    }),
                  ],
                }),
                (0, l.jsxs)("p", {
                  className: "max-w-[34ch] text-sm/[22px] text-muted",
                  children: [
                    "One stable link,",
                    (0, l.jsx)("br", {}),
                    "whatever target is current.",
                  ],
                }),
                (0, l.jsx)("p", {
                  className: "max-w-[36ch] text-[13px]/[20px] text-muted",
                  children:
                    "Privacy: no raw IP addresses are stored; visitor hashes use a daily-rotated salt and hits expire on retention.",
                }),
              ],
            }),
            COLUMNS.map((column) =>
              (0, l.jsxs)(
                "div",
                {
                  className: "min-w-0",
                  children: [
                    (0, l.jsx)("h4", {
                      className: "text-[13px]/[18px] font-semibold tracking-[0.06em] text-ink uppercase",
                      children: column.title,
                    }),
                    (0, l.jsx)("ul", {
                      className: "mt-4 space-y-2.5",
                      children: column.links.map((link) =>
                        (0, l.jsx)(
                          "li",
                          {
                            children: (0, l.jsxs)("a", {
                              href: link.href,
                              className:
                                "inline-flex items-center gap-1 rounded-sm text-sm/[22px] text-muted transition-colors duration-150 ease-out hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent motion-reduce:transition-none",
                              children: [
                                link.text,
                                link.external &&
                                  (0, l.jsx)(i.A, {
                                    className: "h-3.5 w-3.5",
                                    strokeWidth: 1.75,
                                  }),
                              ],
                            }),
                          },
                          link.text,
                        ),
                      ),
                    }),
                  ],
                },
                column.title,
              ),
            ),
          ],
        }),
      }),
      (0, l.jsxs)("div", {
        className:
          "mx-auto mt-12 flex w-full max-w-[1120px] flex-wrap items-center justify-between gap-3 border-t border-border pt-6",
        children: [
          (0, l.jsx)("p", {
            className: "text-[13px]/[18px] text-muted",
            children: "Self-hosted link service for hackathon teams.",
          }),
          (0, l.jsx)("p", {
            className: "font-mono text-[12px]/[16px] text-muted",
            children: "self-hosted / SQLite",
          }),
        ],
      }),
      (0, l.jsx)("div", {
        "aria-hidden": "true",
        className: "mx-auto mt-10 w-full max-w-[1120px] overflow-hidden select-none",
        children: (0, l.jsxs)("p", {
          className:
            "text-center text-[clamp(4rem,14vw,9rem)]/[0.85] font-semibold tracking-[-0.05em] text-surface-2",
          children: [
            "repoint",
            (0, l.jsx)("span", { className: "text-accent/30", children: "." }),
          ],
        }),
      }),
    ],
  });
}
export default a;
