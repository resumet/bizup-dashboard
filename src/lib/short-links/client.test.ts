import assert from "node:assert/strict";
import test from "node:test";
import { createShortLink } from "./client";
import { shortLinkInputSchema } from "./model";
import { CHAT_SHORT_LINKS, FIELD_SHORT_LINKS } from "./types";

const input = { course_id: "e226ccce-8d6c-47bf-92b8-0a8fe9c40cf3", type_key: "landing", destination_url: "https://example.com/landing", name: "Landing" };
const loadKey = async () => "test-private-key";
const types = [{ key: "landing", label: "Landing", active: true }, { key: "payment", label: "Payment", active: true }];
function withTypes(request: typeof fetch, list = types): typeof fetch {
  return async (url, options) => String(url).endsWith("/short-link-types") ? Response.json({ types: list }) : request(url, options);
}
test("201 looks up server types and sends type_key with server bearer key", async () => {
  let lookedUp = false;
  const request: typeof fetch = async (url, options) => {
    assert.equal(new Headers(options?.headers).get("Authorization"), "Bearer test-private-key");
    if (String(url).endsWith("/short-link-types")) { lookedUp = true; assert.equal(options?.method, "GET"); return Response.json({ types }); }
    assert.ok(lookedUp);
    assert.equal(url, "https://bizup.im/api/v1/short-links");
    assert.deepEqual(JSON.parse(String(options?.body)), input);
    assert.equal(options?.redirect, "error");
    return Response.json({ short_url: "https://bizup.im/Ab3dE7x" }, { status: 201 });
  };
  assert.deepEqual(await createShortLink(input, { request, loadKey }), { short_url: "https://bizup.im/Ab3dE7x", existing: false });
});
test("409 LINK_TYPE_EXISTS reuses the existing short URL", async () => {
  const request: typeof fetch = async () => Response.json({ error: { code: "LINK_TYPE_EXISTS", details: { short_url: "https://bizup.im/existing" } } }, { status: 409 });
  assert.deepEqual(await createShortLink(input, { request: withTypes(request), loadKey }), { short_url: "https://bizup.im/existing", existing: true });
});
test("invalid input and missing keys never call the provider", async () => {
  const request: typeof fetch = async () => { assert.fail("unexpected request"); };
  for (const invalid of [{ ...input, type: "0001" }, { ...input, type_key: "0001" }, { ...input, type_key: "Payment" }, { ...input, destination_url: "javascript:alert(1)" }, { ...input, course_id: "bad" }]) {
    await assert.rejects(createShortLink(invalid, { request, loadKey }));
  }
  await assert.rejects(createShortLink(input, { request, loadKey: async () => null }));
});
test("errors, malformed responses and timeouts never expose provider secrets", async () => {
  for (const response of [Response.json({ error: { code: "INVALID_API_KEY", message: "test-private-key" } }, { status: 401 }), new Response("not json", { status: 502 }), Response.json({ short_url: "https://evil.test/path" }, { status: 201 }), Response.json({ error: { code: "LINK_TYPE_EXISTS", details: {} } }, { status: 409 })]) {
    await assert.rejects(createShortLink(input, { request: withTypes(async () => response), loadKey }), error => error instanceof Error && !error.message.includes("test-private-key"));
  }
  await assert.rejects(createShortLink(input, { request: async () => { throw new Error("test-private-key"); }, loadKey }), error => error instanceof Error && !error.message.includes("test-private-key"));
});

test("failed, malformed or missing type lists prevent issuance", async () => {
  for (const response of [new Response("down", { status: 503 }), Response.json({ types: [] }), Response.json({ types: [{ key: "landing" }] })]) {
    const request: typeof fetch = async (url) => {
      assert.ok(String(url).endsWith("/short-link-types"));
      return response;
    };
    await assert.rejects(createShortLink(input, { request, loadKey }));
  }
});

test("inactive type may reuse existing link; otherwise surfaces provider inactive error", async () => {
  const inactive = types.map(item => ({ ...item, active: false }));
  const request: typeof fetch = async () => Response.json({ error: { code: "LINK_TYPE_EXISTS", details: { short_url: "https://bizup.im/old" } } }, { status: 409 });
  assert.equal((await createShortLink(input, { request: withTypes(request, inactive), loadKey })).existing, true);
  await assert.rejects(createShortLink(input, { request: withTypes(async () => Response.json({ error: { code: "LINK_TYPE_INACTIVE" } }, { status: 422 }), inactive), loadKey }), /비활성화/);
});

test("new server types need no local enum and old type-only bodies are rejected", async () => {
  const custom = { key: "inquiry", label: "Inquiry", active: true };
  const request: typeof fetch = async (_url, options) => {
    assert.equal(JSON.parse(String(options?.body)).type_key, "inquiry");
    return Response.json({ short_url: "https://bizup.im/new" }, { status: 201 });
  };
  await createShortLink({ ...input, type_key: "inquiry" }, { request: withTypes(request, [custom]), loadKey });
  const { type_key: _key, ...old } = input;
  void _key;
  assert.equal(shortLinkInputSchema.safeParse({ ...old, type: "0000" }).success, false);
});

test("each label-backed row uses only its own uniquely registered single-URL type", async () => {
  const fields = ["freeKakaoRoom2ShortLink", "googleLandingPageQrLink", "paymentGuideShortLink", "communicationRoomShortLink"] as const;
  const registry = fields.map((field, i) => ({ label: FIELD_SHORT_LINKS[field].label, key: `operator_assigned_${i}`, active: true }));
  for (const [i, field] of fields.entries()) {
    const registered = registry[i];
    const payload = { field, course_id: input.course_id, destination_url: input.destination_url, name: registered.label };
    const issue: typeof fetch = async (_url, options) => {
      const body = JSON.parse(String(options?.body));
      assert.equal(body.type_key, registered.key);
      assert.equal(body.destination_url, payload.destination_url);
      assert.equal(body.field, undefined);
      return Response.json({ short_url: "https://bizup.im/room" }, { status: 201 });
    };
    assert.equal((await createShortLink(payload, { request: withTypes(issue, registry), loadKey })).short_url, "https://bizup.im/room");
    const unsafeRegistries = [
      types, [{ ...registered, active: false }], [{ ...registered, key: "landing" }], [{ ...registered, key: "aftersales" }],
      [{ ...registered, key: "free_chat" }], [{ ...registered, slots: [{ key: "chat", label: "채팅" }] }],
      [registered, { ...registered, key: "duplicate" }], [registered, { ...registered, key: "former", active: false }],
    ];
    for (const unsafe of unsafeRegistries) {
      const neverIssue = withTypes(async () => { assert.fail("unexpected issue request"); }, unsafe);
      await assert.rejects(createShortLink(payload, { request: neverIssue, loadKey }), /전용 유형/);
    }
    await assert.rejects(createShortLink({ ...input, type_key: registered.key }, { request: withTypes(issue, [registered]), loadKey }), /단축주소 발급 버튼/);
  }
});

const freeChat = { field: "freeKakaoRoom1ShortLink" as const, course_id: input.course_id, destination_url: "https://open.kakao.com/o/chat", name: "강의 무료단톡방1", idempotencyKey: "106805b1-bef2-47b8-8141-c4209eec0361" };
const freeChatType = { key: "free_chat", label: "무료단톡방", active: true, slots: [{ key: "chat", label: "단톡방" }, { key: "youtube", label: "유튜브" }, { key: "zoom", label: "줌" }] };
test("room 1 issues free_chat with slots and an idempotency header regardless of display label", async () => {
  const request: typeof fetch = async (_url, options) => {
    assert.deepEqual(JSON.parse(String(options?.body)), {
      course_id: input.course_id, type_key: "free_chat", name: freeChat.name,
      slot_urls: { chat: freeChat.destination_url, youtube: null, zoom: null },
    });
    assert.equal(new Headers(options?.headers).get("Idempotency-Key"), freeChat.idempotencyKey);
    return Response.json({ short_url: "https://bizup.im/chat" }, { status: 201 });
  };
  assert.equal((await createShortLink(freeChat, { request: withTypes(request, [freeChatType]), loadKey })).existing, false);
});
test("room 1 reuses inactive existing free_chat without updating its destination", async () => {
  let calls = 0;
  const request: typeof fetch = async (url, options) => {
    calls++;
    assert.equal(url, "https://bizup.im/api/v1/short-links");
    assert.equal(options?.method, "POST");
    return Response.json({ error: { code: "LINK_TYPE_EXISTS", details: { short_url: "https://bizup.im/original" } } }, { status: 409 });
  };
  assert.deepEqual(await createShortLink(freeChat, { request: withTypes(request, [{ ...freeChatType, active: false }]), loadKey }), { short_url: "https://bizup.im/original", existing: true });
  assert.equal(calls, 1);
});
test("room 1 never substitutes freekakaotalk1st or a type without chat slots", async () => {
  for (const registry of [[{ key: "freekakaotalk1st", label: CHAT_SHORT_LINKS.freeKakaoRoom1ShortLink.label, active: true }], [{ key: "free_chat", label: "무료단톡방", active: true }]]) {
    await assert.rejects(createShortLink(freeChat, { request: withTypes(async () => { assert.fail("must not issue"); }, registry), loadKey }));
  }
  await assert.rejects(createShortLink({ ...input, type_key: "free_chat" }, { request: withTypes(async () => { assert.fail("must not issue"); }, [freeChatType]), loadKey }), /단축주소 발급 버튼/);
});
