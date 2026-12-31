import assert from "node:assert/strict";
import test from "node:test";
import { issueCourseShortLink, ShortLinkIssueError } from "./browser";
import { ALL_COURSE_LINKS, type CourseLinkField } from "./types";
import { landingPath, paidLinkQuery, paidSources, variants } from "../course-ad-landings/model";

const input = {
  course_id: "e226ccce-8d6c-47bf-92b8-0a8fe9c40cf3", field: "communicationRoomShortLink" as const,
  destination_url: "https://example.com/base", idempotencyKey: "106805b1-bef2-47b8-8141-c4209eec0361",
};
const success = { short_url: "https://bizup.im/result", existing: false };

test("광고 랜딩 표는 각 매체의 공개 UTM 주소와 자동 저장 요청을 함께 보낸다", async () => {
  for (const variant of variants) for (const source of paidSources[variant]) {
    const destination_url = "https://bizupclass.net" + landingPath(input.course_id,variant) + "?" + paidLinkQuery(source);
    const result = await issueCourseShortLink({
      ...input, field: `${source}AdShortLink`, destination_url, persistAdLink:true,
    }, async (_,options) => {
      assert.deepEqual(JSON.parse(String(options?.body)), {
        field: `${source}AdShortLink`, destination_url, persistAdLink:true, idempotencyKey:input.idempotencyKey,
      });
      return Response.json(success);
    });
    assert.deepEqual(result, success);
  }
});

test("all course link fields use the authenticated dashboard endpoint with the supplied retry key", async () => {
  for (const field of Object.keys(ALL_COURSE_LINKS) as CourseLinkField[]) {
    const request: typeof fetch = async (url, options) => {
      assert.equal(url, `/api/course-operations/${input.course_id}/short-links`);
      assert.equal(new Headers(options?.headers).has("Authorization"), false);
      assert.deepEqual(JSON.parse(String(options?.body)), { field, destination_url: input.destination_url, idempotencyKey: input.idempotencyKey });
      return Response.json(success, { status: 201 });
    };
    assert.deepEqual(await issueCourseShortLink({ ...input, field }, request), success);
    assert.deepEqual(await issueCourseShortLink({ ...input, field }, request), success);
  }
});

test("a saved free chat short URL and its YouTube sync warning both reach the editor", async () => {
  const result = { ...success, existing: true, youtubeSyncWarning: "유튜브 주소 동기화를 다시 시도해 주세요." };
  const request: typeof fetch = async () => Response.json(result);
  assert.deepEqual(await issueCourseShortLink({ ...input, field: "freeKakaoRoom1ShortLink" }, request), result);
});

test("a duplicate prompts a decision and only the caller's explicit confirmation sends the review token", async () => {
  const reviewToken = "signed-review-token";
  const existingLinks = [{ shortUrl: "https://bizup.im/Ab3dE7x", name: "기존 주소", courseName: null, status: "active" }];
  let calls = 0;
  const duplicate: typeof fetch = async () => {
    calls++;
    return Response.json({ code: "DUPLICATE_DESTINATION", message: "중복 주소", reviewToken, existingLinks, existingCount: 1 }, { status: 409 });
  };
  await assert.rejects(issueCourseShortLink(input, duplicate), error => {
    assert.ok(error instanceof ShortLinkIssueError);
    assert.equal(error.reviewToken, reviewToken);
    assert.deepEqual(error.existingLinks, existingLinks);
    assert.equal(error.existingCount, 1);
    return true;
  });
  assert.equal(calls, 1);
  const idempotencyKey = "52c88c8f-5e15-474a-aea2-c92345a544ff";
  const confirmed = { ...input, idempotencyKey, reviewToken };
  const confirm: typeof fetch = async (_url, options) => {
    const { course_id: courseId, ...body } = confirmed;
    assert.equal(courseId, input.course_id);
    assert.deepEqual(JSON.parse(String(options?.body)), body);
    return Response.json(success);
  };
  await issueCourseShortLink(confirmed, confirm);
  await issueCourseShortLink(confirmed, confirm);
});

test("an unrelated conflict, missing review token or foreign short URL cannot complete or confirm issuance", async () => {
  for (const response of [
    Response.json({ message: "충돌", reviewToken: "not-a-duplicate" }, { status: 409 }),
    Response.json({ code: "DUPLICATE_DESTINATION", message: "중복" }, { status: 409 }),
    new Response("timeout", { status: 502 }), Response.json({}),
    Response.json({ short_url: "https://evil.test", existing: false }),
  ]) {
    await assert.rejects(issueCourseShortLink(input, async () => response),
      error => error instanceof Error && !(error instanceof ShortLinkIssueError && error.reviewToken));
  }
});
