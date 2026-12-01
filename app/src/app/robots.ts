import type { MetadataRoute } from "next";
import { siteUrl } from "@/server/seo/seo";

/** /robots.txt — boards, listings and the ledger are public; private and redirect routes are not crawled. */
export default function robots(): MetadataRoute.Robots {
  const base = siteUrl();
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/api/", "/go/", "/dashboard", "/admin", "/login", "/auth/", "/claim", "/success", "/alerts/", "/dev/"],
      },
    ],
    sitemap: `${base}/sitemap.xml`,
    host: base,
  };
}
