import { createServer } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { extname, resolve, sep } from "node:path";

const root = resolve("public/editor");
const host = "127.0.0.1";
const port = Number(process.env.PAGE_MAKER_PORT || 4173);
const mimeTypes = new Map([
  [".css", "text/css; charset=utf-8"], [".gif", "image/gif"], [".html", "text/html; charset=utf-8"],
  [".js", "application/javascript; charset=utf-8"], [".json", "application/json; charset=utf-8"],
  [".jpg", "image/jpeg"], [".jpeg", "image/jpeg"], [".mjs", "application/javascript; charset=utf-8"],
  [".png", "image/png"], [".svg", "image/svg+xml"], [".wasm", "application/wasm"],
  [".webp", "image/webp"], [".woff2", "font/woff2"],
]);

const server = createServer((request, response) => {
  const url = new URL(request.url ?? "/", `http://${host}:${port}`);
  if (url.pathname === "/" || url.pathname === "/editor") {
    response.writeHead(302, { Location: "/editor/", "Cache-Control": "no-store" }).end();
    return;
  }
  if (!url.pathname.startsWith("/editor/")) {
    response.writeHead(404, { "Cache-Control": "no-store" }).end("Not found");
    return;
  }

  let relativePath;
  try {
    relativePath = decodeURIComponent(url.pathname.slice("/editor/".length)) || "index.html";
  } catch {
    response.writeHead(400, { "Cache-Control": "no-store" }).end("Invalid path");
    return;
  }
  const file = resolve(root, relativePath);
  if (!file.startsWith(`${root}${sep}`) || !existsSync(file) || !statSync(file).isFile()) {
    response.writeHead(404, { "Cache-Control": "no-store" }).end("Not found");
    return;
  }

  const headers = {
    "Cache-Control": "no-store",
    "Content-Type": mimeTypes.get(extname(file).toLowerCase()) ?? "application/octet-stream",
    "X-Content-Type-Options": "nosniff",
  };
  if (request.method === "HEAD") {
    response.writeHead(200, headers).end();
    return;
  }
  let body = readFileSync(file);
  if (file === resolve(root, "index.html")) {
    body = Buffer.from(body.toString("utf8").replace(/\s*<script\b[^>]*\bsrc=["']\.\/claude-(?:config|shim)\.js["'][^>]*><\/script>/gi, ""));
  }
  response.writeHead(200, headers).end(body);
});

server.listen(port, host, () => console.log(`Static editor: http://${host}:${port}/editor/ (Supabase disabled)`));
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => server.close(() => process.exit(0)));
