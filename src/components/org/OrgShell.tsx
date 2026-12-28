"use client";

import { Suspense, useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import "@/styles/access-theme.css";
import "@/styles/org-theme-bridge.css";
import {
  BarChart3,
  CalendarDays,
  FileCode2,
  LayoutDashboard,
  Mail,
  MessageSquare,
  Users,
} from "lucide-react";
import { AccessLogo } from "@/components/AccessLogo";
import { useEdgeMask } from "@/lib/client/useEdgeMask";
import { useOrgRole } from "@/lib/client/useOrgRole";
import { SessionExpiryNotice } from "./SessionExpiryNotice";
import { SignOutButton } from "./SignOutButton";

const NAV = [
  { href: "/org/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/org/problems", label: "Problems", icon: FileCode2 },
  { href: "/org/contests", label: "Contests", icon: CalendarDays },
  { href: "/org/participants", label: "Students", icon: Users },
  { href: "/org/support", label: "Support", icon: MessageSquare },
  { href: "/org/mails", label: "Mails", icon: Mail },
  { href: "/org/visits", label: "Site visits", icon: BarChart3 },
] as const;

/** Refused to everybody else by the page itself. */
const OWNER_ADMIN_ONLY: readonly string[] = ["/org/visits"];

/** Sections an intern has no business in, so the nav does not offer them.
 *
 *  Cosmetic. Every one of these refuses an intern server side, and this
 *  list going stale would show a tab that 403s rather than open a door.
 *  The point is not to stop anyone, it is to stop the sidebar advertising
 *  six pages when four of them are closed. */
const INTERN_HIDDEN: readonly string[] = [
  "/org/problems",
  "/org/participants",
  "/org/mails",
  "/org/support",
  // /org/fleet is no longer in NAV at all, so there is no tab to hide. The
  // route still refuses an intern server side, which is what actually
  // closed that door; this list only decides what the sidebar offers.
  "/org/fleet",
];

/** Purple keyboard focus ring, the same token as the Astryx content (#7c3aed). */
const FOCUS =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-600";

export function OrgShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  // The layout seeds this before rendering role-specific navigation.
  const { role } = useOrgRole();

  const nav = NAV.filter(
    ({ href }) =>
      !((!role || role === "intern") && INTERN_HIDDEN.includes(href)) &&
      !(role !== "owner" && role !== "admin" && OWNER_ADMIN_ONLY.includes(href)),
  );
  const headerRef = useRef<HTMLElement>(null);
  const mobileNavRef = useRef<HTMLElement>(null);

  // Center the active link by scrolling only the nav itself. scrollIntoView
  // would also move the browser's sequential focus starting point, so the
  // first Tab would skip the links before the active one.
  useEffect(() => {
    const nav = mobileNavRef.current;
    const active = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !active) return;
    nav.scrollLeft =
      active.offsetLeft - (nav.clientWidth - active.offsetWidth) / 2;
  }, [pathname, role]);

  // Fade the edge the nav can still scroll toward, so hidden sections show.
  const navMask = useEdgeMask(mobileNavRef);

  // Below lg the header is sticky: keep focused and scrolled-to elements, and
  // their focus ring (2px plus 2px offset), out from under it by padding the
  // scroll root with its measured height plus a ring allowance. Nothing when
  // the header is hidden at lg and up.
  useEffect(() => {
    const header = headerRef.current;
    if (!header) return;
    const root = document.documentElement;
    const update = () => {
      const h = header.offsetHeight;
      root.style.setProperty("--org-shell-header-height", `${h}px`);
      root.style.scrollPaddingTop = h > 0 ? `calc(${h}px + 0.5rem)` : "0px";
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(header);
    return () => {
      ro.disconnect();
      root.style.removeProperty("--org-shell-header-height");
      root.style.scrollPaddingTop = "";
    };
  }, []);

  const isActive = (href: (typeof NAV)[number]["href"]) =>
    href === "/org/dashboard" ? pathname === href : pathname.startsWith(href);

  return (
    // `data-access-theme` brings the homepage's tokens into scope and
    // `data-org-theme` maps the portal's slate ramp onto them, so the two
    // halves of the product stop reading as two products. See
    // src/styles/org-theme-bridge.css.
    <div
      data-access-theme
      data-org-theme
      className="light flex min-h-screen min-w-0 flex-col bg-slate-50 text-slate-900 lg:flex-row"
    >
      <a
        href="#org-main"
        className={`sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded-lg focus:bg-white focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-slate-900 focus:shadow ${FOCUS}`}
      >
        Skip to content
      </a>
      <aside className="hidden w-60 flex-shrink-0 flex-col border-r border-slate-200 bg-white lg:flex">
        <div className="px-5 py-6">
          <AccessLogo title="Access" className="h-[26px] w-auto text-black" />
          <p className="mt-2 text-xs text-slate-500">Organization</p>
        </div>

        <nav aria-label="Organization" className="flex-1 space-y-1 px-3">
          {nav.map(({ href, label, icon: Icon }) => {
            // startsWith so a detail page keeps its section highlighted —
            // except the dashboard, which every path would match.
            const active = isActive(href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition ${FOCUS} ${
                  active
                    ? "bg-slate-900 font-medium text-white"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                <Icon className="h-4 w-4" />
                {label}
              </Link>
            );
          })}
        </nav>

        <div className="sticky bottom-0 space-y-1 border-t border-slate-200 bg-white p-3">
          <SignOutButton
            className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-slate-600 transition hover:bg-slate-100 disabled:opacity-60 ${FOCUS}`}
          />
        </div>
      </aside>

      <header
        ref={headerRef}
        className="sticky top-0 z-30 border-b border-slate-200 bg-white lg:hidden"
      >
        <div className="flex min-h-12 flex-wrap items-center px-4">
          <AccessLogo title="Access" className="h-[25px] w-auto text-black" />
          <p className="ml-3 mr-auto text-sm text-slate-500">Organization</p>
          <SignOutButton
            className={`-mr-3 flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm text-slate-600 transition hover:bg-slate-100 disabled:opacity-60 ${FOCUS}`}
          />
        </div>
        <nav
          ref={mobileNavRef}
          aria-label="Organization"
          // pt-1 leaves room for the focus ring, which the scroller would clip.
          className="flex gap-1 overflow-x-auto px-2 pb-2 pt-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          style={navMask}
        >
          {nav.map(({ href, label, icon: Icon }) => {
            const active = isActive(href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                onFocus={(event) =>
                  event.currentTarget.scrollIntoView({
                    block: "nearest",
                    inline: "nearest",
                  })
                }
                className={`scroll-mx-2 flex min-h-11 flex-none items-center gap-2 rounded-lg px-3 text-sm transition ${FOCUS} ${
                  active
                    ? "bg-slate-900 font-medium text-white"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                <Icon aria-hidden="true" className="h-4 w-4" />
                {label}
              </Link>
            );
          })}
        </nav>
      </header>

      <main
        id="org-main"
        tabIndex={-1}
        className="min-w-0 w-full flex-1 outline-none"
      >
        {/* Keep streamed route hydration inside the content boundary so a slow
            child cannot suspend and restart the persistent shell. */}
        <Suspense fallback={null}>{children}</Suspense>
        <SessionExpiryNotice />
      </main>
    </div>
  );
}

/** Side margin of a console page. The header and the body share it, so they start at the same edge. */
export const PAGE_GUTTER = "px-4 sm:px-6 md:px-8";

/** Everything below the header of a page. */
export function PageBody({ children }: { children: React.ReactNode }) {
  return <div className={`${PAGE_GUTTER} py-6`}>{children}</div>;
}

export function PageHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  return (
    <header className={`flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 bg-white py-5 md:py-6 ${PAGE_GUTTER}`}>
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-950">
          {title}
        </h1>
        {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
      </div>
      {action}
    </header>
  );
}
