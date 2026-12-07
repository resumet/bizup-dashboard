import assert from "node:assert/strict";
import test from "node:test";
import { Fragment, Schema, Slice } from "@tiptap/pm/model";
import { pastedPreviewLink } from "@/components/guide-pages/link-preview-extension";
import { blocksToRichTextDocument, richTextDocumentToBlocks } from "../course-documents/rich-text";
import { courseDocumentContentSchema } from "../course-documents/validation";
import { fetchPreviewMetadata, parsePreviewMetadata } from "./link-metadata";
import { isPublicAddress } from "./public-response";
import { previewDetails, previewUrl } from "./link-preview";

test("단독 주소와 복사된 하이퍼링크만 카드로 붙여넣는다", () => {
  const schema = new Schema({
    nodes: { doc: { content: "paragraph+" }, paragraph: { content: "text*" }, text: {} },
    marks: { link: { attrs: { href: {} } } },
  });
  const href = "https://example.com/guide";
  function paste(text: string, htmlLink = false) {
    const data = { getData: (key: string) => key === "text/plain" ? text : htmlLink ? "<a>안내</a>" : "" } as DataTransfer;
    const mark = schema.mark("link", { href });
    const para = schema.nodes.paragraph.create(null, schema.text(text, [mark]));
    return pastedPreviewLink(data, Slice.maxOpen(Fragment.from(para)));
  }
  assert.deepEqual(paste(href), { url: href, title: "" });
  assert.deepEqual(paste("안내", true), { url: href, title: "안내" });
  assert.equal(paste("다음 주소를 확인하세요 " + href), null);
  assert.equal(paste("안내"), null);
});

test("링크 카드 하나만 있는 문서를 저장하고 다시 열 수 있다", () => {
  const attrs = { url: "https://example.com/guide", ...parsePreviewMetadata(
    '<html><head><title>기본 제목</title></head><body><meta content="안내 &amp; 신청" property="og:title"><meta name="description" content="무료 강의 신청"><meta property="og:image" content="../images/cover.png"></body></html>',
    new URL("https://example.com/courses/detail"),
  ) };
  const blocks = richTextDocumentToBlocks({ content: [{ type: "linkPreview", attrs }] });
  assert.equal(blocks.length, 1);
  const [card] = blocksToRichTextDocument(courseDocumentContentSchema.parse(blocks)).content;
  assert.equal(card.type, "linkPreview");
  assert.deepEqual(previewDetails(card.attrs), {
    url: attrs.url, title: "안내 & 신청", description: "무료 강의 신청", host: "example.com", imageUrl: "https://example.com/images/cover.png",
  });
  assert.equal(previewDetails({ url: attrs.url })?.description, attrs.url);
});

test("유효한 대표 이미지를 선택하고 이미지가 없는 예전 카드는 텍스트로 표시한다", () => {
  const page = new URL("https://example.com/guide");
  const metadata = parsePreviewMetadata('<meta property="og:image" content="javascript:bad"><meta name="twitter:image" content="//cdn.example.com/cover.jpg">', page);
  assert.equal(metadata.imageUrl, "https://cdn.example.com/cover.jpg");
  assert.equal(previewDetails({ url: page.href, title: "강의" })?.imageUrl, "");
  assert.equal(previewDetails({ url: page.href, imageUrl: "data:text/html,bad" })?.imageUrl, "");
});

test("카드 URL을 검증하고 비공개 네트워크에는 미리보기를 요청하지 않는다", async () => {
  for (const value of ["javascript:alert(1)", "https://user:pass@example.com", "https://example.com 문장"]) {
    assert.equal(previewUrl(value), null);
  }
  for (const ip of ["127.0.0.1", "10.1.0.1", "169.254.169.254", "::1", "::ffff:127.0.0.1", "fc00::1"]) {
    assert.equal(isPublicAddress(ip), false);
  }
  assert.equal(isPublicAddress("1.1.1.1"), true);
  assert.equal(await fetchPreviewMetadata(new URL("http://127.0.0.1/")), null);
});
