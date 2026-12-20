// authentication-1 — extracted from pro.reactbits.dev docs bundle.
// Compiled form kept verbatim: JSX appears as jsx()/jsxs() calls.
import { iconMap } from "../shared/icons.js";
import * as t from "react/jsx-runtime";
import * as n from "react";
import { HugeiconsIcon } from "../shared/HugeiconsIcon.js";
const l = { n: HugeiconsIcon };
const s = { A: iconMap[27476] };
const i = { A: iconMap[56987] };
const o = { A: iconMap[2301] };
const d = { A: iconMap[90987] };
const c = { A: iconMap[79715] };
const u = { A: iconMap[9974] };
const x = { A: iconMap[3367] };
let b = (...e) => e.filter(Boolean).join(" "),
  h = "text-neutral-900 dark:text-neutral-100",
  p = "text-neutral-900/66 dark:text-neutral-100/66",
  _ = "border-t border-neutral-900/8 dark:border-neutral-100/8",
  m = "text-[14px]/[20px] font-normal",
  k = "text-[12px]/[16px] font-normal tabular-nums",
  f =
    "relative inline-flex shrink-0 cursor-pointer items-center justify-center whitespace-nowrap select-none transition-[color,background-color,border-color,box-shadow,outline-color,scale,filter] duration-[120ms] ease-[cubic-bezier(0.2,0,0,1)] active:scale-[0.98] active:duration-[60ms] motion-reduce:active:scale-100 disabled:cursor-not-allowed aria-busy:cursor-progress focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--rb-accent,oklch(20.5%_0_0))] dark:focus-visible:outline-[var(--rb-accent,oklch(100%_0_0))] border border-neutral-900/12 bg-white text-neutral-900 shadow-[0_1px_2px_-1px_rgb(0_0_0/0.12)] hover:not-disabled:border-neutral-900/32 hover:not-disabled:bg-linear-to-b hover:not-disabled:from-neutral-900/3 hover:not-disabled:to-neutral-900/3 active:shadow-[inset_0_1px_2px_rgb(0_0_0/0.12)] disabled:border-neutral-900/8 disabled:text-neutral-900/40 disabled:shadow-none dark:border-neutral-100/14 dark:bg-neutral-900 dark:text-neutral-100 dark:shadow-[0_1px_2px_-1px_rgb(0_0_0/0.36)] dark:hover:not-disabled:border-neutral-100/32 dark:hover:not-disabled:from-neutral-100/3 dark:hover:not-disabled:to-neutral-100/3 dark:active:shadow-[inset_0_1px_2px_rgb(0_0_0/0.4)] dark:disabled:border-neutral-100/8 dark:disabled:text-neutral-100/40",
  v = "",
  g =
    "relative flex w-full min-w-0 cursor-text items-center rounded-[var(--rb-r-sm,6px)] data-concentric:rounded-[var(--rb-r-lg,10px)] border border-neutral-900/12 bg-white text-[14px]/[16px] font-[450] text-neutral-900 shadow-[0_1px_2px_-1px_rgb(0_0_0/0.12)] transition-[border-color,box-shadow,background-color] duration-[120ms] ease-[cubic-bezier(0.2,0,0,1)] hover:not-focus-within:not-has-[[aria-invalid=true]]:not-has-[input:disabled]:border-neutral-900/32 focus-within:border-[var(--rb-accent,oklch(20.5%_0_0))] focus-within:ring-3 focus-within:ring-neutral-900/8 has-[[aria-invalid=true]]:border-[oklch(60%_0.236_26)] has-[input:disabled]:cursor-not-allowed has-[input:disabled]:border-neutral-900/8 has-[input:disabled]:text-neutral-900/40 has-[input:disabled]:shadow-none has-[input[readonly]]:cursor-default has-[input[readonly]]:border-transparent has-[input[readonly]]:bg-neutral-900/5 has-[input[readonly]]:shadow-none dark:border-neutral-100/14 dark:bg-neutral-900 dark:text-neutral-100 dark:shadow-[0_1px_2px_-1px_rgb(0_0_0/0.36)] dark:hover:not-focus-within:not-has-[[aria-invalid=true]]:not-has-[input:disabled]:border-neutral-100/32 dark:focus-within:border-[var(--rb-accent,oklch(100%_0_0))] dark:focus-within:ring-neutral-100/8 dark:has-[[aria-invalid=true]]:border-[oklch(65.2%_0.219_26)] dark:has-[input:disabled]:border-neutral-100/8 dark:has-[input:disabled]:text-neutral-100/40 dark:has-[input[readonly]]:bg-neutral-100/5",
  w =
    "h-full w-full min-w-0 flex-1 bg-transparent px-3 outline-none [[data-affix]+&]:ps-2 [&:has(+[data-affix])]:pe-2 placeholder:text-neutral-900/66 disabled:cursor-not-allowed disabled:placeholder:text-neutral-900/40 dark:placeholder:text-neutral-100/66 dark:disabled:placeholder:text-neutral-100/40 dark:[color-scheme:dark]",
  j =
    "flex w-fit items-center gap-2 text-[14px]/[16px] font-[450] text-neutral-900 dark:text-neutral-100",
  N =
    "flex items-start gap-2 text-[13px]/[18px] text-[oklch(51%_0.18_26)] dark:text-[oklch(76%_0.14_26)]",
  y = b(
    k,
    p,
    "rounded-[var(--rb-r-sm,6px)] hover:text-neutral-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--rb-accent,oklch(20.5%_0_0))] dark:focus-visible:outline-[var(--rb-accent,oklch(100%_0_0))] dark:hover:text-neutral-100",
  );
const A = "relative inline-flex h-11 w-full shrink-0 cursor-pointer items-center justify-center gap-2 rounded-control bg-accent px-4 text-sm font-medium whitespace-nowrap text-accent-ink transition-colors duration-150 ease-out select-none hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none",
  E = "mt-5 rounded-control border border-danger/40 bg-danger/10 px-3 py-2.5 text-sm text-danger",
  MESSAGES = {
    state: "The sign-in request expired or did not match. Start again.",
    code: "GitHub did not return an authorization code. Start again.",
    oauth: "GitHub sign-in is not configured on this server.",
    exchange: "GitHub could not complete the sign-in. Try again.",
    rate: "Too many sign-in attempts. Wait a moment, then try again.",
  };
/**
 * Repoint sign-in card, adapted from authentication-1: the demo email/password
 * form is replaced by the single GitHub provider the product actually has.
 * The callback's failure reason arrives as ?error=<code> (mapped below).
 */
/**
 * @param {{ oauthConfigured?: boolean, loginError?: string | null }} [props]
 */
function C({ oauthConfigured = !0, loginError = null } = {}) {
  let [busy, setBusy] = (0, n.useState)(!1),
    error = loginError ?? new URLSearchParams(window.location.search).get("error"),
    detail = error ? (MESSAGES[error] ?? "Sign-in failed. Start again.") : null;
  return (0, t.jsx)("div", {
    className: b(h, "relative flex w-full flex-col"),
    children: (0, t.jsxs)("div", {
      className: "flex w-full flex-col",
      children: [
        (0, t.jsxs)("div", {
          className: b(
            "relative flex min-w-0 flex-col overflow-hidden rounded-card border border-border bg-surface text-ink",
            "shrink-0 p-6 shadow-[0_24px_60px_-36px_rgb(23_23_23/0.28)] sm:p-8",
          ),
          children: [
            (0, t.jsxs)("div", {
              className: "flex flex-col items-center text-center",
              children: [
                (0, t.jsx)("span", {
                  "aria-hidden": "true",
                  className:
                    "flex size-10 items-center justify-center rounded-control bg-accent text-[15px] font-semibold text-accent-ink",
                  children: "R",
                }),
                (0, t.jsx)("h1", {
                  className: b("mt-4 text-2xl/[32px] font-semibold tracking-[-0.02em]", h),
                  children: "Sign in",
                }),
                (0, t.jsx)("p", {
                  className: b(m, p, "mt-1.5"),
                  children: "Continue with GitHub to manage your links.",
                }),
              ],
            }),
            detail &&
              (0, t.jsxs)("div", {
                role: "alert",
                className: E,
                children: [
                  (0, t.jsx)("strong", { className: "font-[450]", children: "Sign-in failed." }),
                  " ",
                  detail,
                ],
              }),
            oauthConfigured
              ? (0, t.jsxs)("a", {
                  href: "/auth/github",
                  "data-login-submit": !0,
                  "aria-busy": busy,
                  onClick: () => setBusy(!0),
                  className: b(A, v, "mt-6 w-full"),
                  children: [
                    (0, t.jsx)(l.n, {
                      icon: x.A,
                      size: 16,
                      strokeWidth: 1.8,
                      "aria-hidden": "true",
                      className: "shrink-0",
                    }),
                    busy ? "Redirecting..." : "Sign in with GitHub",
                  ],
                })
              : (0, t.jsxs)(t.Fragment, {
                  children: [
                    (0, t.jsxs)("button", {
                      type: "button",
                      disabled: !0,
                      className: b(A, v, "mt-6 w-full"),
                      children: [
                        (0, t.jsx)(l.n, {
                          icon: x.A,
                          size: 16,
                          strokeWidth: 1.8,
                          "aria-hidden": "true",
                          className: "shrink-0",
                        }),
                        "Sign in with GitHub",
                      ],
                    }),
                    (0, t.jsx)("p", {
                      className: b(k, p, "mt-2 text-center"),
                      children:
                        "GitHub sign-in is not configured on this server. Set GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET.",
                    }),
                  ],
                }),
            (0, t.jsx)("p", {
              className: b(m, p, "mt-6 border-t border-border pt-4"),
              children:
                "Privacy: Repoint stores no raw IP addresses. The GitHub token is used once to read your profile and is never stored.",
            }),
          ],
        }),
        (0, t.jsx)("p", {
          className: b(m, p, "mt-5 text-center"),
          children: (0, t.jsx)("a", {
            href: "/",
            className:
              "text-neutral-900 dark:text-neutral-100 underline decoration-1 underline-offset-4 hover:decoration-2",
            children: "Back to Repoint",
          }),
        }),
      ],
    }),
  });
}
export default C;
