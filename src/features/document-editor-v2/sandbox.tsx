"use client";
import dynamic from "next/dynamic";
import { useState, useEffect } from "react";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DocumentRenderer } from "@/components/course-documents/document-renderer";
import { localDraft } from "./local";
import type { Block } from "./codec";
import "./editor.css";

const Editor = dynamic(() => import("./editor").then((m) => m.DocumentEditor), {
  ssr: false,
  loading: () => (
    <p role="status" className="p-8">
      편집기 준비 중…
    </p>
  ),
});
function sample(): Block[] {
  return [
    { type: "heading1", content: "무료 특강 준비하기" },
    { type: "paragraph", content: "특강 전에 아래 항목을 확인해 주세요." },
    {
      type: "rich_text",
      content: {
        type: "callout",
        attrs: { icon: "💡" },
        content: [
          {
            type: "paragraph",
            content: [
              {
                type: "text",
                text: "미리 질문을 적어 두면 실습에 도움이 됩니다.",
              },
            ],
          },
        ],
      },
    },
    { type: "heading2", content: "준비물" },
    { type: "unordered_list", items: ["노트북", "필기 도구"] },
    { type: "ordered_list", items: ["신청 확인", "입장 링크 확인"] },
    { type: "link", label: "비즈업클래스", url: "https://www.bizupclass.com" },
    { type: "cta", label: "자세히 보기", url: "https://www.bizupclass.com" },
  ].map((b) => ({ ...b, id: crypto.randomUUID() }) as Block);
}
export function Sandbox({ account }: { account: string }) {
  const [draft, setDraft] = useState<Awaited<ReturnType<typeof localDraft>>>();
  const [error, setError] = useState(false);
  const [mode, setMode] = useState<{ key: string; content?: Block[] }>({
    key: "stored",
  });
  useEffect(() => {
    let live = true;
    localDraft(account).then(
      (d) => {
        if (live) setDraft(d);
      },
      () => {
        if (live) setError(true);
      },
    );
    return () => {
      live = false;
    };
  }, [account]);
  return (
    <main className="tt-page">
      <div className="tt-heading">
        <Button asChild variant="ghost" size="sm">
          <a href="/services/tools">
            <ArrowLeft />
            유용한 도구들
          </a>
        </Button>
        <h1>팁탭 편집기 테스트</h1>
      </div>
      {error ? (
        <p role="alert">
          브라우저 저장소를 열지 못했습니다. 사이트 데이터 저장을 허용하고 다시
          열어 주세요.
        </p>
      ) : draft ? (
        <Editor
          key={mode.key}
          documentKey={mode.key}
          mode="test"
          caption="테스트 문서"
          initial={mode.content ?? draft.initial}
          title={
            mode.content
              ? mode.content.length
                ? "특강 준비 안내"
                : ""
              : draft.title
          }
          imported={!!mode.content?.length}
          restore={mode.content ? undefined : draft.restore}
          upload={draft.upload}
          write={draft.write}
          preview={(blocks) => (
            <DocumentRenderer blocks={blocks} editorPreview />
          )}
          actions={(canExit) => (
            <>
              <button
                onClick={() => {
                  if (canExit())
                    setMode({ key: crypto.randomUUID(), content: sample() });
                }}
              >
                예시 불러오기
              </button>
              <button
                onClick={() => {
                  if (canExit())
                    setMode({ key: crypto.randomUUID(), content: [] });
                }}
              >
                새 문서
              </button>
            </>
          )}
        />
      ) : (
        <p role="status">저장한 문서 확인 중…</p>
      )}
    </main>
  );
}
