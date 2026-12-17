import type { MetadataRoute } from "next";
import { guides } from "@/app/(marketing)/docs/guides";
import { SITE_URL } from "@/lib/product-links";

// Privacy and terms are review drafts marked noindex, so they are left out.
const pages = ["", "/product", "/download", "/pricing", "/security", "/about", "/docs", "/changelog", "/contact"];

export default function sitemap(): MetadataRoute.Sitemap {
  return [...pages, ...guides.map((guide) => `/docs/${guide.slug}`)].map((path) => ({ url: `${SITE_URL}${path || "/"}` }));
}
