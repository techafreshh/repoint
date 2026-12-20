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
      "relative flex min-h-[var(--rb-section-min-h,100vh)] w-full items-start overflow-hidden bg-white px-4 py-24 sm:px-6 sm:py-28 lg:px-8 lg:py-32 dark:bg-neutral-950",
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
                "max-w-4xl text-balance text-3xl font-medium leading-[1.08] tracking-tight text-neutral-950 sm:text-4xl lg:text-5xl dark:text-white",
              children:
                "A submission link that survives every change.",
            }),
            (0, i.jsxs)("a", {
              href: "/login",
              className:
                "group mt-6 inline-flex cursor-pointer items-center gap-1.5 rounded-full text-sm font-medium text-neutral-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-950 focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:text-white dark:focus-visible:ring-white dark:focus-visible:ring-offset-neutral-950",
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
                        "rounded-full bg-neutral-100 px-4 py-1.5 text-sm tabular-nums text-neutral-950 dark:bg-neutral-900 dark:text-white",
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
                    "absolute left-[16.66%] right-[16.66%] h-px bg-neutral-300 dark:bg-neutral-700",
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
                        "absolute h-2.5 w-2.5 rounded-full border-2 border-neutral-400 bg-white dark:border-neutral-500 dark:bg-neutral-950",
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
                  "flex flex-col rounded-2xl border border-neutral-200 bg-white p-6 dark:border-neutral-800 dark:bg-neutral-900",
                children: [
                  (0, i.jsx)("h3", {
                    className:
                      "text-base font-medium tracking-tight text-neutral-950 sm:text-lg dark:text-white",
                    children: t.title,
                  }),
                  (0, i.jsx)("p", {
                    className:
                      "mt-1 text-sm tabular-nums text-neutral-500 md:hidden dark:text-neutral-400",
                    children: t.label,
                  }),
                  (0, i.jsx)("ul", {
                    className: "mt-4 flex flex-col gap-2.5",
                    children: t.items.map((e) =>
                      (0, i.jsxs)(
                        "li",
                        {
                          className:
                            "flex items-start gap-2.5 text-sm text-neutral-700 dark:text-neutral-300",
                          children: [
                            (0, i.jsx)(s.A, {
                              className:
                                "mt-0.5 h-4 w-4 shrink-0 text-neutral-500 dark:text-neutral-400",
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
