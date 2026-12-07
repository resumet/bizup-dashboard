export function previewUrl(value: unknown) {
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (!/^https?:\/\//iu.test(text) || /[\s\\\u0000-\u001f]/u.test(text) || text.length > 2048) return null;
  try {
    const url = new URL(text);
    return url.username || url.password || url.href.length > 2048 ? null : url;
  } catch {
    return null;
  }
}

export function previewDetails(attrs: Record<string, unknown> | undefined) {
  const url = previewUrl(attrs?.url);
  if (!url) return null;
  return {
    url: url.href,
    host: url.host,
    title: typeof attrs?.title === "string" && attrs.title.trim() ? attrs.title.trim() : url.host,
    description: typeof attrs?.description === "string" && attrs.description.trim() ? attrs.description.trim() : attrs?.title ? "" : url.href,
    imageUrl: previewUrl(attrs?.imageUrl)?.href ?? "",
  };
}
