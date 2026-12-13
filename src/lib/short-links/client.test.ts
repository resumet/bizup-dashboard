import assert from "node:assert/strict";
import test from "node:test";
import { TEMPORARY_FREE_CHAT_URL } from "@/lib/course-operations/course-page-links";
import { createShortLink, DuplicateDestinationError, getFreeChatState, isActiveBizupCourse, listShortLinkTypes, setFreeChatSlot, setFreeChatYoutubeSlot, ShortLinkError, switchFreeChatSlot } from "./client";
import { ISSUABLE_COURSE_LINKS, type IssuableCourseLinkField } from "./types";

const input = {
  field: "landingPageQrLink" as const,
  course_id: "e226ccce-8d6c-47bf-92b8-0a8fe9c40cf3",
  destination_url: "https://example.com/landing",
  name: "강의 기본 랜딩",
  idempotencyKey: "106805b1-bef2-47b8-8141-c4209eec0361",
};
const chat = { ...input, field: "freeKakaoRoom1ShortLink" as const, destination_url: "https://open.kakao.com/o/chat", name: "강의 무료단톡방1" };
const chatType = { key: "free_chat", label: "무료단톡방", active: true, slots: [
  { key: "chat", label: "단톡방" }, { key: "youtube", label: "유튜브" }, { key: "zoom", label: "줌" },
] };
const shortUrl = "https://bizup.im/Ab3dE7x";
const liveUrl = "https://www.youtube.com/live/abc";
const zoomUrl = "https://zoom.us/j/1234567890?pwd=sample";
const slots = { chat: chat.destination_url, youtube: liveUrl, zoom: zoomUrl };
const providerState = {
  course_id: chat.course_id, type_key: "free_chat", short_url: shortUrl, switchable: true,
  active_slot: "chat", slots: Object.entries(slots).map(([key, destination_url]) => ({ key, destination_url })),
};
const loadKey = async () => "fixture-private-key";

test("all ordinary course links use the course UUID and the untyped links endpoint", async () => {
  const fields = (Object.keys(ISSUABLE_COURSE_LINKS) as IssuableCourseLinkField[]).filter(field => field !== chat.field);
  for (const field of fields) {
    const request: typeof fetch = async (url, options) => {
      if (field === "replayGuideShortLink" && options?.method === "GET") {
        assert.equal(url, "https://bizup.im/api/v1/courses?status=active");
        return Response.json({ data: [{ id: input.course_id, status: "active" }] });
      }
      assert.equal(url, "https://bizup.im/api/v1/links");
      assert.equal(options?.method, "POST");
      assert.equal(options?.cache, "no-store");
      assert.equal(options?.redirect, "error");
      const headers = new Headers(options?.headers);
      assert.equal(headers.get("Authorization"), "Bearer fixture-private-key");
      assert.equal(headers.get("Idempotency-Key"), input.idempotencyKey);
      assert.deepEqual(JSON.parse(String(options?.body)), {
        course_id: input.course_id, name: input.name, destination_url: input.destination_url,
        external_ref: `bizup-dashboard:${input.course_id}:${field}`,
      });
      return Response.json({ data: { course_id: input.course_id, short_url: shortUrl } }, { status: 201 });
    };
    assert.deepEqual(await createShortLink({ ...input, field }, { request, loadKey }), { short_url: shortUrl, existing: false });
  }
});

test("다시보기 안내문은 활성 강의 UUID로 연결 여부를 확인하며 미연결·종료 시 중복 확인 후에도 발급하지 않는다", async () => {
  for (const data of [[], [{ id: input.idempotencyKey, status: "active" }], [{ id: input.course_id, status: "closed" }]]) {
    const request: typeof fetch = async (url, options) => {
      assert.equal(url, "https://bizup.im/api/v1/courses?status=active");
      assert.equal(options?.method, "GET");
      assert.equal(new Headers(options?.headers).get("Authorization"), "Bearer fixture-private-key");
      return Response.json({ data });
    };
    assert.equal(await isActiveBizupCourse(input.course_id, { request, loadKey }), false);
    for (const reviewToken of [undefined, "confirmation"]) {
      await assert.rejects(createShortLink({ ...input, field: "replayGuideShortLink", reviewToken }, { request, loadKey }),
        error => error instanceof ShortLinkError && error.status === 409 && error.message.includes("연결"));
    }
  }
  const request: typeof fetch = async () => Response.json({ data: [{ id: input.course_id.toUpperCase(), status: "active" }] });
  assert.equal(await isActiveBizupCourse(input.course_id, { request, loadKey }), true);
});

test("BIZUP.im 강의 조회가 실패하면 발급을 차단하고 미연결과 구분한다", async () => {
  for (const response of [Response.json({ error: { code: "INSUFFICIENT_SCOPE" } }, { status: 403 }), Response.json({ courses: [] })]) {
    const request: typeof fetch = async (_url, options) => {
      assert.equal(options?.method, "GET");
      return response;
    };
    await assert.rejects(createShortLink({ ...input, field: "replayGuideShortLink" }, { request, loadKey }),
      error => error instanceof ShortLinkError && error.status === 502);
  }
});

test("a duplicate ordinary destination requires confirmation with the provider review token", async () => {
  const token = "opaque-review.token";
  const confirmationKey = "0a0d88c2-e288-4dd0-a18d-baa72dad1ac2";
  const sent: Record<string, unknown>[] = [];
  const request: typeof fetch = async (url, options) => {
    assert.equal(url, "https://bizup.im/api/v1/links");
    sent.push(JSON.parse(String(options?.body)));
    const header = new Headers(options?.headers).get("Idempotency-Key");
    if (sent.length === 1) {
      assert.equal(header, input.idempotencyKey);
      return Response.json({ error: { code: "DUPLICATE_DESTINATION", details: { review_token: token } } }, { status: 409 });
    }
    assert.equal(header, confirmationKey);
    return Response.json({ data: { short_url: shortUrl } }, { status: 201 });
  };
  await assert.rejects(createShortLink(input, { loadKey, request }),
    error => error instanceof DuplicateDestinationError && error.reviewToken === token && error.status === 409);
  assert.equal(sent.length, 1);
  assert.deepEqual(await createShortLink({ ...input, reviewToken: token, idempotencyKey: confirmationKey }, { loadKey, request }),
    { short_url: shortUrl, existing: false });
  assert.deepEqual(sent[1], { ...sent[0], review_token: token, duplicate_decision: "create_new" });
});

test("중복 검토는 요청한 목적지의 유효한 주소와 상태를 반환하고 갱신된 검토에도 같은 규칙을 쓴다", async () => {
  const active = { short_url: shortUrl, name: "안내", course_name: null, status: "active" };
  const inactive = { ...active, short_url: "https://bizup.im/Old1234", course_name: "이전 강의", status: "inactive" };
  const expiresAt = "2026-12-11T01:30:00.000Z";
  for (const code of ["DUPLICATE_DESTINATION", "DUPLICATE_REVIEW_CHANGED"]) {
    const details = {
      review_token: "review-token", expires_at: expiresAt, duplicate_groups: [
        { input_row_ids: ["other"], existing_links: [{ ...active, short_url: "https://bizup.im/Unrelat" }] },
        { input_row_ids: ["single"], existing_count: 8, existing_links: [
          active, inactive, active, { ...active, short_url: "https://other.example/Ab3dE7x" }, { ...active, short_url: "https://bizup.im/login" },
        ] },
      ],
    };
    const request: typeof fetch = async () => Response.json({ error: { code, details } }, { status: 409 });
    await assert.rejects(createShortLink(input, { request, loadKey }), error => {
      assert.ok(error instanceof DuplicateDestinationError);
      assert.deepEqual(error.existingLinks, [
        { shortUrl, name: "안내", courseName: null, status: "active" },
        { shortUrl: inactive.short_url, name: "안내", courseName: "이전 강의", status: "inactive" },
      ]);
      assert.equal(error.existingCount, 8);
      assert.equal(error.reviewExpiresAt, expiresAt);
      return true;
    });
  }
});

test("조회 권한이 없는 키는 중복 건수만 받고 주소 정보는 제공하지 않는다", async () => {
  const details = { review_token: "opaque", duplicate_groups: [{ input_row_ids: ["single"], existing_count: 3 }] };
  const request: typeof fetch = async () => Response.json({ error: { code: "DUPLICATE_DESTINATION", details } }, { status: 409 });
  await assert.rejects(createShortLink(input, { request, loadKey }), error => {
    assert.ok(error instanceof DuplicateDestinationError);
    assert.deepEqual(error.existingLinks, []);
    assert.equal(error.existingCount, 3);
    return true;
  });
});

test("임시 무료단톡방 주소는 외부 API 호출 전에 발급을 차단한다", async () => {
  const dependencies = {
    loadKey: async () => assert.fail("API 키를 조회했습니다."),
    request: async () => assert.fail("외부 API를 호출했습니다."),
  };
  for (const destination_url of [TEMPORARY_FREE_CHAT_URL, `${TEMPORARY_FREE_CHAT_URL}/?ref=copy`, TEMPORARY_FREE_CHAT_URL.replace("https://open", "http://OPEN")]) {
    await assert.rejects(createShortLink({ ...chat, destination_url }, dependencies),
      error => error instanceof ShortLinkError && error.status === 409 && error.message.includes("정식 주소"));
  }
});

test("the typed room issues free_chat with a registry lookup and empty live slots", async () => {
  const paths: string[] = [];
  const request: typeof fetch = async (url, options) => {
    const path = new URL(String(url)).pathname;
    paths.push(path);
    assert.equal(new Headers(options?.headers).get("Authorization"), "Bearer fixture-private-key");
    if (options?.method === "GET") return Response.json({ types: [{ ...chatType, label: "변경된 이름" }] });
    assert.equal(new Headers(options?.headers).get("Idempotency-Key"), chat.idempotencyKey);
    assert.deepEqual(JSON.parse(String(options?.body)), {
      course_id: chat.course_id, type_key: "free_chat", name: chat.name,
      slot_urls: { chat: chat.destination_url, youtube: null, zoom: null },
    });
    return Response.json({ short_url: shortUrl }, { status: 201 });
  };
  assert.deepEqual(await createShortLink(chat, { request, loadKey }), { short_url: shortUrl, existing: false });
  assert.deepEqual(paths, ["/api/v1/short-link-types", "/api/v1/short-links"]);
});

test("inactive free_chat hands the decision to the provider and reuses its existing link", async () => {
  const withInactiveType = (issue: Response): typeof fetch => async (_url, opts) => opts?.method === "GET"
    ? Response.json({ types: [{ ...chatType, active: false }] }) : issue;
  const existing = Response.json({ error: { code: "LINK_TYPE_EXISTS", details: { short_url: shortUrl } } }, { status: 409 });
  assert.deepEqual(await createShortLink(chat, { loadKey, request: withInactiveType(existing) }), { short_url: shortUrl, existing: true });
  const inactive = Response.json({ error: { code: "LINK_TYPE_INACTIVE" } }, { status: 422 });
  await assert.rejects(createShortLink(chat, { loadKey, request: withInactiveType(inactive) }), /비활성화/);
});

test("무료단톡방 첫 발급 때 강의에 저장된 유튜브와 Zoom 주소를 넣는다", async () => {
  const request: typeof fetch = async (_url, options) => {
    if (options?.method === "GET") return Response.json({ types: [chatType] });
    assert.equal(options?.method, "POST");
    assert.deepEqual(JSON.parse(String(options.body)).slot_urls, {
      chat: chat.destination_url, youtube: liveUrl, zoom: zoomUrl,
    });
    return Response.json({ short_url: shortUrl }, { status: 201 });
  };
  assert.deepEqual(await createShortLink({ ...chat, youtubeUrl: liveUrl, zoomUrl }, { request, loadKey }), { short_url: shortUrl, existing: false });
});

test("유튜브 주소 저장·수정·비우기는 슬롯 하나를 PUT하고 현재 연결 대상을 유지한다", async () => {
  for (const destinationUrl of [liveUrl, "https://youtu.be/second", null]) {
    let calls = 0;
    const request: typeof fetch = async (url, options) => {
      calls++;
      assert.equal(url, "https://bizup.im/api/v1/short-links/slots");
      assert.equal(options?.method, "PUT");
      assert.equal(options?.cache, "no-store");
      assert.equal(new Headers(options?.headers).get("Authorization"), "Bearer fixture-private-key");
      assert.deepEqual(JSON.parse(String(options.body)), {
        course_id: chat.course_id, type_key: "free_chat", slot: "youtube", destination_url: destinationUrl,
      });
      return Response.json({ data: {
        ...providerState,
        slots: providerState.slots.map(slot => slot.key === "youtube" ? { ...slot, destination_url: destinationUrl } : slot),
      } });
    };
    assert.equal(await setFreeChatYoutubeSlot(chat.course_id, destinationUrl, { request, loadKey }), "updated");
    assert.equal(calls, 1);
  }
});

test("유튜브 갱신은 미발급과 권한·활성 슬롯·잘못된 응답을 구분한다", async () => {
  const providerFailure = (status: number, code: string) => ({
    loadKey, request: async () => Response.json({ error: { code } }, { status }),
  });
  assert.equal(await setFreeChatYoutubeSlot(chat.course_id, liveUrl, providerFailure(404, "NOT_FOUND")), "not-issued");
  for (const [status, code, message] of [
    [404, "ROUTE_MISSING", /요청에 실패/],
    [503, "NOT_FOUND", /요청에 실패/],
    [403, "INSUFFICIENT_SCOPE", /links:update/],
    [409, "SLOT_EMPTY", /연결 대상을 바꾼 후/],
    [422, "UNKNOWN_SLOT", /연결 항목/],
  ] as const) {
    await assert.rejects(setFreeChatYoutubeSlot(chat.course_id, null, providerFailure(status, code)), message);
  }
  for (const data of [null, { course_id: chat.course_id, type_key: "free_chat", slots: [] },
    { course_id: chat.course_id, type_key: "free_chat", slots: [{ key: "youtube", destination_url: null }] }]) {
    await assert.rejects(setFreeChatYoutubeSlot(chat.course_id, liveUrl, {
      loadKey, request: async () => Response.json({ data }),
    }), /응답에서/);
  }
});

test("무료단톡방 상태 조회는 강의와 유형으로 GET하고 세 대상과 현재 연결을 제공한다", async () => {
  const request: typeof fetch = async (url, options) => {
    const target = new URL(String(url));
    assert.equal(target.origin + target.pathname, "https://bizup.im/api/v1/short-links");
    assert.deepEqual(Object.fromEntries(target.searchParams), { course_id: chat.course_id, type_key: "free_chat" });
    assert.equal(options?.method, "GET");
    assert.equal(options.body, undefined);
    assert.equal(new Headers(options.headers).get("Authorization"), "Bearer fixture-private-key");
    assert.equal(options.cache, "no-store");
    return Response.json({ data: providerState });
  };
  assert.deepEqual(await getFreeChatState(chat.course_id, { request, loadKey }), { shortUrl, activeSlot: "chat", slots });
});

test("세 대상 각각의 주소 저장과 연결 전환은 한 번의 지정된 요청으로 처리한다", async () => {
  for (const slot of ["chat", "youtube", "zoom"] as const) {
    const request: typeof fetch = async (url, options) => {
      const body = JSON.parse(String(options?.body));
      const target = { course_id: chat.course_id, type_key: "free_chat", slot };
      if (options?.method === "PUT") {
        assert.equal(url, "https://bizup.im/api/v1/short-links/slots");
        assert.deepEqual(body, { ...target, destination_url: slots[slot] });
        return Response.json({ data: providerState });
      }
      assert.equal(options?.method, "POST");
      assert.equal(url, "https://bizup.im/api/v1/short-links/switch");
      assert.deepEqual(body, target);
      return Response.json({ data: { ...providerState, active_slot: slot } });
    };
    assert.deepEqual(await setFreeChatSlot(chat.course_id, slot, slots[slot], { request, loadKey }), { shortUrl, activeSlot: "chat", slots });
    assert.deepEqual(await switchFreeChatSlot(chat.course_id, slot, { request, loadKey }), { shortUrl, activeSlot: slot, slots });
  }
});

test("다른 강의·잘못된 주소·불완전한 슬롯·실패한 전환을 성공 응답으로 처리하지 않는다", async () => {
  const withState = (state: unknown) => ({ loadKey, request: async () => Response.json({ data: state }) });
  for (const change of [
    { course_id: input.idempotencyKey }, { type_key: "other" }, { switchable: false }, { short_url: "https://external.test/a" },
    { slots: providerState.slots.slice(0, 2) }, { slots: [...providerState.slots, providerState.slots[0]] },
    { slots: providerState.slots.map(item => item.key === "chat" ? { ...item, destination_url: null } : item) },
  ]) {
    await assert.rejects(getFreeChatState(chat.course_id, withState({ ...providerState, ...change })), ShortLinkError);
  }
  await assert.rejects(switchFreeChatSlot(chat.course_id, "zoom", withState(providerState)), /전환을 확인/);
  await assert.rejects(setFreeChatSlot(chat.course_id, "zoom", null, withState(providerState)), /저장된 연결 주소/);
  const failure = (status: number, code: string) => ({ loadKey, request: async () => Response.json({ error: { code } }, { status }) });
  await assert.rejects(getFreeChatState(chat.course_id, failure(403, "INSUFFICIENT_SCOPE")), /links:read/);
  await assert.rejects(switchFreeChatSlot(chat.course_id, "zoom", failure(409, "SLOT_EMPTY")), /먼저 저장/);
  await assert.rejects(getFreeChatState(chat.course_id, failure(404, "NOT_FOUND")), e => e instanceof ShortLinkError && e.status === 404);
});

test("unavailable registry or missing chat slot stops the typed request before issuance", async () => {
  for (const response of [new Response("not json", { status: 503 }), Response.json({ types: [] }),
    Response.json({ types: [{ ...chatType, slots: null }] }), Response.json({ types: [{ ...chatType, key: "other" }] })]) {
    let calls = 0;
    const request: typeof fetch = async (url, options) => {
      calls++;
      assert.equal(options?.method, "GET");
      assert.equal(url, "https://bizup.im/api/v1/short-link-types");
      return response;
    };
    await assert.rejects(createShortLink(chat, { request, loadKey }), ShortLinkError);
    assert.equal(calls, 1);
  }
  assert.deepEqual(await listShortLinkTypes({ loadKey, request: async () => Response.json({ types: [chatType] }) }), [chatType]);
});

test("invalid input and missing credentials stop before contacting the provider", async () => {
  let calls = 0;
  const request: typeof fetch = async () => { calls++; return new Response(null, { status: 500 }); };
  for (const invalid of [{ ...input, type: "0001" }, { ...input, type_key: "landing" }, { ...input, course_id: "bad" },
    { ...input, idempotencyKey: "" }, { ...input, name: " " }, { ...input, destination_url: "https://user:pass@site.com" },
    { ...chat, reviewToken: "unsuitable" }]) {
    await assert.rejects(createShortLink(invalid, { request, loadKey }), error => error instanceof ShortLinkError && error.status === 400);
  }
  await assert.rejects(createShortLink(input, { request, loadKey: async () => null }), ShortLinkError);
  assert.equal(calls, 0);
});

test("malformed success or duplicate responses never produce a link or a confirmation token", async () => {
  for (const response of [Response.json({ short_url: shortUrl }, { status: 201 }),
    Response.json({ data: { short_url: "https://other.example/path" } }, { status: 201 }),
    Response.json({ error: { code: "LINK_TYPE_EXISTS", details: { short_url: shortUrl } } }, { status: 409 }),
    Response.json({ error: { code: "DUPLICATE_DESTINATION", details: {} } }, { status: 409 }),
    Response.json({ error: { code: "DUPLICATE_DESTINATION", details: { review_token: "x\ny" } } }, { status: 409 })]) {
    await assert.rejects(createShortLink(input, { request: async () => response, loadKey }),
      error => error instanceof ShortLinkError && !(error instanceof DuplicateDestinationError));
  }
});

test("timeouts and provider errors surface safe messages and preserve recoverable statuses", async () => {
  const invalidKey = Response.json({ error: { code: "INVALID_API_KEY", message: "fixture-private-key" } }, { status: 401 });
  await assert.rejects(createShortLink(input, { request: async () => invalidKey, loadKey }),
    error => error instanceof ShortLinkError && !error.message.includes("fixture-private-key"));
  await assert.rejects(createShortLink(input, { request: async () => { throw new Error("fixture-private-key"); }, loadKey }),
    error => error instanceof ShortLinkError && !error.message.includes("fixture-private-key"));
  for (const [status, code] of [[409, "IDEMPOTENCY_KEY_REUSED"], [422, "COURSE_NOT_ACTIVE"], [429, "RATE_LIMITED"]] as const) {
    const response = Response.json({ error: { code } }, { status });
    await assert.rejects(createShortLink(input, { request: async () => response, loadKey }), error => error instanceof ShortLinkError && error.status === status);
  }
});
