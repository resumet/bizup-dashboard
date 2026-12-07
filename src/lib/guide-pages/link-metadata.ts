import "server-only";
import { lookup } from "node:dns";
import { get as httpGet } from "node:http";
import { get as httpsGet } from "node:https";
import { isIP } from "node:net";
import ipaddr from "ipaddr.js";
import { Parser } from "htmlparser2";
import { previewUrl } from "./link-preview";

export function isPublicAddress(address: string) {
  if (!isIP(address)) return false;
  const ip = ipaddr.parse(address);
  return ip.range() === "unicast" && (ip.kind() === "ipv4" || ip.match(ipaddr.IPv6.parse("2000::"), 3));
}

export function parsePreviewMetadata(html: string, pageUrl: URL) {
  const meta = new Map<string, string>();
  let title = "";
  let inTitle = false;
  const parser = new Parser({
    onopentag(name, attrs) {
      if (name === "title") inTitle = true;
      if (name !== "meta" || !attrs.content) return;
      const key = (attrs.property || attrs.name || "").toLowerCase();
      if (!meta.has(key)) meta.set(key, attrs.content);
    },
    ontext(text) { if (inTitle) title += text; },
    onclosetag(name) {
      if (name === "title") inTitle = false;
    },
  });
  parser.end(html);
  const clean = (value: string, limit: number) => value.replace(/\s+/gu, " ").trim().slice(0, limit);
  let imageUrl = "";
  for (const key of ["og:image:secure_url", "og:image", "og:image:url", "twitter:image", "twitter:image:src"]) {
    const value = meta.get(key)?.trim();
    if (!value || !URL.canParse(value, pageUrl)) continue;
    const image = previewUrl(new URL(value, pageUrl).href);
    if (image) { imageUrl = image.href; break; }
  }
  return {
    title: clean(meta.get("og:title") || meta.get("twitter:title") || title, 300),
    description: clean(meta.get("og:description") || meta.get("description") || meta.get("twitter:description") || "", 500),
    imageUrl,
  };
}

export async function fetchPreviewMetadata(input: URL, signal = AbortSignal.timeout(4000)) {
  let url = input;
  for (let redirects = 0; redirects <= 3; redirects++) {
    const host = url.hostname.replace(/^\[|\]$/gu, "");
    if (url.port || (isIP(host) && !isPublicAddress(host))) return null;
    const get = url.protocol === "https:" ? httpsGet : httpGet;
    const res = await new Promise<import("node:http").IncomingMessage>((resolve, reject) => {
      get(url, {
        agent: false, signal, headers: { Accept: "text/html", "User-Agent": "BizUp-LinkPreview/1.0" },
        // Validate the address used by this socket, including on each redirect.
        lookup(hostname, options, callback) {
          lookup(hostname, { all: true, verbatim: false }, (err, addresses) => {
            const allowed = addresses?.filter(entry => isPublicAddress(entry.address));
            if (err || !allowed?.length) callback(err || new Error("No public address"), "", 0);
            else if (options.all) callback(null, allowed);
            else callback(null, allowed[0].address, allowed[0].family);
          });
        },
      }, resolve).on("error", reject);
    });
    try {
      const status = res.statusCode ?? 0;
      if (status >= 300 && status < 400 && res.headers.location) {
        const next = previewUrl(new URL(res.headers.location, url).href);
        if (!next) return null;
        url = next;
        continue;
      }
      if (status !== 200 || !/^text\/html\b/iu.test(res.headers["content-type"] ?? "")) return null;
      const chunks: Buffer[] = [];
      let length = 0;
      for await (const chunk of res) {
        const part = (chunk as Buffer).subarray(0, 131072 - length);
        chunks.push(part);
        length += part.length;
        // Streamed pages can place their Open Graph tags after the document head.
        if (length >= 131072) break;
      }
      return parsePreviewMetadata(Buffer.concat(chunks).toString("utf8"), url);
    } finally {
      res.destroy();
    }
  }
  return null;
}
