import type { MetadataRoute } from "next";
import { SITE_URL } from "@/config/site";

/**
 * Crawling is always allowed: an unfinished site is kept out of results by the
 * `noindex` in the layout, which a crawler can only see if it may enter.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/" },
    sitemap: SITE_URL ? `${SITE_URL}/sitemap.xml` : undefined,
  };
}
