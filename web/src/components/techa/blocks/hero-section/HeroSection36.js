// hero-36 — extracted from pro.reactbits.dev docs bundle.
// Compiled form kept verbatim: JSX appears as jsx()/jsxs() calls.
import { iconMap } from "../shared/icons.js";
import { makeIcon } from "../shared/LucideIcon.js";
import * as r from "react/jsx-runtime";
import * as i from "react";
import { motion as __fm_motion } from "framer-motion";
const n = { P: __fm_motion };
import { useReducedMotion as __fm_useReducedMotion } from "framer-motion";
const l = { I: __fm_useReducedMotion };
const s = { A: makeIcon(iconMap[48203]) };
const o = { A: makeIcon(iconMap[80197]) };
let d = [0.22, 1, 0.36, 1],
  V = [
    { version: 3, target: "https://youtu.be/new-demo", when: "today 14:02 UTC", clicks: 17, live: !0 },
    { version: 2, target: "https://youtu.be/demo-v2", when: "yesterday 09:40 UTC", clicks: 42, live: !1 },
    { version: 1, target: "https://youtu.be/demo-v1", when: "2 days ago", clicks: 8, live: !1 },
  ],
  MAX = 42;
function M() {
  return (0, r.jsxs)("div", {
    className:
      "mx-auto w-full max-w-[760px] overflow-hidden rounded-[18px] border border-neutral-900/10 bg-white text-left shadow-[0_24px_60px_-30px_rgb(0_0_0/0.25)] dark:border-neutral-100/14 dark:bg-neutral-900",
    children: [
      (0, r.jsxs)("div", {
        className:
          "flex flex-wrap items-center justify-between gap-2 border-b border-neutral-900/8 px-5 py-4 dark:border-neutral-100/8",
        children: [
          (0, r.jsxs)("div", {
            className: "flex min-w-0 items-center gap-2.5",
            children: [
              (0, r.jsx)("span", {
                "aria-hidden": "true",
                className:
                  "flex size-8 shrink-0 items-center justify-center rounded-[var(--rb-r-sm,6px)] bg-[var(--rb-accent,oklch(20.5%_0_0))] text-[14px]/[16px] font-[450] text-[var(--rb-accent-fg,oklch(100%_0_0))] dark:bg-[var(--rb-accent,oklch(100%_0_0))] dark:text-[var(--rb-accent-fg,oklch(20.5%_0_0))]",
                children: "R",
              }),
              (0, r.jsx)("span", {
                className: "truncate font-mono text-[14px]/[16px] font-[450]",
                children: "repoint.techa.pro/acme-demo",
              }),
            ],
          }),
          (0, r.jsxs)("span", {
            className:
              "inline-flex h-6 shrink-0 items-center gap-1 rounded-full border border-[oklch(60%_0.14_150)]/40 px-2 text-[12px]/[16px] font-[450] text-[oklch(45%_0.12_150)] dark:text-[oklch(78%_0.12_150)]",
            children: [
              (0, r.jsx)(s.A, { className: "h-3 w-3", strokeWidth: 2.5 }),
              "v3 live",
            ],
          }),
        ],
      }),
      (0, r.jsxs)("div", {
        className: "px-5 py-4",
        children: [
          (0, r.jsx)("p", {
            className: "text-[12px]/[16px] text-neutral-900/66 dark:text-neutral-100/66",
            children: "Current target",
          }),
          (0, r.jsx)("p", {
            className: "mt-0.5 truncate font-mono text-[14px]/[20px]",
            children: "https://youtu.be/new-demo",
          }),
        ],
      }),
      (0, r.jsx)("ul", {
        className: "border-t border-neutral-900/8 dark:border-neutral-100/8",
        children: V.map((e) =>
          (0, r.jsxs)(
            "li",
            {
              className:
                "flex min-w-0 items-center gap-3 border-b border-neutral-900/8 px-5 py-3 last:border-b-0 dark:border-neutral-100/8",
              children: [
                (0, r.jsxs)("span", {
                  className:
                    "inline-flex h-5 w-8 shrink-0 items-center justify-center rounded-full border border-neutral-900/16 font-mono text-[12px]/[16px] tabular-nums dark:border-neutral-100/16",
                  children: ["v", e.version],
                }),
                (0, r.jsxs)("span", {
                  className: "min-w-0 flex-1",
                  children: [
                    (0, r.jsx)("span", {
                      className: "block truncate font-mono text-[13px]/[18px]",
                      children: e.target,
                    }),
                    (0, r.jsx)("span", {
                      className: "block text-[12px]/[16px] text-neutral-900/66 dark:text-neutral-100/66",
                      children: e.when,
                    }),
                  ],
                }),
                (0, r.jsxs)("span", {
                  className: "flex shrink-0 items-center gap-2",
                  children: [
                    (0, r.jsx)("span", {
                      "aria-hidden": "true",
                      className: "flex h-2 w-16 items-center rounded-full bg-neutral-900/8 dark:bg-neutral-100/8",
                      children: (0, r.jsx)("span", {
                        className:
                          "h-full rounded-full bg-[var(--rb-accent,oklch(20.5%_0_0))] dark:bg-[var(--rb-accent,oklch(100%_0_0))]",
                        style: { width: `${Math.round((e.clicks / MAX) * 100)}%` },
                      }),
                    }),
                    (0, r.jsx)("span", {
                      className: "w-6 text-right font-mono text-[12px]/[16px] tabular-nums",
                      children: e.clicks,
                    }),
                  ],
                }),
              ],
            },
            e.version,
          ),
        ),
      }),
    ],
  });
}
function p() {
  let e = (0, l.I)(),
    t = (e) => ({
      initial: { opacity: 0, y: 16 * !e },
      animate: { opacity: 1, y: 0 },
      transition: { duration: 0.6, ease: d, delay: 0.06 * e },
    });
  return (0, r.jsxs)("section", {
    "aria-labelledby": "repoint-hero-heading",
    className: "relative flex w-full flex-col overflow-hidden bg-white dark:bg-neutral-950",
    children: [
      (0, r.jsx)("div", {
        className: "relative z-10 mx-auto w-full max-w-[1400px] px-4 pt-16 sm:px-6 sm:pt-20 lg:px-8",
        children: (0, r.jsxs)("div", {
          className: "mx-auto flex max-w-3xl flex-col items-center text-center",
          children: [
            (0, r.jsx)(n.P.h1, {
              ...t(0),
              id: "repoint-hero-heading",
              className:
                "text-balance text-4xl font-medium leading-[1.04] tracking-tight text-neutral-950 sm:text-5xl lg:text-6xl dark:text-white",
              children: "One stable link. Whatever target is current.",
            }),
            (0, r.jsx)(n.P.p, {
              ...t(1),
              className:
                "mt-6 max-w-xl text-pretty text-base leading-relaxed text-neutral-600 sm:text-lg dark:text-neutral-400",
              children:
                "Share a submission URL once, then repoint it when the demo, deck or recording changes. Every target is an immutable version, so you can tell what was live when someone clicked.",
            }),
            (0, r.jsxs)(n.P.div, {
              ...t(2),
              className: "mt-8 flex w-full flex-col gap-3 sm:w-auto sm:flex-row",
              children: [
                (0, r.jsx)("a", {
                  href: "/login",
                  className:
                    "inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-neutral-950 px-5 text-sm font-medium text-white transition duration-200 hover:bg-neutral-800 active:scale-[0.98] active:bg-neutral-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-950 focus-visible:ring-offset-2 focus-visible:ring-offset-white sm:w-auto dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-200 dark:active:bg-neutral-300 dark:focus-visible:ring-white dark:focus-visible:ring-offset-neutral-950",
                  children: "Sign in with GitHub",
                }),
                (0, r.jsxs)("a", {
                  href: "/docs",
                  className:
                    "group inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-full border border-neutral-200 bg-white px-5 text-sm font-medium text-neutral-950 transition duration-200 hover:border-neutral-300 hover:bg-neutral-50 active:scale-[0.98] active:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-950 focus-visible:ring-offset-2 sm:w-auto dark:border-neutral-800 dark:bg-neutral-950 dark:text-white dark:hover:border-neutral-700 dark:hover:bg-neutral-900 dark:active:bg-neutral-800 dark:focus-visible:ring-white dark:focus-visible:ring-offset-neutral-950",
                  children: [
                    "Read the docs",
                    (0, r.jsx)(o.A, {
                      className: "h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5",
                      strokeWidth: 1.75,
                    }),
                  ],
                }),
              ],
            }),
          ],
        }),
      }),
      (0, r.jsx)(n.P.div, {
        initial: { opacity: 0, y: 24 * !e },
        animate: { opacity: 1, y: 0 },
        transition: { duration: 0.9 * !e, ease: d, delay: 0.2 * !e },
        className: "relative z-10 mx-auto mt-12 w-full max-w-[1400px] px-4 pb-20 sm:px-6 lg:px-8",
        children: (0, r.jsx)(M, {}),
      }),
    ],
  });
}
export default p;
