/** Builds a URL with one search param changed (filters in SegmentedLinks). Drops paging. */
export function withParam(base: string, params: Record<string, string | string[] | undefined>, key: string, value: string | undefined) {
  const next = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (typeof v === "string" && v && k !== key && k !== "page") next.set(k, v);
  if (value) next.set(key, value);
  return `${base}${next.size ? `?${next}` : ""}`;
}
