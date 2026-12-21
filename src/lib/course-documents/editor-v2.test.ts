import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { getSchema } from "@tiptap/core";
import { extensions } from "../../features/document-editor-v2/engine";
import {
  decode,
  encode,
  gateValid,
  address,
  type Block,
} from "../../features/document-editor-v2/codec";
import { Photos, validate } from "../../features/document-editor-v2/media";
import { SaveQueue } from "../../features/document-editor-v2/session";
import {
  campaignWriter,
  externalWriter,
  adminWriter,
  uploader,
  type Save,
} from "../../features/document-editor-v2/adapters";
import {
  blocksToRichTextDocument,
  richTextDocumentToBlocks,
} from "./rich-text";
import { courseDocumentContentSchema } from "./validation";

const id = () => crypto.randomUUID();
const schema = getSchema(extensions());
const url = "https://example.com/doc";
test("DM 자료의 기존 문서에서 사용하던 pt, %, px 서식을 원형 그대로 보존한다", () => {
  for (const attrs of [
    { fontSize: "10.5pt", lineHeight: "115%" },
    { fontSize: "24px", lineHeight: "26px" },
  ]) {
    const blocks: Block[] = [
      {
        id: id(),
        type: "rich_text",
        content: {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: "실습",
              marks: [{ type: "textStyle", attrs }],
            },
          ],
        },
      },
    ];
    const { doc, originals } = decode(blocks, schema);
    assert.deepEqual(encode(schema.nodeFromJSON(doc), originals), blocks);
    attrs.lineHeight = "115%;color:red";
    assert.throws(() => decode(blocks, schema), /서식/);
  }
});

test("DM 관리자와 외부 작성자는 신규 작성과 기존 자료 수정 모두 같은 편집 경로를 사용한다", () => {
  const read = (path: string) => readFileSync("src/" + path, "utf8");
  const admin = read(
    "components/course-documents/instagram-management-workspace.tsx",
  );
  const external = read(
    "components/course-documents/external-document-list.tsx",
  );
  for (const id of ["body.id", "document.id"]) {
    assert.ok(
      admin.includes("/services/instagram-management/documents/${" + id + "}"),
    );
    assert.ok(external.includes("/write/${accessToken}/${" + id + "}"));
  }
  for (const route of [
    "services/instagram-management/documents",
    "write/[accessToken]",
  ]) {
    assert.match(
      read("app/" + route + "/[documentId]/page.tsx"),
      /<ProductionEditor\s/,
    );
  }
});

const fixture: Block[] = [
  { type: "heading1", id: id(), content: "제목" },
  { type: "heading2", id: id(), content: "소제목" },
  { type: "paragraph", id: id(), content: "수정 전" },
  { type: "unordered_list", id: id(), items: ["목록"] },
  { type: "ordered_list", id: id(), items: ["목록"] },
  { type: "image", id: id(), alt: "사진", url },
  { type: "link", id: id(), label: "링크", url },
  { type: "cta", id: id(), label: "버튼", url },
  {
    type: "rich_text",
    id: id(),
    content: {
      type: "table",
      content: [
        {
          type: "tableRow",
          content: [
            {
              type: "tableCell",
              attrs: { colwidth: [120, 148], colspan: 2, rowspan: 1 },
              content: [
                {
                  type: "paragraph",
                  attrs: { textAlign: "right" },
                  content: [
                    {
                      type: "text",
                      text: "셀",
                      marks: [
                        {
                          type: "textStyle",
                          attrs: { lineHeight: "1.5", fontSize: "24px" },
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
  },
  {
    type: "rich_text",
    id: id(),
    content: {
      type: "callout",
      attrs: { icon: "✅" },
      content: [
        { type: "paragraph", content: [{ type: "text", text: "✅ 준비물" }] },
      ],
    },
  },
  {
    type: "rich_text",
    id: id(),
    content: {
      type: "taskList",
      content: [
        {
          type: "taskItem",
          attrs: { checked: true },
          content: [{ type: "paragraph" }],
        },
      ],
    },
  },
  {
    type: "rich_text",
    id: id(),
    content: {
      type: "linkPreview",
      attrs: { url, title: "안내", description: "안내문", imageUrl: url },
    },
  },
];
test("기존 9종과 표 너비, 선택 상태, 콜아웃을 보존하고 기존 문서 변환기로 재개방", () => {
  const { doc, originals } = decode(fixture, schema);
  assert.equal(doc.content[9].content?.[0].content?.[0].text, "준비물");
  doc.content[2].content![0].text = "수정 후";
  const saved = encode(schema.nodeFromJSON(doc), originals);
  assert.deepEqual(
    saved.filter((_, i) => i !== 2),
    fixture.filter((_, i) => i !== 2),
  );
  assert.equal(saved[2].id, fixture[2].id);
  courseDocumentContentSchema.parse(saved);
  const reopened = richTextDocumentToBlocks(blocksToRichTextDocument(saved));
  assert.deepEqual(
    reopened.map((b) => b.id),
    fixture.map((b) => b.id),
  );
  assert.doesNotThrow(() => decode(reopened, schema));
  assert.ok(gateValid(saved, fixture[2].id));
  assert.ok(!gateValid(saved, saved.at(-1)!.id));
});
test("주소, 손실 가능 노드, 501개 블록, 중복 ID 차단", () => {
  assert.equal(address("example.org"), "https://example.org");
  for (const val of [
    "javascript:1",
    "data:text/html,hi",
    "file:///private",
    "blob:test",
    "https://",
  ])
    assert.equal(address(val), "");
  assert.throws(() => decode([fixture[0], fixture[0]], schema));
  assert.throws(() =>
    decode(
      [
        {
          id: id(),
          type: "rich_text",
          content: { type: "paragraph", attrs: { unknown: 1 } },
        },
      ],
      schema,
    ),
  );
  const data = Array.from({ length: 500 }, () => ({ ...fixture[2], id: id() }));
  const x = decode(data, schema);
  assert.equal(encode(schema.nodeFromJSON(x.doc), x.originals).length, 500);
  x.doc.content.push({ type: "paragraph", attrs: { blockId: id() } });
  assert.throws(() => encode(schema.nodeFromJSON(x.doc), x.originals));
});
test("저장 연타 병합 및 최신 저장 대기, 과거 결과로 종료 방지", async () => {
  const states: string[] = [],
    queue = new SaveQueue((s) => states.push(s));
  const calls: number[] = [];
  const first = Promise.withResolvers<void>();
  queue.change();
  queue.request(async () => {
    calls.push(1);
    await first.promise;
  });
  queue.request(async () => {
    calls.push(2);
  });
  queue.change();
  queue.request(async () => {
    calls.push(3);
  });
  assert.deepEqual(calls, [1]);
  first.resolve();
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(calls, [1, 3]);
  assert.equal(states.at(-1), "저장됨");
  queue.change();
  queue.request(async () => {});
  queue.change();
  await new Promise((r) => setImmediate(r));
  assert.ok(queue.dirty);
  assert.equal(states.at(-1), "수정됨");
});
test("중첩 사진은 참조된 키당 한 번, 실패 후 성공분 재전송 없음", async () => {
  const p = new Photos(),
    file = new File([new Uint8Array(10485760)], "정상", { type: "image/png" });
  validate(file);
  assert.throws(() =>
    validate(new File([file, "1"], "초과", { type: file.type })),
  );
  assert.throws(() => validate(new File(["a"], "gif", { type: "image/gif" })));
  for (const k of ["blob:a", "blob:b", "blob:삭제"])
    p.assets.set(k, { file, load: async () => file });
  const doc = {
    type: "doc",
    content: [
      {
        type: "callout",
        content: ["blob:a", "blob:b", "blob:a", url].map((src) => ({
          type: "image",
          attrs: { src },
        })),
      },
    ],
  };
  let calls = 0;
  const upload = async () => {
    if (++calls === 2) throw Error();
    return url + calls;
  };
  await assert.rejects(() => p.resolve(doc, upload));
  const result = await p.resolve(doc, upload);
  assert.equal(calls, 3);
  assert.doesNotMatch(JSON.stringify(result), /blob:/);
});
test("캠페인 동일 글만 갱신, 외부 자료 생성 후 갱신, 관리자 및 사진 경로 분리", async (t) => {
  const signal = new AbortController().signal;
  const input: Save = {
    title: "신규",
    content: fixture,
    auto: false,
    status: "draft",
    leadGateAfterBlockId: null,
  };
  const current = [
    { id: "a", title: "유지", content: fixture },
    { id: "b", title: "이전", content: fixture },
  ];
  await campaignWriter(
    "b",
    () => current,
    async (rows) => {
      assert.equal(rows[0], current[0]);
      assert.equal(rows[1].title, input.title);
      assert.equal(rows.length, 2);
    },
  )(input, signal);
  const paths: string[] = [],
    newId = id();
  t.mock.method(globalThis, "fetch", async (path: string, o: RequestInit) => {
    paths.push(o.method + " " + path);
    if (o.body instanceof FormData) {
      assert.equal(o.body.get("course"), "course-id");
      assert.equal(new Headers(o.headers).get("x-warmup"), "1");
    } else if (o.method === "PATCH")
      assert.equal(JSON.parse(String(o.body)).documentId, newId);
    return Response.json({ id: newId, url });
  });
  const ext = externalWriter("token", { position: 1 });
  await ext.write(input, signal);
  await ext.write(input, signal);
  assert.equal(ext.destination(), "/write/token/" + newId);
  await adminWriter(id())(input, signal);
  await uploader({ mode: "campaign", course: "course-id" })(
    new File(["a"], "test"),
    signal,
  );
  assert.deepEqual(paths, [
    "POST /api/write/token",
    "PATCH /api/write/token",
    "PATCH /api/write/token",
    "POST /api/instagram-management",
    "POST /api/admin/warmup/campaigns/image",
  ]);
});
test("새 패키지는 기존 편집기 전용 모듈에 의존하지 않는다", () => {
  const dir = "src/features/document-editor-v2/";
  for (const path of readdirSync(dir)) {
    const src = readFileSync(dir + path, "utf8");
    for (const [, name] of src.matchAll(/(?:from\s+|import\()["']([^"']+)/g)) {
      if (name.includes("course-documents"))
        assert.ok(
          [
            "@/lib/course-documents/types",
            "@/lib/course-documents/typography",
            "@/components/course-documents/document-renderer",
          ].includes(name),
        );
      assert.doesNotMatch(
        name,
        /editable-photo|replay-guide|link-preview-extension/,
      );
    }
  }
});
