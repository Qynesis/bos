import type { MetadataRoute } from "next";

/** BOS is internal: nothing should be crawled, public share links included. */
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", disallow: "/" } };
}
