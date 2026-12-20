// cta-1 — extracted from pro.reactbits.dev docs bundle.
// Compiled form kept verbatim: JSX appears as jsx()/jsxs() calls.
import { iconMap } from "../shared/icons.js";
import { makeIcon } from "../shared/LucideIcon.js";
import * as a from "react/jsx-runtime";
import { useTransform as __fm_useTransform } from "framer-motion";
const i = { G: __fm_useTransform };
import { motion as __fm_motion } from "framer-motion";
const n = { P: __fm_motion };
import { useReducedMotion as __fm_useReducedMotion } from "framer-motion";
const s = { I: __fm_useReducedMotion };
import { useMotionValue as __fm_useMotionValue } from "framer-motion";
const l = { d: __fm_useMotionValue };
import { useSpring as __fm_useSpring } from "framer-motion";
const o = { z: __fm_useSpring };
import * as d from "react";
const c = { A: makeIcon(iconMap[80197]) };
let u = [0.22, 1, 0.36, 1],
  x = [
    {
      id: 1,
      image:
        "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=400&h=400&fit=crop",
      x: "5%",
      y: "12%",
      rotation: -12,
      scale: 1,
      opacity: 0.2,
      intensity: 0.02,
    },
    {
      id: 2,
      image:
        "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&h=400&fit=crop",
      x: "79%",
      y: "10%",
      rotation: 8,
      scale: 0.9,
      opacity: 0.2,
      intensity: 0.03,
    },
    {
      id: 4,
      image:
        "https://images.unsplash.com/photo-1639149888905-fb39731f2e6c?w=400&h=400&fit=crop",
      x: "77%",
      y: "64%",
      rotation: -8,
      scale: 0.95,
      opacity: 0.2,
      intensity: 0.02,
    },
    {
      id: 6,
      image:
        "https://images.unsplash.com/photo-1633332755192-727a05c4013d?w=400&h=400&fit=crop",
      x: "7%",
      y: "64%",
      rotation: -15,
      scale: 0.85,
      opacity: 0.2,
      intensity: 0.04,
    },
  ];
function h({ card: e, smoothMouseX: t, smoothMouseY: r, index: s }) {
  let l = (0, i.G)(
      t,
      [-1, 1],
      [-15 * e.intensity * 100, 15 * e.intensity * 100],
    ),
    o = (0, i.G)(r, [-1, 1], [-10 * e.intensity * 100, 10 * e.intensity * 100]);
  return (0, a.jsx)(n.P.div, {
    className: "absolute",
    style: { left: e.x, top: e.y, x: l, y: o, rotate: e.rotation },
    initial: { opacity: 0, scale: 0.9 * e.scale },
    whileInView: { opacity: e.opacity, scale: e.scale },
    viewport: { once: !0 },
    transition: { duration: 0.8, ease: u, delay: 0.08 * s },
    children: (0, a.jsx)("div", {
      className:
        "h-40 w-40 overflow-hidden rounded-2xl bg-neutral-200 xl:h-48 xl:w-48 dark:bg-neutral-800",
      children: (0, a.jsx)("img", {
        src: e.image,
        alt: "",
        width: 400,
        height: 400,
        loading: "lazy",
        decoding: "async",
        className: "h-full w-full object-cover",
        "aria-hidden": "true",
      }),
    }),
  });
}
function m() {
  let e = (0, d.useId)(),
    t = (0, s.I)(),
    [r, i] = (0, d.useState)(""),
    m = (0, l.d)(0),
    f = (0, l.d)(0),
    p = { damping: 50, stiffness: 100 },
    g = (0, o.z)(m, p),
    b = (0, o.z)(f, p),
    w = (e) => ({
      initial: { opacity: 0, y: 16 * !t },
      whileInView: { opacity: 1, y: 0 },
      viewport: { once: !0, margin: "-80px" },
      transition: { duration: 0.6, ease: u, delay: e },
    });
  return (0, a.jsxs)("section", {
    "aria-labelledby": e,
    className:
      "relative flex w-full items-center justify-center overflow-hidden border-t border-border bg-bg px-4 py-16 sm:px-6 sm:py-20 lg:px-8",
    onMouseMove: (e) => {
      if (t) return;
      let r = e.currentTarget.getBoundingClientRect(),
        a = ((e.clientX - r.left) / r.width - 0.5) * 2,
        i = ((e.clientY - r.top) / r.height - 0.5) * 2;
      (m.set(a), f.set(i));
    },
    children: [
      (0, a.jsx)("div", {
        className: "relative z-10 mx-auto w-full max-w-[1400px]",
        children: (0, a.jsxs)("div", {
          className: "mx-auto max-w-4xl text-center",
          children: [
            (0, a.jsxs)(n.P.h2, {
              id: e,
              className:
                "text-4xl font-semibold leading-[1.04] tracking-tight text-ink sm:text-5xl lg:text-6xl",
              ...w(0),
              children: [
                "Ready when",
                (0, a.jsx)("br", {}),
                "your demo changes?",
              ],
            }),
            (0, a.jsx)(n.P.p, {
              className:
                "mx-auto mt-6 max-w-xl text-base leading-relaxed text-muted sm:text-lg",
              ...w(0.06),
              children:
                "Sign in with GitHub, create one link and repoint it whenever the video, deck or recording changes. Judges always open the current version.",
            }),
            (0, a.jsx)(n.P.form, {
              onSubmit: (e) => {
                e.preventDefault();
              },
              className: "mx-auto mt-10 max-w-lg",
              ...w(0.12),
              children: (0, a.jsxs)("div", {
                className: "flex flex-col items-center justify-center gap-3 sm:flex-row",
                children: [
                  (0, a.jsxs)("a", {
                    href: "/login",
                    className:
                      "group inline-flex h-11 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-control bg-accent px-5 text-sm font-medium text-accent-ink transition-colors duration-150 ease-out hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent active:scale-[0.98]",
                    children: [
                      "Sign in with GitHub",
                      (0, a.jsx)(c.A, {
                        className:
                          "h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5",
                        strokeWidth: 1.75,
                      }),
                    ],
                  }),
                  (0, a.jsx)("a", {
                    href: "/docs",
                    className:
                      "inline-flex h-11 items-center justify-center rounded-control border border-border bg-surface px-5 text-sm font-medium text-ink transition-colors duration-150 ease-out hover:border-border-strong hover:bg-surface-2",
                    children: "Read the docs",
                  }),
                ],
              }),
            }),
            (0, a.jsxs)(n.P.p, {
              className: "mt-6 text-sm text-muted",
              ...w(0.18),
              children: [
                "Open signup - no invite needed.",
                " ",
                (0, a.jsx)("a", {
                  href: "/dashboard",
                  className:
                    "rounded-sm font-medium text-accent underline-offset-4 transition-colors duration-150 ease-out hover:underline",
                  children: "Open the dashboard",
                }),
              ],
            }),
          ],
        }),
      }),
    ],
  });
}
export default m;
