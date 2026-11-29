import "server-only";
import { createHash } from "node:crypto";

export type SourceVersion = { url: string; etag: string | null; digest: string };

export function sourceRequestHeaders(url: string, previous?: SourceVersion) {
  return previous?.url === url && previous.etag ? { "If-None-Match": previous.etag } : undefined;
}

export function sourceVersion(url: string, response: Response, body: string | Buffer): SourceVersion {
  const etag = response.headers.get("etag");
  return { url, etag: etag && /^"[^"]*"$/u.test(etag) ? etag : null, digest: createHash("sha256").update(body).digest("hex") };
}
