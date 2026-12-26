// app-shell-1 — extracted from pro.reactbits.dev docs bundle.
// Compiled form kept verbatim: JSX appears as jsx()/jsxs() calls.
import { iconMap } from "../shared/icons.js";
import * as t from "react/jsx-runtime";
import * as n from "react";
import { NavLink, useLocation } from "react-router-dom";
import { HugeiconsIcon } from "../shared/HugeiconsIcon.js";
import { useSession } from "../../../../lib/session";
import { mutationHeaders } from "../../../../api/client";
import { useTheme } from "../../../../lib/theme";
const s = { n: HugeiconsIcon };
const l = { A: iconMap[65174] };
const i = { A: iconMap[44647] };
const c = { A: iconMap[96022] };
const o = { A: iconMap[13473] };
const d = { A: iconMap[80071] };
const u = { A: iconMap[83331] };
const x = { A: iconMap[89289] };
const h = { A: iconMap[59649] };
const p = { A: iconMap[19809] };
const b = { A: iconMap[68142] };
const m = { A: iconMap[5042] };
const f = { A: iconMap[18583] };
const k = { A: iconMap[17601] };
const v = { A: iconMap[20148] };
const g = { A: iconMap[1836] };
const _ = { A: iconMap[66575] };
const w = { A: iconMap[89886] };
let j = (...e) => e.filter(Boolean).join(" ");
function N() {
  let e = (0, n.useRef)(null),
    [r, a] = (0, n.useState)({ start: !1, end: !1 }),
    t = (0, n.useCallback)(() => {
      let r = e.current;
      if (!r) return;
      let { scrollTop: t, scrollHeight: n, clientHeight: s } = r;
      a({ start: t > 1, end: Math.ceil(t + s) < n - 1 });
    }, []);
  return (
    (0, n.useEffect)(() => {
      t();
      let r = e.current,
        a = r?.ownerDocument.defaultView;
      if (!r || !a?.ResizeObserver) return;
      let n = new a.ResizeObserver(t);
      return (n.observe(r), () => n.disconnect());
    }, [t]),
    { ref: e, edges: r, onScroll: t }
  );
}
let y = "text-neutral-900 dark:text-neutral-100",
  A = "text-neutral-900/80 dark:text-neutral-100/80",
  S = "text-neutral-900/66 dark:text-neutral-100/66",
  z = "text-[14px]/[16px] font-[450]",
  D = "text-[12px]/[16px] font-normal tabular-nums",
  C = "font-mono text-[12px]/[16px] tabular-nums",
  E =
    "relative inline-flex shrink-0 cursor-pointer items-center justify-center whitespace-nowrap select-none transition-[color,background-color,border-color,box-shadow,outline-color,scale,filter] duration-[120ms] ease-[cubic-bezier(0.2,0,0,1)] active:scale-[0.98] active:duration-[60ms] motion-reduce:active:scale-100 disabled:cursor-not-allowed aria-busy:cursor-progress focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--rb-accent,oklch(20.5%_0_0))] dark:focus-visible:outline-[var(--rb-accent,oklch(100%_0_0))] bg-transparent text-neutral-900 hover:not-disabled:bg-neutral-900/5 active:bg-neutral-900/8 aria-pressed:bg-neutral-900/9 disabled:text-neutral-900/40 dark:text-neutral-100 dark:hover:not-disabled:bg-neutral-100/5 dark:active:bg-neutral-100/8 dark:aria-pressed:bg-neutral-100/9 dark:disabled:text-neutral-100/40",
  H = "size-8 rounded-[var(--rb-r-sm,6px)]",
  I =
    "relative flex min-w-0 flex-col overflow-hidden rounded-[var(--rb-r-lg,10px)] border border-neutral-900/10 dark:border-neutral-100/14 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100",
  P =
    "transition-opacity duration-[160ms] ease-[cubic-bezier(0.2,0,0,1)] starting:opacity-0 motion-reduce:transition-none",
  HEADER_TITLE = "hidden min-w-0 flex-1 items-center gap-2 lg:flex",
  W =
    "border-r border-border bg-surface text-ink",
  F =
    "flex h-8 w-full min-w-0 cursor-pointer items-center gap-2 rounded-[var(--rb-r-sm,6px)] px-2 text-left text-[14px]/[16px] font-[450] text-neutral-900/80 transition-[background-color,color] duration-[120ms] ease-[cubic-bezier(0.2,0,0,1)] [&_svg]:shrink-0 hover:bg-neutral-900/5 hover:text-neutral-900 aria-[current=page]:bg-neutral-900/9 aria-[current=page]:text-neutral-900 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--rb-accent,oklch(20.5%_0_0))] dark:focus-visible:outline-[var(--rb-accent,oklch(100%_0_0))] dark:text-neutral-100/80 dark:hover:bg-neutral-100/5 dark:hover:text-neutral-100 dark:aria-[current=page]:bg-neutral-100/9 dark:aria-[current=page]:text-neutral-100",
  O =
    "px-2 pt-4 pb-1 text-[12px]/[16px] font-normal tabular-nums text-neutral-900/66 dark:text-neutral-100/66",
  $ =
    "rounded-[var(--rb-r-sm,6px)] hover:text-neutral-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--rb-accent,oklch(20.5%_0_0))] dark:focus-visible:outline-[var(--rb-accent,oklch(100%_0_0))] dark:hover:text-neutral-100",
  L = "text-neutral-900/66 dark:text-neutral-100/66 select-none",
  R =
    "h-8 border-b border-neutral-900/8 px-3 text-left align-middle text-[12px]/[16px] font-normal tabular-nums whitespace-nowrap text-neutral-900/66 dark:text-neutral-100/66 first:ps-4 last:pe-4 dark:border-neutral-100/8",
  M =
    "h-10 border-b border-neutral-900/8 px-3 align-middle whitespace-nowrap text-neutral-900 dark:text-neutral-100 group-last:border-b-0 first:ps-4 last:pe-4 dark:border-neutral-100/8",
  T = "text-right tabular-nums",
  q = [
    { label: "In transit", current: !0 },
    { label: "Awaiting pickup", current: !1 },
    { label: "Delivered", current: !1 },
    { label: "Cancelled", current: !1 },
  ],
  B = [
    { name: "Newark distribution centre", needsAttention: !1 },
    { name: "Memphis sortation hub", needsAttention: !1 },
    { name: "Fresno cross-dock", needsAttention: !0 },
    { name: "Laredo border yard", needsAttention: !1 },
    { name: "Rotterdam gateway", needsAttention: !1 },
  ],
  K = [
    { label: "Workspace settings", icon: l.A },
    { label: "Invite teammate", icon: i.A },
    { label: "Documentation", icon: c.A },
  ],
  V = [
    { label: "Account settings", icon: l.A },
    { label: "Notification preferences", icon: o.A },
    { label: "Keyboard shortcuts", icon: d.A },
    { label: "Sign out", icon: u.A },
  ],
  U = [
    {
      label: "On-time delivery",
      value: "94.2%",
      delta: "+1.8 pts vs last week",
    },
    {
      label: "Shipments in transit",
      value: "1,284",
      delta: "+96 vs last week",
    },
    {
      label: "Average transit time",
      value: "3.4 days",
      delta: "−0.2 days vs last week",
    },
    { label: "Open claims", value: "6", delta: "+2 vs last week" },
  ],
  J = [
    {
      reference: "SHP-40912",
      consignee: "Brightwater Municipal Utilities District",
      carrier: "Ardent Freightways",
      status: "In transit",
      eta: "Aug 11",
      value: "$42,180",
    },
    {
      reference: "SHP-40908",
      consignee: "Kettleworth Foods",
      carrier: "Novara Lines",
      status: "In transit",
      eta: "Aug 11",
      value: "$8,940",
    },
    {
      reference: "SHP-40901",
      consignee: "Halverson Marine Supply",
      carrier: "Ardent Freightways",
      status: "Held",
      eta: "Aug 13",
      value: "$17,620",
    },
    {
      reference: "SHP-40897",
      consignee: "Pinegrove Cabinetry",
      carrier: null,
      status: "Awaiting pickup",
      eta: "Aug 12",
      value: "$3,410",
    },
    {
      reference: "SHP-40892",
      consignee: "Corsair Metalworks",
      carrier: "Trellis Logistics",
      status: "In transit",
      eta: "Aug 12",
      value: "$26,750",
    },
    {
      reference: "SHP-40886",
      consignee: "Delacroix Paper",
      carrier: "Novara Lines",
      status: "In transit",
      eta: "Aug 13",
      value: "$6,205",
    },
    {
      reference: "SHP-40881",
      consignee: "Oakhaven Brewing",
      carrier: "Trellis Logistics",
      status: "Delivered",
      eta: "Aug 8",
      value: "$11,340",
    },
    {
      reference: "SHP-40877",
      consignee: "Stellamar Seafood",
      carrier: "Ardent Freightways",
      status: "In transit",
      eta: "Aug 14",
      value: "$19,880",
    },
    {
      reference: "SHP-40870",
      consignee: "Vandergrift Tooling",
      carrier: "Meridian Carriers",
      status: "Awaiting pickup",
      eta: "Aug 14",
      value: "$4,960",
    },
    {
      reference: "SHP-40864",
      consignee: "Cloudbank Textiles",
      carrier: "Novara Lines",
      status: "In transit",
      eta: "Aug 15",
      value: "$9,275",
    },
    {
      reference: "SHP-40859",
      consignee: "Rowanberry Organics",
      carrier: "Trellis Logistics",
      status: "Delivered",
      eta: "Aug 9",
      value: "$2,830",
    },
    {
      reference: "SHP-40851",
      consignee: "Ferris Point Aggregates",
      carrier: "Meridian Carriers",
      status: "In transit",
      eta: "Aug 15",
      value: "$31,470",
    },
    {
      reference: "SHP-40846",
      consignee: "Windhollow Instruments",
      carrier: "Ardent Freightways",
      status: "In transit",
      eta: "Aug 16",
      value: "$7,690",
    },
    {
      reference: "SHP-40840",
      consignee: "Juniper Hollow Distillery",
      carrier: "Meridian Carriers",
      status: "In transit",
      eta: "Aug 16",
      value: "$5,120",
    },
  ],
  G = {
    "In transit": "text-neutral-900 dark:text-neutral-100",
    "Awaiting pickup": "text-neutral-900 dark:text-neutral-100",
    Delivered: "text-neutral-900/80 dark:text-neutral-100/80",
    Held: "text-[oklch(51%_0.18_26)] dark:text-[oklch(76%_0.14_26)]",
  };
function Q({ status: e }) {
  return (0, t.jsxs)("span", {
    className: j(
      "inline-flex items-start gap-1.5 text-[14px]/[16px] font-[450] tabular-nums",
      G[e],
      "whitespace-nowrap",
    ),
    children: [
      "In transit" === e &&
        (0, t.jsx)("span", {
          className: "flex h-lh shrink-0 items-center",
          children: (0, t.jsx)("span", {
            "aria-hidden": "true",
            className:
              "inline-block size-2.5 shrink-0 rounded-full border border-current border-t-transparent animate-spin motion-reduce:animate-none",
          }),
        }),
      e,
    ],
  });
}
function X({ onClose: e }) {
  let { ref: r, edges: a, onScroll: l } = N(),
    [i, c] = (0, n.useState)(!0),
    [o, d] = (0, n.useState)(!1),
    [u, g] = (0, n.useState)(!1),
    _ = (0, n.useRef)(null),
    w = (0, n.useRef)(null),
    A = (0, n.useRef)(null),
    C = (0, n.useId)(),
    I = (e) => {
      (d(!1), g(!1), e && w.current?.focus({ preventScroll: !0 }));
    };
  let { me: session } = useSession(),
    account = session?.user,
    MENU = "relative flex min-h-8 w-full cursor-default items-center gap-2 rounded-[var(--rb-r-sm,6px)] px-2 py-1.5 text-left text-[14px]/[16px] font-[450] text-neutral-900 outline-none select-none [&_svg]:shrink-0 [&_svg]:text-neutral-900/80 hover:bg-neutral-900/5 focus-visible:bg-neutral-900/5 data-[highlighted]:bg-neutral-900/5 aria-selected:bg-neutral-900/9 aria-disabled:cursor-not-allowed aria-disabled:text-neutral-900/40 dark:text-neutral-100 dark:[&_svg]:text-neutral-100/80 dark:hover:bg-neutral-100/5 dark:focus-visible:bg-neutral-100/5 dark:data-[highlighted]:bg-neutral-100/5 dark:aria-selected:bg-neutral-100/9 dark:aria-disabled:text-neutral-100/40";
  return (
    (0, n.useEffect)(() => {
      if (!o) return;
      let e = _.current,
        r = e?.ownerDocument ?? document,
        a = requestAnimationFrame(() => {
          (g(!0),
            A.current
              ?.querySelector('[role="menuitem"]')
              ?.focus({ preventScroll: !0 }));
        }),
        t = (r) => {
          e?.contains(r.target) || I(!1);
        },
        n = (e) => {
          let a = Array.from(
            A.current?.querySelectorAll('[role="menuitem"]') ?? [],
          );
          if (0 === a.length) return;
          let t = a.indexOf(r.activeElement);
          "Escape" === e.key
            ? (e.preventDefault(), I(!0))
            : "ArrowDown" === e.key
              ? (e.preventDefault(),
                a[t < 0 || t === a.length - 1 ? 0 : t + 1]?.focus({
                  preventScroll: !0,
                }))
              : "ArrowUp" === e.key
                ? (e.preventDefault(),
                  a[t <= 0 ? a.length - 1 : t - 1]?.focus({
                    preventScroll: !0,
                  }))
                : "Home" === e.key
                  ? (e.preventDefault(), a[0]?.focus({ preventScroll: !0 }))
                  : "End" === e.key
                    ? (e.preventDefault(),
                      a[a.length - 1]?.focus({ preventScroll: !0 }))
                    : "Tab" === e.key &&
                      ((!e.shiftKey && r.activeElement === a[a.length - 1]) ||
                        (e.shiftKey && r.activeElement === a[0])) &&
                      I(!1);
        };
      return (
        r.addEventListener("pointerdown", t),
        r.addEventListener("keydown", n),
        () => {
          (cancelAnimationFrame(a),
            r.removeEventListener("pointerdown", t),
            r.removeEventListener("keydown", n));
        }
      );
    }, [o]),
    (0, t.jsxs)(t.Fragment, {
      children: [
        (0, t.jsxs)("div", {
          className: "flex h-14 shrink-0 items-center gap-2.5 border-b border-border px-3",
          children: [
            (0, t.jsx)("span", {
              "aria-hidden": "true",
              className: j(
                "inline-flex shrink-0 items-center justify-center overflow-hidden rounded-[var(--rb-r-sm,8px)] bg-accent text-accent-ink select-none",
                "size-8",
                z,
              ),
              children: "R",
            }),
            (0, t.jsxs)("div", {
              className: "min-w-0 flex-1",
              children: [
                (0, t.jsx)("p", {
                  className: j(z, "truncate"),
                  children: "Repoint",
                }),
                (0, t.jsx)("p", {
                  className: j(D, S, "truncate"),
                  children: "Stable links",
                }),
              ],
            }),
            e
              ? (0, t.jsx)("button", {
                  type: "button",
                  "aria-label": "Close navigation",
                  onClick: e,
                  className: j(E, H),
                  children: (0, t.jsx)(s.n, {
                    icon: x.A,
                    size: 16,
                    strokeWidth: 1.8,
                    "aria-hidden": "true",
                  }),
                })
              : (0, t.jsx)("button", {
                  type: "button",
                  "aria-label": "Workspace options",
                  className: j(E, H),
                  children: (0, t.jsx)(s.n, {
                    icon: h.A,
                    size: 16,
                    strokeWidth: 1.8,
                    "aria-hidden": "true",
                  }),
                }),
          ],
        }),
        (0, t.jsxs)("div", {
          className: "relative min-h-0 flex-1",
          children: [
            (0, t.jsxs)("nav", {
              ref: r,
              onScroll: l,
              "aria-label": "Primary",
              className: "h-full overflow-y-auto px-2 pb-3",
              children: [
                (0, t.jsxs)("div", {
                  children: [
                    (0, t.jsx)("p", { className: O, children: "Workspace" }),
                    (0, t.jsxs)("ul", {
                      className: "space-y-0.5",
                      children: [
                        (0, t.jsx)("li", {
                          children: (0, t.jsxs)(NavLink, {
                            to: "/dashboard",
                            end: !0,
                            onClick: e,
                            className: F,
                            children: [
                              (0, t.jsx)(s.n, { icon: p.A, size: 16, strokeWidth: 1.8, "aria-hidden": "true" }),
                              (0, t.jsx)("span", { className: "min-w-0 flex-1 truncate", children: "Dashboard" }),
                            ],
                          }),
                        }),
                        (0, t.jsx)("li", {
                          children: (0, t.jsxs)(NavLink, {
                            to: "/account/sessions",
                            onClick: e,
                            className: F,
                            children: [
                              (0, t.jsx)(s.n, { icon: f.A, size: 16, strokeWidth: 1.8, "aria-hidden": "true" }),
                              (0, t.jsx)("span", { className: "min-w-0 flex-1 truncate", children: "Sessions" }),
                            ],
                          }),
                        }),
                        (0, t.jsx)("li", {
                          children: (0, t.jsxs)(NavLink, {
                            to: "/docs",
                            onClick: e,
                            className: F,
                            children: [
                              (0, t.jsx)(s.n, { icon: k.A, size: 16, strokeWidth: 1.8, "aria-hidden": "true" }),
                              (0, t.jsx)("span", { className: "min-w-0 flex-1 truncate", children: "Docs" }),
                            ],
                          }),
                        }),
                        (0, t.jsx)("li", {
                          children: (0, t.jsxs)(NavLink, {
                            to: "/",
                            end: !0,
                            onClick: e,
                            className: F,
                            children: [
                              (0, t.jsx)(s.n, { icon: b.A, size: 16, strokeWidth: 1.8, "aria-hidden": "true" }),
                              (0, t.jsx)("span", { className: "min-w-0 flex-1 truncate", children: "Home" }),
                            ],
                          }),
                        }),
                      ],
                    }),
                    (0, t.jsx)("div", {
                      className: "mx-2 mt-4 rounded-[var(--rb-r-sm,8px)] border border-border bg-bg px-3 py-2.5",
                      children: (0, t.jsxs)("p", {
                        className: "text-[13px]/[18px] text-muted",
                        children: [
                          (0, t.jsx)("span", { className: "block font-medium text-ink", children: "Evidence, not guesses" }),
                          "Every hit is logged against the version that was live, with bots labeled and raw rows kept.",
                        ],
                      }),
                    }),
                  ],
                }),
              ],
            }),
            (0, t.jsx)("div", {
              "aria-hidden": "true",
              className: j(
                "bg-linear-to-b from-white to-transparent transition-opacity duration-[120ms] ease-[cubic-bezier(0.2,0,0,1)] dark:from-neutral-900",
                "pointer-events-none absolute inset-x-0 top-0 h-8",
                a.start ? "opacity-100" : "opacity-0",
              ),
            }),
            (0, t.jsx)("div", {
              "aria-hidden": "true",
              className: j(
                "bg-linear-to-t from-white to-transparent transition-opacity duration-[120ms] ease-[cubic-bezier(0.2,0,0,1)] dark:from-neutral-900",
                "pointer-events-none absolute inset-x-0 bottom-0 h-8",
                a.end ? "opacity-100" : "opacity-0",
              ),
            }),
          ],
        }),
        (0, t.jsxs)("div", {
          ref: _,
          className: j(
            "border-t border-neutral-900/8 dark:border-neutral-100/8",
            "relative shrink-0 space-y-0.5 p-2",
          ),
          children: [
            (0, t.jsxs)("button", {
              ref: w,
              type: "button",
              "data-account-menu-toggle": !0,
              "aria-haspopup": "menu",
              "aria-expanded": o,
              onClick: () => (o ? I(!1) : d(!0)),
              className: j(
                "relative inline-flex shrink-0 cursor-pointer items-center justify-center whitespace-nowrap select-none transition-[color,background-color,border-color,box-shadow,outline-color,scale,filter] duration-[120ms] ease-[cubic-bezier(0.2,0,0,1)] active:scale-[0.98] active:duration-[60ms] motion-reduce:active:scale-100 disabled:cursor-not-allowed aria-busy:cursor-progress focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--rb-accent,oklch(20.5%_0_0))] dark:focus-visible:outline-[var(--rb-accent,oklch(100%_0_0))] bg-transparent text-neutral-900/80 hover:not-disabled:bg-neutral-900/5 hover:not-disabled:text-neutral-900 active:bg-neutral-900/8 aria-expanded:bg-neutral-900/5 aria-expanded:text-neutral-900 disabled:text-neutral-900/40 dark:text-neutral-100/80 dark:hover:not-disabled:bg-neutral-100/5 dark:hover:not-disabled:text-neutral-100 dark:active:bg-neutral-100/8 dark:aria-expanded:bg-neutral-100/5 dark:aria-expanded:text-neutral-100 dark:disabled:text-neutral-100/40",
                "h-11 gap-2 rounded-[var(--rb-r-sm,6px)] px-5 text-[16px]/[20px] font-[450] tracking-[-0.01em]",
                "mt-1 w-full gap-2.5 pr-2 pl-1 text-left",
              ),
              children: [
                (0, t.jsx)("span", {
                  "aria-hidden": "true",
                  className:
                    "relative inline-flex size-8 shrink-0 overflow-hidden rounded-full select-none",
                  children: (0, t.jsx)("span", {
                    className:
                      "flex size-full items-center justify-center rounded-[inherit] border border-neutral-900/12 dark:border-neutral-100/14 bg-white dark:bg-neutral-900 text-[12px]/[16px] font-[450] tabular-nums text-neutral-900 dark:text-neutral-100",
                    children: account ? account.login.slice(0, 1).toUpperCase() : "?",
                  }),
                }),
                (0, t.jsxs)("span", {
                  className: "min-w-0 flex-1",
                  children: [
                    (0, t.jsx)("span", {
                      className: j(z, y, "block truncate"),
                      children: account?.login ?? "Signed out",
                    }),
                    (0, t.jsx)("span", {
                      className: j(D, S, "block truncate"),
                      children: account ? "Signed in" : "Not signed in",
                    }),
                  ],
                }),
                (0, t.jsx)(s.n, {
                  icon: v.A,
                  size: 16,
                  strokeWidth: 1.8,
                  "aria-hidden": "true",
                  className: j("shrink-0", o && "rotate-180"),
                }),
              ],
            }),
            o &&
              (0, t.jsx)("div", {
                ref: A,
                id: "account-menu-panel",
                role: "menu",
                "aria-label": "Account",
                className: j(
                  "min-w-48 max-w-[min(480px,calc(100vw-2rem))] overflow-x-hidden overflow-y-auto overscroll-contain rounded-[var(--rb-r-lg,10px)] border border-neutral-900/10 dark:border-neutral-100/14 bg-white dark:bg-neutral-900 p-1 text-neutral-900 dark:text-neutral-100 outline-none shadow-[0_12px_24px_-12px_rgb(0_0_0/0.2)] dark:shadow-[0_12px_24px_-12px_rgb(0_0_0/0.6)]",
                  P,
                  "absolute bottom-[calc(100%-0.25rem)] left-2 right-2 z-30",
                  u ? "opacity-100" : "opacity-0",
                ),
                children: [
                  (0, t.jsx)(
                    NavLink,
                    {
                      to: "/dashboard",
                      role: "menuitem",
                      onClick: () => {
                        I(!0);
                        e && e();
                      },
                      className: MENU,
                      children: "Dashboard",
                    },
                    "Dashboard",
                  ),
                  (0, t.jsx)(
                    NavLink,
                    {
                      to: "/account/sessions",
                      role: "menuitem",
                      onClick: () => {
                        I(!0);
                        e && e();
                      },
                      className: MENU,
                      children: "Sessions",
                    },
                    "Sessions",
                  ),
                  (0, t.jsx)(
                    NavLink,
                    {
                      to: "/docs",
                      role: "menuitem",
                      onClick: () => {
                        I(!0);
                        e && e();
                      },
                      className: MENU,
                      children: "Docs",
                    },
                    "Docs",
                  ),
                  account
                    ? (0, t.jsx)(
                        "button",
                        {
                          type: "button",
                          role: "menuitem",
                          onClick: async () => {
                            await fetch("/logout", {
                              method: "POST",
                              headers: mutationHeaders(),
                            });
                            window.location.assign("/");
                          },
                          className: MENU,
                          children: "Sign out",
                        },
                        "Sign out",
                      )
                    : (0, t.jsx)(
                        "a",
                        {
                          href: "/login",
                          role: "menuitem",
                          onClick: () => I(!0),
                          className: MENU,
                          children: "Sign in",
                        },
                        "Sign in",
                      ),
                ],
              }),
          ],
        }),
      ],
    })
  );
}
/** Theme toggle for the shell header; the attribute is set before paint by theme.js. */
function TH() {
  let { theme: e, toggle: r } = useTheme(),
    a = "dark" === e;
  return (0, t.jsx)("button", {
    type: "button",
    "data-theme-toggle": !0,
    onClick: r,
    "aria-label": a ? "Light theme" : "Dark theme",
    "aria-pressed": a,
    className: j(E, H),
    children: (0, t.jsxs)("svg", {
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      strokeWidth: 1.8,
      "aria-hidden": "true",
      className: "size-4",
      children: [
        (0, t.jsx)("circle", { cx: 12, cy: 12, r: 9 }),
        (0, t.jsx)("path", { d: "M12 3a9 9 0 0 0 0 18Z", fill: "currentColor", stroke: "none" }),
      ],
    }),
  });
}
/** Current section label in the desktop header, kept in step with the router. */
function HeaderTitle() {
  let { pathname } = useLocation();
  let label = "Dashboard";
  if (pathname === "/") label = "Home";
  else if (pathname.startsWith("/links/")) label = "Link detail";
  else if (pathname.startsWith("/account/sessions")) label = "Sessions";
  else if (pathname === "/docs" || pathname.startsWith("/docs/")) label = "Docs";
  else if (pathname === "/login") label = "Sign in";
  return (0, t.jsxs)("div", {
    className: HEADER_TITLE,
    children: [
      (0, t.jsx)("span", { className: "text-sm font-medium text-ink", children: "Repoint" }),
      (0, t.jsx)("span", { "aria-hidden": "true", className: "text-muted", children: "/" }),
      (0, t.jsx)("span", { className: "truncate text-sm text-muted", children: label }),
    ],
  });
}
function Y({ children: kid }) {
  let [e, r] = (0, n.useState)(!1),
    [a, l] = (0, n.useState)(!1),
    { ref: i, edges: c, onScroll: o } = N(),
    d = (0, n.useRef)(!1),
    u = (0, n.useRef)(null),
    x = (0, n.useRef)(null);
  let currentPath = useLocation().pathname;
  (0, n.useEffect)(() => {
    i.current?.scrollTo?.({ top: 0 });
  }, [currentPath]);
  ((0, n.useEffect)(() => {
      if (!e) return;
      let a = x.current,
        t = a?.ownerDocument ?? document,
        n = requestAnimationFrame(() => l(!0)),
        s = () =>
          Array.from(
            a?.querySelectorAll(
              'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
            ) ?? [],
          ).filter((e) => !e.hasAttribute("disabled"));
      d.current && (s()[0]?.focus({ preventScroll: !0 }), (d.current = !1));
      let i = (e) => {
        if ("Escape" === e.key) {
          (r(!1), l(!1), u.current?.focus({ preventScroll: !0 }));
          return;
        }
        if ("Tab" !== e.key) return;
        let a = s(),
          n = a[0],
          i = a[a.length - 1];
        n &&
          i &&
          (e.shiftKey && t.activeElement === n
            ? (e.preventDefault(), i.focus({ preventScroll: !0 }))
            : e.shiftKey ||
              t.activeElement !== i ||
              (e.preventDefault(), n.focus({ preventScroll: !0 })));
      };
      return (
        t.addEventListener("keydown", i),
        () => {
          (cancelAnimationFrame(n), t.removeEventListener("keydown", i));
        }
      );
    }, [e]));
  let h = () => {
    (r(!1), l(!1), u.current?.focus({ preventScroll: !0 }));
  };
  return (0, t.jsxs)("div", {
    className: j("bg-bg text-ink", "relative flex h-dvh w-full overflow-hidden"),
    children: [
      (0, t.jsx)("aside", {
        className: j(W, "hidden w-64 shrink-0 flex-col lg:flex"),
        children: (0, t.jsx)(X, {}),
      }),
      (0, t.jsxs)("div", {
        className: j("bg-bg", "flex min-w-0 flex-1 flex-col"),
        children: [
          (0, t.jsxs)("header", {
            className: j(
              "border-b border-border bg-surface",
              "flex h-14 shrink-0 items-center gap-3 px-4 sm:px-6",
            ),
            children: [
              (0, t.jsx)("button", {
                ref: u,
                type: "button",
                "aria-label": "Open navigation",
                "aria-expanded": e,
                onClick: () => {
                  ((d.current = !0), r(!0));
                },
                className: j(E, H, "lg:hidden"),
                children: (0, t.jsx)(s.n, {
                  icon: g.A,
                  size: 16,
                  strokeWidth: 1.8,
                  "aria-hidden": "true",
                }),
              }),
              (0, t.jsxs)("span", {
                className: "flex min-w-0 flex-1 items-center gap-2 lg:hidden",
                children: [
                  (0, t.jsx)("span", {
                    "aria-hidden": "true",
                    className:
                      "flex size-7 shrink-0 items-center justify-center rounded-[var(--rb-r-sm,8px)] bg-accent text-[13px] font-medium text-accent-ink",
                    children: "R",
                  }),
                  (0, t.jsx)("span", {
                    className: j(z, "truncate"),
                    children: "Repoint",
                  }),
                ],
              }),
              (0, t.jsx)(HeaderTitle, {}),
              (0, t.jsx)("div", {
                className: "flex shrink-0 items-center gap-1",
                children: (0, t.jsx)(TH, {}),
              }),
            ],
          }),
          (0, t.jsx)("main", {
            ref: i,
            onScroll: o,
            id: "main",
            className: "min-h-0 flex-1 overflow-y-auto",
            children: kid,
          }),
          (0, t.jsxs)("footer", {
            className:
              "flex shrink-0 items-center justify-between gap-x-4 border-t border-border bg-surface px-4 py-2 text-[12px]/[16px] text-muted sm:px-6",
            children: [
              (0, t.jsx)("p", {
                className: "min-w-0 truncate",
                children:
                  "Privacy: no raw IP addresses stored; visitor hashes rotate daily.",
              }),
              (0, t.jsx)("p", {
                className: "hidden shrink-0 font-mono text-[12px]/[16px] sm:block",
                children: "self-hosted / SQLite",
              }),
            ],
          }),
        ],
      }),
      e &&
        (0, t.jsxs)("div", {
          className: "lg:hidden",
          children: [
            (0, t.jsx)("button", {
              type: "button",
              "aria-label": "Close navigation overlay",
              onClick: h,
              tabIndex: -1,
              className: j(
                "bg-neutral-900/25 dark:bg-neutral-950/60",
                P,
                "absolute inset-0 z-30 cursor-pointer",
                a ? "opacity-100" : "opacity-0",
              ),
            }),
            (0, t.jsx)("aside", {
              ref: x,
              role: "dialog",
              "aria-modal": "true",
              "aria-label": "Navigation",
              className: j(
                W,
                "shadow-[0_12px_24px_-12px_rgb(0_0_0/0.2)] dark:shadow-[0_12px_24px_-12px_rgb(0_0_0/0.6)]",
                P,
                "absolute inset-y-0 left-0 z-40 flex w-72 max-w-[85%] flex-col",
                a ? "opacity-100" : "opacity-0",
              ),
              children: (0, t.jsx)(X, { onClose: h }),
            }),
          ],
        }),
    ],
  });
}
export default Y;
