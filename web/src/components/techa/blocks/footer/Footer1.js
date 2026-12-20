// footer-1 — extracted from pro.reactbits.dev docs bundle.
// Compiled form kept verbatim: JSX appears as jsx()/jsxs() calls.
import { iconMap } from "../shared/icons.js";
import { makeIcon } from "../shared/LucideIcon.js";
import * as l from "react/jsx-runtime";
import { motion as __fm_motion } from "framer-motion";
const s = { P: __fm_motion };
const i = { A: makeIcon(iconMap[81779]) };
function a() {
  let e = {
    hidden: { opacity: 0, y: 20 },
    visible: {
      opacity: 1,
      y: 0,
      transition: { duration: 0.6, ease: [0.22, 1, 0.36, 1] },
    },
  };
  return (0, l.jsx)("footer", {
    className:
      "relative w-full overflow-hidden bg-white dark:bg-neutral-950 py-12 sm:py-16 md:py-20 lg:py-24 px-4 sm:px-6 lg:px-8",
    children: (0, l.jsx)("div", {
      className: "mx-auto w-full max-w-[1400px]",
      children: (0, l.jsxs)(s.P.div, {
        variants: {
          hidden: { opacity: 0 },
          visible: { opacity: 1, transition: { staggerChildren: 0.06 } },
        },
        initial: "hidden",
        whileInView: "visible",
        viewport: { once: !0, margin: "-80px" },
        className: "space-y-6",
        children: [
          (0, l.jsxs)("div", {
            className:
              "grid grid-cols-1 md:grid-cols-2 lg:grid-cols-[1.2fr_1fr_1fr_1fr]",
            children: [
              (0, l.jsxs)(s.P.div, {
                variants: e,
                className:
                  "flex flex-col justify-between space-y-6 mb-6 lg:mb-0",
                children: [
                  (0, l.jsxs)("div", {
                    className: "flex items-center gap-2",
                    children: [
                      (0, l.jsx)("div", {
                        className:
                          "flex h-8 w-8 items-center justify-center rounded-[8px] bg-neutral-950 dark:bg-white",
                        children: (0, l.jsx)("span", {
                          className:
                            "text-base font-semibold text-white dark:text-neutral-950",
                          children: "R",
                        }),
                      }),
                      (0, l.jsx)("span", {
                        className:
                          "text-lg font-medium tracking-tight text-neutral-950 dark:text-white",
                        children: "Repoint",
                      }),
                    ],
                  }),
                  (0, l.jsx)("div", {
                    children: (0, l.jsxs)("h3", {
                      className:
                        "text-lg font-medium tracking-tight text-neutral-950 dark:text-white sm:text-xl",
                      children: [
                        "One stable link,",
                        (0, l.jsx)("br", {}),
                        "whatever target is current",
                      ],
                    }),
                  }),
                  (0, l.jsx)("div", {
                    className: "mt-auto",
                    children: (0, l.jsx)("p", {
                      className:
                        "text-sm text-neutral-500 dark:text-neutral-400",
                      children: "Self-hosted link service for hackathon teams",
                    }),
                  }),
                ],
              }),
              [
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
                    { text: "Analytics", href: "/docs" },
                    { text: "Raw export", href: "/docs" },
                    { text: "GitHub repository", href: "https://github.com/techafreshh/repoint", external: !0 },
                  ],
                },
                {
                  title: "Operations",
                  links: [
                    { text: "Health check", href: "/healthz" },
                    { text: "Abuse contact", href: "/docs" },
                    { text: "Privacy", href: "/docs" },
                  ],
                },
              ].map((t, r) => {
                let a = "";
                return (
                  r > 0 && (a = "-mt-px"),
                  0 === r
                    ? (a += " md:mt-0")
                    : 1 === r
                      ? (a += " md:-mt-px md:ml-0")
                      : 2 === r && (a += " md:-mt-px md:-ml-px"),
                  (a += " lg:mt-0"),
                  r > 0 && (a += " lg:-ml-px"),
                  (0, l.jsxs)(
                    s.P.div,
                    {
                      variants: e,
                      className: `group relative overflow-hidden border border-neutral-200 p-6 transition-colors duration-200 hover:bg-neutral-50 dark:border-neutral-800 dark:hover:bg-neutral-900 sm:p-8 md:min-h-[300px] ${a}`,
                      children: [
                        (0, l.jsx)("h4", {
                          className:
                            "mb-6 text-sm font-medium text-neutral-950 dark:text-white sm:text-base",
                          children: t.title,
                        }),
                        (0, l.jsx)("ul", {
                          className: "space-y-3",
                          children: t.links.map((e) =>
                            (0, l.jsx)(
                              "li",
                              {
                                children: (0, l.jsxs)("a", {
                                  href: e.href,
                                  className:
                                    "inline-flex items-center gap-1 rounded-sm text-sm text-neutral-600 transition-colors duration-200 hover:text-neutral-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-950 focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:text-neutral-400 dark:hover:text-white dark:focus-visible:ring-white dark:focus-visible:ring-offset-neutral-950 sm:text-base",
                                  children: [
                                    e.text,
                                    e.external &&
                                      (0, l.jsx)(i.A, {
                                        className: "h-3.5 w-3.5",
                                        strokeWidth: 1.75,
                                      }),
                                  ],
                                }),
                              },
                              e.text,
                            ),
                          ),
                        }),
                      ],
                    },
                    t.title,
                  )
                );
              }),
            ],
          }),
          (0, l.jsx)(s.P.div, {
            variants: e,
            className:
              "relative flex items-center justify-center overflow-hidden py-8 sm:py-12 md:py-16",
            children: (0, l.jsx)("div", {
              className: "w-full px-4",
              "aria-hidden": "true",
              children: (0, l.jsxs)("p", {
                className:
                  "text-center text-[16vw]/[0.9] font-medium tracking-[-0.04em] text-neutral-200 select-none dark:text-neutral-900",
                children: [
                  "repoint",
                  (0, l.jsx)("span", {
                    className: "text-neutral-300 dark:text-neutral-800",
                    children: ".",
                  }),
                ],
              }),
            }),
          }),
        ],
      }),
    }),
  });
}
export default a;
