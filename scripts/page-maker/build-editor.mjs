import { build } from "esbuild";
import { readFile, writeFile, unlink } from "node:fs/promises";
import { basename } from "node:path";

const assets = "public/editor/assets";
const htmlPath = "public/editor/index.html";
const html = await readFile(htmlPath, "utf8");
const result = await build({
  entryPoints: ["page-maker/editor.css", "page-maker/main.jsx"],
  bundle: true,
  format: "esm",
  target: "es2022",
  jsx: "automatic",
  minify: true,
  define: { "process.env.NODE_ENV": '"production"' },
  external: [
    "./ribbon-*",
    "./RoomEnvironment-*",
    "./preload-helper-*",
    "./props3d-*",
    "./cutout-*",
    "./src-*",
    "./gifenc-*",
    "./jszip.min-*",
  ],
  outdir: assets,
  entryNames: "index-[hash]",
  metafile: true,
});
let updated = html;
const obsolete = [];
for (const output of Object.keys(result.metafile.outputs)) {
  const entry = basename(output);
  const extension = entry.split(".").pop();
  const previous = html.match(
    new RegExp("assets/(index-[\\w-]+\\." + extension + ")"),
  )?.[1];
  if (!previous) throw new Error("Missing editor entry for " + extension);
  if (entry === previous) continue;
  updated = updated.replace(previous, entry);
  if (/^index-[A-Z0-9]{8}\.(js|css)$/.test(previous)) obsolete.push(previous);
}
if (updated !== html) await writeFile(htmlPath, updated);
for (const name of obsolete) {
  await unlink(assets + "/" + name).catch((error) => {
    if (error.code !== "ENOENT") throw error;
  });
}
