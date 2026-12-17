import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/product-links";

// Staff tools and API routes have nothing for a search engine.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/org/", "/admin/", "/amsadmin/", "/firms/", "/finals/"] },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
