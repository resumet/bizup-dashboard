import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

// The handoff contains only built modules. Keep the vendor entry intact and
// fail before installing a new release if its renderer contract changes.
export async function withPriceLayout(root, html) {
  const source = html.match(/src="\.\/(assets\/index-[\w-]+\.js)"/)?.[1];
  if (!source) throw new Error("Missing editor entry module");
  const original = (await readFile(join(root, source), "utf8")).replaceAll("\r\n", "\n");
  const row = 'className:`p-row`,children:[e.before&&';
  if (original.split(row).length !== 2 || !original.includes("n as le,") || !original.includes("case`price`:")) {
    throw new Error("Check the updated editor price renderer before syncing");
  }
  const entry = `
le.price.fields.unshift({
  key: "pricePosition", label: "정가 위치", kind: "select",
  options: [["", "할인가 왼쪽"], ["above", "할인가 위"]]
});
function stackedPrice(before, unit, size) {
  return (0,I.jsx)("s", {
    style: {gridColumn: "1 / -1", fontSize: size * .43, lineHeight: 1.15},
    children: (0,I.jsx)(z, {plain: true, text: before + (unit || "")})
  });
}
` + original.replace(row, `
  className:"p-row",
  style:e.before && i("pricePosition")==="above" ? {
    display:"grid", gridTemplateColumns:"auto auto", rowGap:0,
    marginRight:0, marginTop:12
  } : undefined,
  children:[e.before && i("pricePosition")==="above" ? stackedPrice(e.before,e.unit,P) : e.before&&`);
  const hash = createHash("sha256").update(entry).digest("hex").slice(0, 12);
  const output = "assets/index-price-" + hash + ".js";
  await writeFile(join(root, output), entry);
  return html.replace(source, output);
}
