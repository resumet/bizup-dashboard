import { withPriceLayout } from "./price-layout.mjs";
import { cp, mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join, resolve, sep } from "node:path";
import { randomUUID } from "node:crypto";

const [sourceArgument, targetArgument] = process.argv.slice(2);
if (!sourceArgument) throw new Error("Usage: node scripts/page-maker/sync-editor.mjs <editor-folder> [target-folder]");

const source = resolve(sourceArgument);
const target = resolve(targetArgument ?? "public/editor");
if (source === target || target.startsWith(`${source}${sep}`)) throw new Error("Source and target editor folders must be separate");
if (!(await stat(source)).isDirectory()) throw new Error(`Editor source is not a directory: ${source}`);
await stat(join(source, "index.html"));
await stat(join(source, "assets"));

const parent = dirname(target);
const stage = join(parent, `.${randomUUID()}.editor-stage`);
const backup = join(parent, `.${randomUUID()}.editor-backup`);
const preserved = [
  [join(target, "claude-shim.js"), join(stage, "claude-shim.js")],
  [join(target, "models"), join(stage, "models")],
];
let backedUp = false;
let installed = false;
try {
  await mkdir(parent, { recursive: true });
  await cp(source, stage, { recursive: true, force: false, errorOnExist: true });
  for (const [from, to] of preserved) {
    try {
      await stat(from);
      await cp(from, to, { recursive: true, force: true });
    } catch (error) {
      if (error?.code !== "ENOENT") throw error;
    }
  }

  let html = await readFile(join(stage, "index.html"), "utf8");
  html = html.replace(/\s*<script\b[^>]*\bsrc=["']\.\/claude-(?:config\.js|shim\.js)["'][^>]*><\/script>/gi, "");
  html = html.replace(/\s*<base\b[^>]*>/gi, "");
  const moduleTag = /<script\b(?=[^>]*\btype=["']module["'])[^>]*>/i;
  if (!moduleTag.test(html)) throw new Error("Editor index.html does not contain its module bundle script");
  html = html.replace(/<head\b[^>]*>/i, match => `${match}\n    <base href="/editor/" />`);
  html = html.replace(moduleTag, match => `<script src="./claude-config.js"></script>\n    <script src="./claude-shim.js"></script>\n    ${match}`);
  html = await withPriceLayout(stage, html);
  await writeFile(join(stage, "index.html"), html, "utf8");

  for (const match of html.matchAll(/(?:src|href)=["']\.\/(assets\/[^"']+)["']/g)) {
    await stat(join(stage, match[1]));
  }
  if (html.indexOf("./claude-config.js") > html.indexOf("./claude-shim.js") || html.indexOf("./claude-shim.js") > html.search(moduleTag)) {
    throw new Error("Generated editor bootstrap order is invalid");
  }

  try {
    await rename(target, backup);
    backedUp = true;
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
  }
  await rename(stage, target);
  installed = true;
  if (backedUp) await rm(backup, { recursive: true, force: true });
  console.log(`Synced editor assets from ${source} to ${target}; preserved the Supabase shim and model files.`);
} catch (error) {
  if (backedUp && !installed) await rename(backup, target);
  throw error;
} finally {
  await rm(stage, { recursive: true, force: true });
  if (installed && backedUp) await rm(backup, { recursive: true, force: true });
}
