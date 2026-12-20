// how-it-works-4 — extracted from pro.reactbits.dev docs bundle.
// Compiled form kept verbatim: JSX appears as jsx()/jsxs() calls.
import { iconMap } from "../shared/icons.js";
import { makeIcon } from "../shared/LucideIcon.js";
import * as i from "react/jsx-runtime";
import { useReducedMotion as __fm_useReducedMotion } from "framer-motion";
const r = { I: __fm_useReducedMotion };
import { motion as __fm_motion } from "framer-motion";
const l = { P: __fm_motion };
const n = { A: makeIcon(iconMap[80197]) };
const s = { A: makeIcon(iconMap[48203]) };
let o = [0.22, 1, 0.36, 1],
  d = [
    {
      label: "Step 1",
      title: "Create the link.",
      items: [
        "Pick a slug you can say out loud",
        "Point it at your demo, deck or recording",
        "Share the short URL once - it never changes",
      ],
    },
    {
      label: "Step 2",
      title: "Repoint it.",
      items: [
        "Every swap appends an immutable version",
        "The previous version is never edited",
        "Returning visitors get the new target",
      ],
    },
    {
      label: "Step 3",
      title: "Read the evidence.",
      items: [
        "Each click is attributed to the version that was live",
        "Bots labeled, duplicates flagged, raw rows kept",
        "Export the whole log as CSV or JSON",
      ],
    },
  ];
function c() {
  let e = (0, r.I)();
  return (0, i.jsx)("section", {
    className:
      "relative flex w-full items-start overflow-hidden bg-bg px-4 py-16 sm:px-6 sm:py-20 lg:px-8",
    children: (0, i.jsxs)("div", {
      className: "mx-auto w-full max-w-[1400px]",
      children: [
        (0, i.jsxs)(l.P.div, {
          initial: { opacity: 0, y: 16 * !e },
          whileInView: { opacity: 1, y: 0 },
          viewport: { once: !0, margin: "-80px" },
          transition: { duration: 0.6, ease: o },
          className: "flex flex-col items-center text-center",
          children: [
            (0, i.jsx)("h2", {
              className:
                "max-w-4xl text-balance text-3xl font-semibold leading-[1.08] tracking-tight text-ink sm:text-4xl lg:text-[44px]",
              children:
                "A submission link that survives every change.",
            }),
            (0, i.jsxs)("a", {
              href: "/login",
              className:
                "group mt-5 inline-flex cursor-pointer items-center gap-1.5 rounded-control text-sm font-medium text-accent underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
              children: [
                "Start with GitHub",
                (0, i.jsx)(n.A, {
                  className:
                    "h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5",
                  strokeWidth: 1.75,
                }),
              ],
            }),
          ],
        }),
        (0, i.jsxs)("div", {
          "aria-hidden": "true",
          className: "relative mt-12 hidden sm:mt-16 md:block",
          children: [
            (0, i.jsx)("div", {
              className: "grid grid-cols-3 items-center",
              children: d.map((t, a) =>
                (0, i.jsx)(
                  l.P.div,
                  {
                    initial: { opacity: 0, y: 12 * !e },
                    whileInView: { opacity: 1, y: 0 },
                    viewport: { once: !0, margin: "-80px" },
                    transition: { duration: 0.5, ease: o, delay: 0.06 * a },
                    className: "flex justify-center",
                    children: (0, i.jsx)("span", {
                      className:
                        "rounded-full border border-border bg-surface px-3.5 py-1.5 text-[13px] font-medium tabular-nums text-muted",
                      children: t.label,
                    }),
                  },
                  t.label,
                ),
              ),
            }),
            (0, i.jsxs)("div", {
              className: "relative mt-5 flex h-3 items-center",
              children: [
                (0, i.jsx)("div", {
                  className:
                    "absolute left-[16.66%] right-[16.66%] h-px bg-border",
                }),
                d.map((t, a) =>
                  (0, i.jsx)(
                    l.P.span,
                    {
                      initial: { scale: +!!e },
                      whileInView: { scale: 1 },
                      viewport: { once: !0, margin: "-80px" },
                      transition: {
                        duration: 0.4,
                        ease: o,
                        delay: 0.2 + 0.1 * a,
                      },
                      className:
                        "absolute h-2.5 w-2.5 rounded-full border-2 border-accent bg-surface",
                      style: { left: `calc(${16.66 + 33.33 * a}% - 5px)` },
                    },
                    t.label,
                  ),
                ),
              ],
            }),
          ],
        }),
        (0, i.jsx)("div", {
          className:
            "mt-12 grid grid-cols-1 gap-4 sm:mt-16 md:mt-10 md:grid-cols-3 lg:gap-6",
          children: d.map((t, a) =>
            (0, i.jsxs)(
              l.P.div,
              {
                initial: { opacity: 0, y: 16 * !e },
                whileInView: { opacity: 1, y: 0 },
                viewport: { once: !0, margin: "-80px" },
                transition: { duration: 0.6, ease: o, delay: 0.06 * a },
                className:
                  "flex flex-col rounded-card border border-border bg-surface p-5 sm:p-6",
                children: [
                  (0, i.jsx)("h3", {
                    className:
                      "text-base font-semibold tracking-[-0.015em] text-ink sm:text-lg",
                    children: t.title,
                  }),
                  (0, i.jsx)("p", {
                    className:
                      "mt-1 text-[13px] tabular-nums text-muted md:hidden",
                    children: t.label,
                  }),
                  (0, i.jsx)("ul", {
                    className: "mt-4 flex flex-col gap-2.5",
                    children: t.items.map((e) =>
                      (0, i.jsxs)(
                        "li",
                        {
                          className:
                            "flex items-start gap-2.5 text-sm leading-relaxed text-muted",
                          children: [
                            (0, i.jsx)(s.A, {
                              className:
                                "mt-0.5 h-4 w-4 shrink-0 text-accent",
                              strokeWidth: 1.75,
                            }),
                            e,
                          ],
                        },
                        e,
                      ),
                    ),
                  }),
                ],
              },
              t.label,
            ),
          ),
        }),
      ],
    }),
  });
}
export default c;
