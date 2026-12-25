// Which routes answer somebody who is not signed in. Two checks read this:
// tests/org/all-routes.test.mjs asks the source, and check-built-auth.cjs asks
// the finished build. Every other route must refuse.

export const METHODS = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"];

/** Routes outside /api: pictures and texts for browsers and search engines. */
export const OPEN_FILES = [
  "/apple-icon.png",
  "/favicon.ico",
  "/icon.png",
  "/llms.txt",
  "/robots.txt",
  "/sitemap.xml",
];

/** Answers without a sign-in, with the reason. Everything else must refuse. */
export const OPEN = {
  "POST auth/confirm": "finishes a sign-up",
  "POST auth/login": "is the sign-in",
  "POST auth/logout": "clears the cookie",
  "POST auth/signup": "makes an account",
  "POST contact": "public form",
  "POST count": "adds one to a public total",
  "POST finals/interviews/admin/login": "is the sign-in",
  "POST finals/interviews/login": "is the sign-in",
  "POST firms/auth/login": "is the sign-in",
  "GET health": "says that the site is up",
  "POST hidden-version/ascent-finals/login": "is the sign-in",
  "GET releases/download": "the app is public",
  "GET releases/latest": "the app is public",
  "POST waitlist": "public form",
};

/**
 * What to send where a route looks at the request before it looks at the
 * visitor: every action it knows, or the check for the sign-in is not reached.
 */
export const ASK = {
  "POST org/contests/[uid]/credentials": [{ query: "action=issue" }, { query: "action=send" }],
  "POST org/fleet": ["warm", "stand-down", "probe", "bench"].map((action) => ({
    query: `action=${action}`,
  })),
  "POST org/mail/batches": [{ body: '{"template_name":"welcome"}' }],
  "POST org/mail/batches/[uid]": [{ query: "action=retry-failed" }],
  "POST org/mail/messages/[uid]": [{ query: "action=retry" }],
  "POST org/mail/templates/[name]": [{ query: "action=preview" }],
};
/** The page behind a mailed link says that the link is wrong. */
export const REFUSAL = { "GET hidden-version/ascent-finals/ticket/[uid]": 403 };
