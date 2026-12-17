import type { CommonLink } from "./common-links";

export async function withCommonLinkAnchors(links: readonly CommonLink[]) {
  const hashes = await Promise.all(links.map(async ({ label, url }) => {
    const key = new TextEncoder().encode(JSON.stringify([label, url]));
    const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", key));
    return Array.from(hash, byte => byte.toString(16).padStart(2, "0")).join("");
  }));
  const counts = new Map<string, number>();
  return links.map((link, index) => {
    const hash = hashes[index];
    const count = (counts.get(hash) ?? 0) + 1;
    counts.set(hash, count);
    return { ...link, anchor: "common-link-" + hash + (count > 1 ? "-" + count : "") };
  });
}
