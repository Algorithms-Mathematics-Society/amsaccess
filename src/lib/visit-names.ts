/**
 * Everything the public site counts, and nothing else: a name that is not in
 * these lists is refused, so no visitor can add one.
 */
export const ACTIONS = {
  plan: "Clicks on “Plan a round”",
  quote: "Clicks on “Get a quote”",
  download: "Clicks on an installer",
  form_started: "Contact form started",
  form_sent: "Contact form sent",
} as const;
export type Action = keyof typeof ACTIONS;

const PAGES = [
  "/",
  "/product",
  "/pricing",
  "/contact",
  "/download",
  "/about",
  "/security",
  "/docs",
  "/changelog",
  "/privacy",
  "/terms",
  "/use-cases/coding-contests",
  "/use-cases/technical-hiring",
  "/use-cases/programming-exams",
  "/use-cases/proctored-coding-tests",
  "/use-cases/lockdown-browser",
];

/** The name a page is counted under, or null. All guides count as one page. */
export function pageName(pathname: string, host = ""): string | null {
  // The app host shows the download page at its root.
  if (pathname === "/" && host.startsWith("app.")) return "/download";
  const path = pathname.replace(/(.)\/+$/, "$1");
  if (path.startsWith("/docs/")) return "/docs";
  return PAGES.includes(path) ? path : null;
}

export const isCounted = (name: string) =>
  Object.hasOwn(ACTIONS, name) || PAGES.includes(name);
