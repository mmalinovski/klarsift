import type { MetadataRoute } from "next";
import { BENCHMARK_REPOS } from "@/lib/benchmark-catalog";

export default function sitemap(): MetadataRoute.Sitemap {
  const base =
    process.env.NEXT_PUBLIC_APP_URL?.replace(/\/+$/, "") ||
    "https://vexline-production.up.railway.app";
  const now = new Date();

  const staticPages: MetadataRoute.Sitemap = [
    { url: `${base}/`, lastModified: now, changeFrequency: "daily", priority: 1.0 },
    { url: `${base}/benchmark`, lastModified: now, changeFrequency: "daily", priority: 0.9 },
    { url: `${base}/scope`, lastModified: now, changeFrequency: "monthly", priority: 0.8 },
    { url: `${base}/cli`, lastModified: now, changeFrequency: "weekly", priority: 0.8 },
    { url: `${base}/pricing`, lastModified: now, changeFrequency: "weekly", priority: 0.8 },
    { url: `${base}/privacy`, lastModified: now, changeFrequency: "monthly", priority: 0.3 },
    { url: `${base}/terms`, lastModified: now, changeFrequency: "monthly", priority: 0.3 },
  ];

  const reportPages: MetadataRoute.Sitemap = BENCHMARK_REPOS.map((r) => ({
    url: `${base}/report/${encodeURIComponent(r.owner)}/${encodeURIComponent(r.repo)}`,
    lastModified: now,
    changeFrequency: "weekly",
    priority: 0.65,
  }));

  return [...staticPages, ...reportPages];
}
