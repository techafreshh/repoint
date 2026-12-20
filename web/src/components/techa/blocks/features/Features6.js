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
      "relative flex w-full items-start overflow-hidden bg-bg px-4 py-16 sm:px-6 sm:py-20 lg:px-8",
    children: (0, i.jsxs)("div", {
      className: "mx-auto w-full max-w-[1400px]",
      children: [
        (0, i.jsx)(n.P.h2, {
          initial: { opacity: 0, y: 16 * !e },
          whileInView: { opacity: 1, y: 0 },
          viewport: { once: !0, margin: "-80px" },
          transition: { duration: 0.6, ease: m },
          className:
            "max-w-2xl text-balance text-3xl font-semibold leading-[1.08] tracking-tight text-ink sm:text-4xl lg:text-[44px]",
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
  let c = (0, s.I)();
  return (0, i.jsxs)(n.P.div, {
    initial: { opacity: 0, y: 12 * !c },
    whileInView: { opacity: 1, y: 0 },
    viewport: { once: !0, margin: "-60px" },
    transition: { duration: 0.45, ease: m, delay: 0.05 * Math.min(t, 6) },
    className:
      "group flex min-w-0 flex-col rounded-card border border-border bg-surface p-5 sm:p-6",
    children: [
      (0, i.jsx)("span", {
        className:
          "flex size-10 shrink-0 items-center justify-center rounded-control bg-surface-2 text-accent",
        children: (0, i.jsx)(a, { className: "h-5 w-5", strokeWidth: 1.75 }),
      }),
      (0, i.jsx)("h3", {
        className:
          "mt-4 text-base font-semibold tracking-[-0.015em] text-ink sm:text-lg",
        children: e.title,
      }),
      (0, i.jsx)("p", {
        className: "mt-2 text-sm leading-relaxed text-muted",
        children: e.desc,
      }),
    ],
  });
}
export default p;
