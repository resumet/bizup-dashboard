import "server-only";
import { lookup } from "node:dns";
import { get as httpGet } from "node:http";
import { get as httpsGet } from "node:https";
import { isIP } from "node:net";
import ipaddr from "ipaddr.js";
import { previewUrl } from "./link-preview";

export function isPublicAddress(address: string) {
  if (!isIP(address)) return false;
  const ip = ipaddr.parse(address);
  return ip.range() === "unicast" && (ip.kind() === "ipv4" || ip.match(ipaddr.IPv6.parse("2000::"), 3));
}

export async function getPublicResponse(input: URL, accept: string, signal: AbortSignal) {
  let url = input;
  for (let redirects = 0; redirects <= 3; redirects++) {
    const host = url.hostname.replace(/^\[|\]$/gu, "");
    if (url.port || (isIP(host) && !isPublicAddress(host))) return null;
    const get = url.protocol === "https:" ? httpsGet : httpGet;
    const res = await new Promise<import("node:http").IncomingMessage>((resolve, reject) => {
      get(url, {
        agent: false, signal, headers: { Accept: accept, "User-Agent": "BizUp-LinkPreview/1.0" },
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
    const status = res.statusCode ?? 0;
    if (status >= 300 && status < 400 && res.headers.location) {
      res.destroy();
      const next = previewUrl(new URL(res.headers.location, url).href);
      if (!next) return null;
      url = next;
      continue;
    }
    return { res, url };
  }
  return null;
}
