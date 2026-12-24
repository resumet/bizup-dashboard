"use client";

import { useState } from "react";
import { toast } from "@/components/ui/toast";
import { kst } from "@/lib/email-nurturing/model";
import type { Act } from "./manager";

const docs = "/api/v1/email-nurturing/docs";
export function ApiKeys({ act }: { act: Act }) {
  const [issued, setIssued] = useState<{ key: string; expires: string }>();
  async function change(issue: boolean) {
    if (
      !confirm(
        issue
          ? "이 강의의 기존 키를 폐기하고 24시간 동안 사용할 설정 키를 발급할까요?"
          : "이 강의의 API 키를 폐기할까요?",
      )
    )
      return;
    const result = await act({
      action: issue ? "issue-api-key" : "revoke-api-key",
    });
    if (!result) return;
    setIssued(issue ? { key: result.key, expires: result.expires } : undefined);
    toast(issue ? "API 키를 발급했습니다." : "API 키를 폐기했습니다.");
  }
  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      toast("복사했습니다.");
    } catch {
      toast("클립보드 권한을 확인해 주세요.", { tone: "error" });
    }
  }
  return (
    <details className="rounded-lg border p-3">
      <summary className="cursor-pointer font-semibold">외부 API 설정</summary>
      <p className="my-2 text-sm">
        이 강의의 자동 발송 초안만 조회·저장할 수 있습니다. 키는 24시간 후
        만료되며 재발급하면 기존 키가 폐기됩니다.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <a href={docs} target="_blank" rel="noopener noreferrer">
          API Docs ↗
        </a>
        <button onClick={() => copy(new URL(docs, location.origin).href)}>
          문서 주소 복사
        </button>
        <button onClick={() => change(true)}>키 발급·재발급</button>
        <button onClick={() => change(false)}>키 폐기</button>
      </div>
      {issued && (
        <div className="mt-3 space-y-2">
          <p>
            만료 {kst(issued.expires)} (한국 시간) · 이 화면을 떠나면 키를 다시
            볼 수 없습니다.
          </p>
          <button onClick={() => copy(issued.key)}>API Key 복사</button>
          <button
            onClick={() =>
              copy(
                "다음 API 문서를 읽고 해당 강의의 자동 발송 초안을 설정해 줘. 기존 초안은 수정 요청이 없는 한 유지하고, 키를 출력하거나 파일에 저장하지 마.\n" +
                  new URL(docs, location.origin).href,
              )
            }
          >
            Claude·Codex 요청문 복사
          </button>
          <p className="text-sm">
            요청문에는 키가 포함되지 않습니다. 신뢰하는 도구의 비밀값 입력
            기능으로 키를 별도 전달하세요.
          </p>
        </div>
      )}
    </details>
  );
}
