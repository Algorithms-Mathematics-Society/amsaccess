import { objectStoreOrigins } from "./scripts/object-store-origins.mjs";

// Exact origins of the bucket a large Polygon package is uploaded to. Read at
// build time; see scripts/object-store-origins.mjs for the default and for
// what to set when the deployment's bucket differs.
const objectStore = objectStoreOrigins(
  process.env.AMS_OBJECT_STORE_ORIGINS,
).join(" ");

// Every page gets an empty camera allowlist. An empty list is not "ask the
// user": it disables the camera for the document outright, so getUserMedia
// rejects without ever prompting. That is the right default for a site that
// nowhere needs a lens -- and it is why the finals desk, which is nothing but
// a lens, needs its own line below.
const LOCKED_DOWN_PERMISSIONS = "camera=(), microphone=(), geolocation=(), payment=()";
const DESK_PERMISSIONS = "camera=(self), microphone=(), geolocation=(), payment=()";

/** The one path allowed a camera. Mirrored in src/middleware.ts. */
const DESK_PATH = "/hidden-version/ascent-finals";

// `next dev` reloads changed files with `eval`. Nothing that is built uses it.
const forReloading = process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : "";

/** @type {import('next').NextConfig} */
const securityHeaders = [
  { key: "X-DNS-Prefetch-Control", value: "on" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: LOCKED_DOWN_PERMISSIONS },
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      `script-src 'self' 'unsafe-inline'${forReloading}`,
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https:",
      "font-src 'self' data:",
      // The last entries are the package bucket's two exact origins (global
      // endpoint, and the regional host S3 may redirect to). Never a wildcard
      // over amazonaws.com: that is every bucket and endpoint anyone runs there.
      `connect-src 'self' https://*.supabase.co wss://*.supabase.co https://storage.googleapis.com https://*.googleapis.com https://*.amsaccess.com wss://*.amsaccess.com ${objectStore}`,
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'"
    ].join("; ")
  }
];

const publicCacheHeaders = [
  {
    key: "Cache-Control",
    value: "public, max-age=300, s-maxage=86400, stale-while-revalidate=604800"
  }
];

const immutableAssetHeaders = [
  {
    key: "Cache-Control",
    value: "public, max-age=31536000, immutable"
  }
];

// Staff, contest and sign-in screens: never in search results.
const noIndex = [{ key: "X-Robots-Tag", value: "noindex" }];
const privateRoutes = ["org", "admin", "amsadmin", "access-admin-only", "firms", "finals", "contest"];

// Every API path but the public ones (contact, count, health, releases, waitlist).
const privateAnswers = [
  ...["auth", "contest", "finals", "firms", "hidden-version"].map((area) => `/api/${area}/:path*`),
  "/api/org/((?!problems/[^/]+/versions/[^/]+/assets/).*)"
];

const publicRoutes = [
  "/",
  "/pricing",
  "/docs",
  "/changelog",
  "/contact"
];

const nextConfig = {
  // Written into the page and into its script by the same build. A year read
  // from the clock differs between the two after New Year, and React then
  // throws the finished page away and draws it again.
  env: { SITE_BUILD_YEAR: String(new Date().getFullYear()) },
  // Send titles and descriptions in the head to every visitor. By default Next
  // streams them later on dynamic pages, where simple crawlers do not look.
  htmlLimitedBots: /.*/,
  // Inline above-the-fold CSS into the HTML document, eliminating the
  // round-trip that Lighthouse flagged as the 313 ms critical CSS chain.
  experimental: {
    optimizeCss: true
  },
  webpack: (config, { isServer }) => {
    // Isolate KaTeX into its own immutable, long-cached chunk so it isn't
    // re-bundled into every route that previews a statement. Synchronous import
    // and render path are untouched.
    if (!isServer && config.optimization?.splitChunks) {
      config.optimization.splitChunks.cacheGroups = {
        ...config.optimization.splitChunks.cacheGroups,
        katex: {
          test: /[\\/]node_modules[\\/]katex[\\/]/,
          name: "katex",
          priority: 40,
          chunks: "all",
          reuseExistingChunk: true
        }
      };
    }
    return config;
  },
  async redirects() {
    return [{ source: "/controlled-round", destination: "/product#organize", permanent: true }];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders
      },
      // A statement asset is bytes out of an uploaded package, served from
      // this origin. Later rules replace earlier ones for the same header, so
      // this swaps the page policy (which allows inline script) for one under
      // which an SVG opened as a document can run nothing. A CSP set by the
      // route handler would be replaced by the rule above; it has to be here.
      {
        source: "/api/org/problems/:uid/versions/:versionUid/assets/:sha256",
        headers: [
          {
            key: "Content-Security-Policy",
            value: "default-src 'none'; style-src 'unsafe-inline'; sandbox"
          }
        ]
      },
      // Answers about people, contests and accounts are for one signed-in
      // person and are never kept: laptops in an exam room are shared. The one
      // exception is a statement image, which is named by its content.
      ...privateAnswers.map((source) => ({
        source,
        headers: [{ key: "Cache-Control", value: "private, no-store" }]
      })),
      // The finals desk scans tickets, so it is the one page that may open a
      // camera. After the catch-all on purpose: later rules replace earlier
      // ones for the same header. Both sources are listed because the desk is
      // reached at the bare path as well as below it.
      ...[DESK_PATH, `${DESK_PATH}/:path*`].map((source) => ({
        source,
        headers: [{ key: "Permissions-Policy", value: DESK_PERMISSIONS }]
      })),
      ...privateRoutes.map((route) => ({ source: `/${route}/:path*`, headers: noIndex })),
      { source: "/:path*", has: [{ type: "host", value: "org.amsaccess.com" }], headers: noIndex },
      ...publicRoutes.map((source) => ({
        source,
        headers: publicCacheHeaders
      })),
      {
        source: "/:path*\\.(svg|png|jpg|jpeg|gif|webp|ico|avif|woff|woff2|mp4)",
        headers: immutableAssetHeaders
      },
      // The icon keeps its address when it changes, so it cannot be cached for a year.
      { source: "/favicon.ico", headers: [{ key: "Cache-Control", value: "public, max-age=86400" }] }
    ];
  }
};

export default nextConfig;
