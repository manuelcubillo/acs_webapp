import type { MetadataRoute } from "next";
import { ROUTES, SITE_URL } from "@/config/site";

/** Empty until there is a domain: a sitemap needs absolute addresses. */
export default function sitemap(): MetadataRoute.Sitemap {
  const base = SITE_URL;
  if (!base) return [];
  return Object.values(ROUTES).map((path) => ({ url: new URL(path, base).href }));
}
