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
      "mx-auto w-full max-w-[760px] overflow-hidden rounded-card border border-border bg-surface text-left shadow-[0_24px_60px_-34px_rgb(23_23_23/0.28)]",
    children: [
      (0, r.jsxs)("div", {
        className:
          "flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-4",
        children: [
          (0, r.jsxs)("div", {
            className: "flex min-w-0 items-center gap-2.5",
            children: [
              (0, r.jsx)("span", {
                "aria-hidden": "true",
                className:
                  "flex size-8 shrink-0 items-center justify-center rounded-control bg-accent text-sm font-semibold text-accent-ink",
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
              "inline-flex h-6 shrink-0 items-center gap-1 rounded-full border border-success/30 bg-success/10 px-2 text-[12px]/[16px] font-medium text-success",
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
            className: "text-[12px]/[16px] text-muted",
            children: "Current target",
          }),
          (0, r.jsx)("p", {
            className: "mt-0.5 truncate font-mono text-[14px]/[20px]",
            children: "https://youtu.be/new-demo",
          }),
        ],
      }),
      (0, r.jsx)("ul", {
        className: "border-t border-border",
        children: V.map((e) =>
          (0, r.jsxs)(
            "li",
            {
              className:
                "flex min-w-0 items-center gap-3 border-b border-border px-5 py-3 last:border-b-0",
              children: [
                (0, r.jsxs)("span", {
                  className:
                    "inline-flex h-5 w-8 shrink-0 items-center justify-center rounded-full border border-border bg-surface-2 font-mono text-[12px]/[16px] tabular-nums text-muted",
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
                      className: "block text-[12px]/[16px] text-muted",
                      children: e.when,
                    }),
                  ],
                }),
                (0, r.jsxs)("span", {
                  className: "flex shrink-0 items-center gap-2",
                  children: [
                    (0, r.jsx)("span", {
                      "aria-hidden": "true",
                      className: "flex h-2 w-16 items-center rounded-full bg-border",
                      children: (0, r.jsx)("span", {
                        className:
                          "h-full rounded-full bg-accent",
                        style: { width: `${Math.round((e.clicks / MAX) * 100)}%` },
                      }),
                    }),
                    (0, r.jsx)("span", {
                      className: "w-6 text-right font-mono text-[12px]/[16px] tabular-nums text-ink",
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
    className: "relative flex w-full flex-col overflow-hidden bg-bg",
    children: [
      (0, r.jsx)("div", {
        className: "relative z-10 mx-auto w-full max-w-[1120px] px-4 pt-14 sm:px-6 sm:pt-16 lg:px-8",
        children: (0, r.jsxs)("div", {
          className: "mx-auto flex max-w-3xl flex-col items-center text-center",
          children: [
            (0, r.jsx)(n.P.h1, {
              ...t(0),
              id: "repoint-hero-heading",
              className:
                "text-balance text-4xl font-semibold leading-[1.04] tracking-tight text-ink sm:text-5xl lg:text-6xl",
              children: "One stable link. Whatever target is current.",
            }),
            (0, r.jsx)(n.P.p, {
              ...t(1),
              className:
                "mt-6 max-w-xl text-pretty text-base leading-relaxed text-muted sm:text-lg",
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
                    "inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-control bg-accent px-5 text-sm font-medium text-accent-ink transition-colors duration-150 ease-out hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent active:scale-[0.98] sm:w-auto",
                  children: "Sign in with GitHub",
                }),
                (0, r.jsxs)("a", {
                  href: "/docs",
                  className:
                    "group inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-control border border-border bg-surface px-5 text-sm font-medium text-ink transition-colors duration-150 ease-out hover:border-border-strong hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent active:scale-[0.98] sm:w-auto",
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
        className: "relative z-10 mx-auto mt-12 w-full max-w-[1120px] px-4 pb-14 sm:px-6 sm:pb-16 lg:px-8",
        children: (0, r.jsx)(M, {}),
      }),
    ],
  });
}
export default p;
