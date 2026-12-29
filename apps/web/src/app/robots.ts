import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const base =
    process.env.NEXT_PUBLIC_APP_URL?.replace(/\/+$/, "") ||
    "https://vexline-production.up.railway.app";

  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/benchmark", "/scope", "/cli", "/pricing", "/report/", "/trust/", "/privacy", "/terms"],
        disallow: ["/api/", "/cloud"],
      },
    ],
    sitemap: `${base}/sitemap.xml`,
  };
}
