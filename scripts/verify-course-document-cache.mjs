// Run after a production build using NEXT_PUBLIC_SUPABASE_URL=https://calendar-fixture.supabase.co.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { setTimeout as delay } from "node:timers/promises";

const upstream = "https://calendar-fixture.supabase.co";
const now = new Date().toISOString();
const course = { name: "Fixture course", instructor_name: "Fixture teacher", banner_image_path: "test/original.png", updated_at: now };
const paragraph = content => ({ type: "paragraph", id: randomUUID(), content });
const first = paragraph("Public introduction");
const privateText = "Private paragraph beyond the preview";
const privateImage = "https://example.invalid/private-figure.png";
const document = {
  id: randomUUID(), course_id: randomUUID(), workspace_id: randomUUID(), instructor_name: course.instructor_name,
  slug: "fixture-" + randomUUID(), title: "First article", created_at: now, published_at: now, updated_at: now,
  status: "published", deleted_at: null, lead_gate_enabled: true, lead_gate_after_block_id: first.id,
  content: [first, { id: randomUUID(), type: "image", url: privateImage, alt: "figure" },
    ...["Preview two", "Preview three", "Preview four", privateText].map(paragraph)],
};
const updateDocument = changes => {
  Object.assign(document, changes, { updated_at: new Date(Date.parse(document.updated_at) + 1000).toISOString() });
};
const reads = { metadata: 0, body: 0, storage: 0 };
let failMetadata = false;
let pendingMetadata;
let pendingBody;
let courseExists = true;
const fixture = createServer(async (request, response) => {
  const json = (status, value) => {
    response.writeHead(status, { "Content-Type": "application/json" });
    response.end(JSON.stringify(value));
  };
  const rows = values => json(200, request.headers.accept?.includes("vnd.pgrst.object") ? (values[0] ?? null) : values);
  const url = new URL(request.url, "http://localhost");
  const resource = url.pathname.split("/").at(-1);
  if (url.pathname.startsWith("/storage/v1/object/")) {
    reads.storage++;
    if (!url.pathname.endsWith("/" + course.banner_image_path)) return json(404, { message: "Missing banner" });
    response.writeHead(200, { "Content-Type": "image/png" });
    return response.end(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  }
  if (resource === "course_document_leads" && request.method === "POST") return json(201, null);
  if (resource === "course_document_blocked_phones") return rows([]);
  if (resource !== "course_documents" || request.method !== "GET") return json(400, { message: "Unexpected fixture endpoint" });
  const query = url.searchParams;
  const select = query.get("select") ?? "";
  const [columns, courseColumns] = select.split(",courses!inner(");
  const selected = columns.split(",");
  const body = selected.includes("content");
  const probe = Boolean(courseColumns) && !body;
  if (body) reads.body++;
  if (probe) reads.metadata++;
  if (probe && failMetadata) return json(400, { code: "fixture_unavailable", message: "Metadata unavailable" });
  const filtersMatch = [...query].every(([key, condition]) => {
    if (condition === "is.null") return document[key] === null;
    if (condition.startsWith("eq.")) return document[key] === condition.slice(3);
    return true;
  });
  const projected = Object.fromEntries(selected.map(name => [name, document[name]]));
  if (courseColumns) projected.courses = { ...course };
  const snapshot = courseExists && filtersMatch ? [structuredClone(projected)] : [];
  if (probe && pendingMetadata) {
    const gate = pendingMetadata;
    pendingMetadata = undefined;
    gate.started.resolve();
    await gate.finish.promise;
  }
  if (body && pendingBody) {
    const gate = pendingBody;
    pendingBody = undefined;
    gate.started.resolve();
    await gate.finish.promise;
  }
  return rows(snapshot);
});

const listen = server => new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const close = server => new Promise(resolve => server.close(resolve));
await listen(fixture);
const portProbe = createServer();
await listen(portProbe);
const port = portProbe.address().port;
await close(portProbe);
const origin = `http://127.0.0.1:${port}`;
const path = "/article/" + document.slug;
const app = spawn(process.execPath, [
  "--import", new URL("./fixtures/invite-auth-fetch.mjs", import.meta.url).href,
  "node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", String(port),
], {
  windowsHide: true, stdio: ["ignore", "pipe", "pipe"],
  env: { ...process.env, NEXT_PUBLIC_SUPABASE_URL: upstream, NEXT_PUBLIC_SUPABASE_ANON_KEY: "fixture-public-key",
    SUPABASE_SERVICE_ROLE_KEY: "fixture-service-key", INVITE_TEST_LOCAL_ONLY: "1", INVITE_TEST_SUPABASE_ORIGIN: upstream,
    INVITE_TEST_FIXTURE_ORIGIN: `http://127.0.0.1:${fixture.address().port}` },
});
let output = "";
for (const stream of [app.stdout, app.stderr]) stream.on("data", chunk => { output = (output + chunk).slice(-3000); });
async function page(status = 200, cookie = "", agent = "Googlebot") {
  // A non-streamed response allows the test to check a real 404 status.
  const response = await fetch(origin + path, { headers: { "User-Agent": agent, cookie } });
  const html = await response.text();
  assert.equal(response.status, status);
  if (status === 200) assert.match(response.headers.get("Cache-Control") ?? "", /\bno-store\b/);
  return html;
}
async function image(status) {
  const response = await fetch(origin + path + "/share-image");
  assert.equal(response.status, status);
  if (status === 200) assert.equal(response.headers.get("Content-Type"), "image/png");
  await response.arrayBuffer();
}
function assertLocked(html) {
  assert.ok(html.includes(first.content));
  assert.ok(!html.includes(privateText), "locked text beyond the allowed preview must not reach the browser");
  assert.ok(!html.includes(privateImage), "locked preview must not expose an image URL");
}

try {
  let ready = false;
  for (let attempt = 0; attempt < 100 && !ready; attempt++) {
    if (app.exitCode !== null) throw Error("Next server exited");
    try { ready = (await fetch(origin + "/login")).ok; } catch { /* Booting */ }
    if (!ready) await delay(200);
  }
  assert.ok(ready);
  const scraped = await page(200, "", "facebookexternalhit/1.1; kakaotalk-scrap/1.0");
  assert.ok(scraped.includes('property="og:image"') && scraped.includes(course.name));
  assert.ok(!scraped.includes(first.content) && !scraped.includes(privateText));
  await image(200);
  assert.deepEqual(reads, { metadata: 2, body: 0, storage: 1 }, "cold link preview and image need only metadata");
  assertLocked(await page(200, "", "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1 KAKAOTALK/26.1.0"));
  assertLocked(await page());
  assert.equal(reads.metadata, 4, "metadata and HTML share one fresh publication check per visit");
  assert.equal(reads.body, 1, "visits to the same revision must share one body read");

  const lead = await fetch(origin + "/api" + path + "/lead", { method: "POST",
    headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "Fixture reader", phone: "010-0000-0000" }) });
  assert.equal(lead.status, 200, await lead.text());
  const cookie = lead.headers.get("set-cookie").split(";")[0];
  const unlocked = await page(200, cookie);
  assert.ok(unlocked.includes(privateText) && unlocked.includes(privateImage));
  assertLocked(await page());
  assert.equal(reads.body, 1, "unlocking changes the response for only that reader");

  course.name = "Renamed course";
  course.banner_image_path = "test/replacement.png";
  course.updated_at = new Date(Date.parse(now) + 1000).toISOString();
  assert.ok((await page()).includes(course.name));
  await image(200);
  assert.equal(reads.body, 1, "updating the course banner must not reload the document body");

  updateDocument({ title: "Edited article", content: [paragraph("Updated public text")] });
  updateDocument({ lead_gate_enabled: false, lead_gate_after_block_id: null });
  const edited = await page();
  assert.ok(edited.includes(document.title) && edited.includes("Updated public text"));
  assert.equal(reads.body, 2);

  updateDocument({ status: "draft" });
  await page(404, cookie);
  await image(404);
  assert.equal(reads.body, 2);
  updateDocument({ status: "published", title: "Republished article" });
  assert.ok((await page()).includes(document.title));

  failMetadata = true;
  await image(404);
  assert.ok(!(await page(500, cookie)).includes(document.title), "a failed visibility check must not serve the cached body");
  failMetadata = false;
  assert.ok((await page()).includes(document.title));

  updateDocument({ content: [paragraph("Old read in progress")] });
  const gate = { started: Promise.withResolvers(), finish: Promise.withResolvers() };
  pendingBody = gate;
  const oldRead = page();
  const timeout = setTimeout(() => gate.started.reject(Error("Expected a cold body read")), 10_000);
  try {
    await gate.started.promise;
    updateDocument({ content: [paragraph("New revision after race")] });
    assert.ok((await page()).includes("New revision after race"));
  } finally {
    clearTimeout(timeout);
    gate.finish.resolve();
    await oldRead;
  }
  const latest = await page();
  assert.ok(latest.includes("New revision after race") && !latest.includes("Old read in progress"));
  for (const hide of [false, true]) {
    updateDocument({ content: [paragraph("Superseded before body fetch")] });
    const metadataGate = { started: Promise.withResolvers(), finish: Promise.withResolvers() };
    pendingMetadata = metadataGate;
    const reader = page(hide ? 404 : 200);
    const timeout = setTimeout(() => metadataGate.started.reject(Error("Expected a live metadata probe")), 10_000);
    try {
      await metadataGate.started.promise;
      updateDocument({ status: hide ? "draft" : "published", content: [paragraph("Replacement between the two queries")] });
    } finally {
      clearTimeout(timeout);
      metadataGate.finish.resolve();
    }
    const html = await reader;
    assert.ok(!html.includes("Superseded before body fetch"));
    assert.equal(html.includes("Replacement between the two queries"), !hide);
  }
  updateDocument({ status: "published" });
  updateDocument({ deleted_at: new Date().toISOString() });
  await page(404);
  await image(404);
  updateDocument({ deleted_at: null });
  courseExists = false;
  await page(404);
  await image(404);
  console.log("PASS Image-only preview fetched zero bodies. Four gated visits shared one body and preserved separate reader access. Edits, visibility, metadata errors and concurrent reads verified.");
} catch (error) {
  console.error(output);
  throw error;
} finally {
  app.kill();
  fixture.closeAllConnections();
  await close(fixture);
}
