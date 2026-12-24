import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { createHash, randomBytes, randomUUID } from "node:crypto";

const require = createRequire(import.meta.url);
require("tsx/cjs");
require.cache[require.resolve("server-only")] = { loaded: true, exports: {} };
Object.assign(process.env, {
  NEXT_PUBLIC_SUPABASE_URL: "https://local.invalid",
  SUPABASE_SERVICE_ROLE_KEY: "fixture",
  EMAIL_PUBLIC_ORIGIN: "https://example.org",
});
const { GET, PATCH } = require("../src/app/api/v1/email-nurturing/route.ts");
const docs = require("../src/app/api/v1/email-nurturing/docs/route.ts");
const base = "https://example.org/api/v1/email-nurturing";
const key = "bzemail_" + randomBytes(32).toString("hex");
const hash = createHash("sha256").update(key).digest("hex");
const id = randomUUID(),
  issuer = randomUUID();
let role = "admin",
  saved;
globalThis.fetch = async (url, init) => {
  const u = new URL(url);
  assert.equal(u.host, "local.invalid");
  const path = u.pathname.split("/").at(-1);
  if (path === issuer)
    return Response.json({ id: issuer, email: "test@example.org" });
  if (path === "email_setup_keys") {
    assert.equal(u.searchParams.get("key_hash"), "eq." + hash);
    assert.ok(u.searchParams.get("expires_at").startsWith("gt."));
    return Response.json([{ issued_by: issuer, course_id: id }]);
  }
  if (path === "courses")
    return Response.json({
      id,
      name: "Test",
      workspace_id: randomUUID(),
      free_webinar_at: "2027-01-07T10:30:00Z",
      free_kakao_room_1_link: "https://example.org/chat",
    });
  if (path === "workspace_members") return Response.json([{ role }]);
  if (["email_campaigns", "email_settings", "email_templates"].includes(path))
    return Response.json([]);
  if (path === "save_email_setup") {
    saved = JSON.parse(init.body);
    return new Response(null, { status: 204 });
  }
  throw Error("Unexpected request");
};
const headers = {
  Authorization: "Bearer " + key,
  "Content-Type": "application/json",
};
const write = (body) =>
  PATCH(
    new Request(base, { method: "PATCH", headers, body: JSON.stringify(body) }),
  );
assert.equal((await GET(new Request(base))).status, 401);
const view = await GET(new Request(base, { headers }));
assert.equal(view.status, 200);
assert.equal((await view.json()).stages.length, 8);
const text = await docs.GET(new Request(base + "/docs")).text();
const sample = JSON.parse(
  text.slice(text.indexOf("{\n"), text.indexOf("## 단계")),
);
assert.equal((await write(sample)).status, 200);
assert.equal(saved.p_course, id);
assert.equal(saved.p_hash, hash);
assert.deepEqual(
  saved.p_drafts.map((d) => d.schedule.time),
  ["10:00:00", "19:00:00"],
);
assert.equal((await write({ ...sample, activate: true })).status, 400);
role = "user";
assert.equal((await write(sample)).status, 401);
console.log(
  "PASS API docs example, auth, course scope, drafts and permission changes",
);
