const pdfAssetPath = /^\/api\/course-document-pdfs\/assets\/([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})\/(p\d+-\d+\.png)$/u;

export function publicArticleImageSrc(src: string, slug: string) {
  try {
    const url = new URL(src);
    if (url.protocol === "https:" || url.protocol === "http:") {
      const match = pdfAssetPath.exec(url.pathname);
      if (match) return `/article/${encodeURIComponent(slug)}/pdf-assets/${match[1]}/${match[2]}`;
    }
  } catch { /* Leave other image sources as provided by the document. */ }
  return src;
}
