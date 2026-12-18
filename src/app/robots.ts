import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/product-links";

// Staff and contest screens carry a noindex header (next.config.mjs). They are not
// blocked here: a crawler has to open a page to learn that it is not for search.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/api/"] },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
