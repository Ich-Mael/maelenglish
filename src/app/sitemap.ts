import type { MetadataRoute } from "next";
import { PROGRAMS } from "@/lib/catalog";
import { SITE_URL } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${SITE_URL}/`, changeFrequency: "weekly", priority: 1 },
    ...PROGRAMS.map((p) => ({
      url: `${SITE_URL}/programmes/${p.slug}`,
      changeFrequency: "monthly" as const,
      priority: p.featured ? 0.9 : 0.8,
    })),
    { url: `${SITE_URL}/test-de-niveau`, changeFrequency: "monthly", priority: 0.8 },
    { url: `${SITE_URL}/diagnostic`, changeFrequency: "monthly", priority: 0.7 },
    { url: `${SITE_URL}/coaching`, changeFrequency: "monthly", priority: 0.7 },
    { url: `${SITE_URL}/organisations`, changeFrequency: "monthly", priority: 0.7 },
    { url: `${SITE_URL}/inscription`, changeFrequency: "yearly", priority: 0.6 },
    { url: `${SITE_URL}/confidentialite`, changeFrequency: "yearly", priority: 0.2 },
  ];
}
