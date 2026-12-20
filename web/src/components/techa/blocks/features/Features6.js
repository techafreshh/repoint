// features-6 — extracted from pro.reactbits.dev docs bundle.
// Compiled form kept verbatim: JSX appears as jsx()/jsxs() calls.
import { iconMap } from "../shared/icons.js";
import { makeIcon } from "../shared/LucideIcon.js";
import * as i from "react/jsx-runtime";
import * as r from "react";
import { useReducedMotion as __fm_useReducedMotion } from "framer-motion";
const s = { I: __fm_useReducedMotion };
import { motion as __fm_motion } from "framer-motion";
const n = { P: __fm_motion };
const l = { A: makeIcon(iconMap[45006]) };
const o = { A: makeIcon(iconMap[82859]) };
const c = { A: makeIcon(iconMap[35792]) };
const d = { A: makeIcon(iconMap[29765]) };
const u = { A: makeIcon(iconMap[80197]) };
let m = [0.22, 1, 0.36, 1],
  h = [
    {
      title: "Stable by default",
      desc: "The URL you share never changes because a target did. Repointing is a first-class action, not a settings-page edit.",
    },
    {
      title: "Versioned targets",
      desc: "Every repoint appends a new immutable version and flips the active pointer in one transaction. Old evidence stays intact.",
    },
    {
      title: "Honest evidence",
      desc: "Each hit is logged against the version that was live. Bots are labeled, duplicates flagged, raw rows never deleted.",
    },
    {
      title: "Private by design",
      desc: "No raw IP addresses anywhere. Visitor identity is a truncated HMAC with a daily-rotated salt, and hits expire on retention.",
    },
  ],
  x = [l.A, o.A, c.A, d.A];
function p() {
  let e = (0, s.I)();
  return (0, i.jsx)("section", {
    className:
      "relative flex min-h-[var(--rb-section-min-h,100vh)] w-full items-start overflow-hidden bg-white px-4 py-24 sm:px-6 sm:py-28 lg:px-8 lg:py-32 dark:bg-neutral-950",
    children: (0, i.jsxs)("div", {
      className: "mx-auto w-full max-w-[1400px]",
      children: [
        (0, i.jsx)(n.P.h2, {
          initial: { opacity: 0, y: 16 * !e },
          whileInView: { opacity: 1, y: 0 },
          viewport: { once: !0, margin: "-80px" },
          transition: { duration: 0.6, ease: m },
          className:
            "max-w-2xl text-balance text-3xl font-medium leading-[1.08] tracking-tight text-neutral-950 sm:text-4xl lg:text-5xl dark:text-white",
          children: "Built for the way a submission actually changes",
        }),
        (0, i.jsx)("div", {
          className:
            "mt-12 grid grid-cols-1 gap-4 sm:mt-16 sm:grid-cols-2 lg:grid-cols-4",
          children: h.map((e, t) =>
            (0, i.jsx)(g, { vehicle: e, index: t, Icon: x[t] }, e.title),
          ),
        }),
      ],
    }),
  });
}
function g({ vehicle: e, index: t, Icon: a }) {
  let [l, o] = (0, r.useState)(!1),
    c = (0, s.I)(),
    d = e.desc.split(" ");
  return (0, i.jsxs)(n.P.a, {
    href: "#",
    initial: { opacity: 0, y: 16 * !c },
    whileInView: { opacity: 1, y: 0 },
    viewport: { once: !0, margin: "-80px" },
    transition: { duration: 0.6, ease: m, delay: 0.06 * Math.min(t, 6) },
    onMouseEnter: () => o(!0),
    onMouseLeave: () => o(!1),
    onFocus: () => o(!0),
    onBlur: () => o(!1),
    className:
      "group relative flex cursor-pointer flex-col rounded-[20px] bg-neutral-100 p-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-950 focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:bg-neutral-900 dark:focus-visible:ring-white dark:focus-visible:ring-offset-neutral-950",
    children: [
      (0, i.jsxs)("div", {
        className:
          "relative aspect-square overflow-hidden rounded-[12px] bg-white dark:bg-neutral-950",
        children: [
          (0, i.jsxs)("div", {
            className: "relative flex h-full flex-col p-4",
            children: [
              (0, i.jsx)(a, {
                className: "h-5 w-5 text-neutral-950 dark:text-white",
                strokeWidth: 1.75,
              }),
              (0, i.jsx)("p", {
                className:
                  "mt-3 max-w-[240px] text-pretty text-sm leading-relaxed text-neutral-600 dark:text-neutral-400",
                children: e.desc,
              }),
            ],
          }),
        ],
      }),
      (0, i.jsxs)("div", {
        className: "flex items-center justify-between gap-3 px-3 pb-2 pt-4",
        children: [
          (0, i.jsx)("span", {
            className:
              "text-base font-medium tracking-tight text-neutral-950 sm:text-lg dark:text-white",
            children: e.title,
          }),
          (0, i.jsx)("span", {
            className:
              "flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-neutral-700 transition-colors duration-300 group-hover:bg-neutral-950 group-hover:text-white group-focus-visible:bg-neutral-950 group-focus-visible:text-white dark:bg-neutral-800 dark:text-neutral-300 dark:group-hover:bg-white dark:group-hover:text-neutral-950 dark:group-focus-visible:bg-white dark:group-focus-visible:text-neutral-950",
            children: (0, i.jsx)(u.A, {
              className:
                "h-4 w-4 transition-transform duration-300 group-hover:translate-x-0.5",
              strokeWidth: 1.75,
            }),
          }),
        ],
      }),
    ],
  });
}
export default p;
