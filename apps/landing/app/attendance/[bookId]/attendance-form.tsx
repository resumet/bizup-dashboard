"use client";

import { useState } from "react";
import { CheckCircle2, MessageCircle } from "lucide-react";
import { toast } from "@/components/ui/toast";
import { attendanceApi } from "@/lib/course-attendance/model";

const errors: Record<string, string> = {
  cancelled: "카카오 로그인을 취소했습니다. 다시 로그인해 주세요.",
  failed: "카카오 인증에 실패했습니다. 다시 로그인해 주세요.",
  expired: "인증 시간이 만료되었습니다. 다시 로그인해 주세요.",
  missing: "카카오 계정의 이름, 전화번호, 이메일을 확인하고 정보 제공에 동의해 주세요.",
};

export function AttendanceForm({ bookId, ready, step }: { bookId: string; ready: boolean; step?: string }) {
  const [stage, setStage] = useState(step);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const api = attendanceApi(bookId);

  async function submit() {
    setBusy(true);
    try {
      const response = await fetch(api, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }) });
      const { result } = await response.json();
      if (response.ok && (result === "duplicate" || result === "recorded")) {
        toast(result === "duplicate" ? "이미 출석한 회차입니다." : "출석을 기록했습니다.", { tone: result === "duplicate" ? "info" : "success" });
        setStage("finished");
      } else if (result === "expired" || result === "closed") {
        setStage(result);
      } else if (result === "invalid") {
        setCode("");
        toast("출석코드가 일치하지 않습니다.", { tone: "error" });
      } else if (result === "limited") {
        toast("입력 횟수를 초과했습니다. 5분 후 다시 시도해 주세요.", { tone: "error" });
      } else throw new Error();
    } catch { toast("출석을 기록하지 못했습니다. 다시 시도해 주세요.", { tone: "error" }); }
    finally { setBusy(false); }
  }
  if (!ready || stage === "closed") return <p role="status" className="mt-6 text-sm">
    {ready ? "출석 접수가 종료되었습니다." : "카카오 로그인을 준비 중입니다. 강의 운영자에게 문의해 주세요."}</p>;
  if (stage === "finished" && step === "code") return <div role="status" className="mt-8 flex items-center justify-center gap-2 font-semibold text-emerald-700">
    <CheckCircle2 aria-hidden size={22} />출석 완료</div>;
  if (stage === "code") return <form className="mt-6 space-y-4" onSubmit={event => { event.preventDefault(); void submit(); }}>
    <label className="block text-sm font-semibold">출석코드
      <input className="mt-2 h-14 w-full rounded-lg border text-center text-2xl tracking-[0.3em] focus:border-blue-600"
        inputMode="numeric" autoComplete="one-time-code" required pattern="[0-9]{6}" placeholder="6자리" maxLength={6}
        value={code} onChange={event => setCode(event.target.value.replace(/[^0-9]/g, ""))} />
    </label>
    <button className="h-12 w-full rounded-lg bg-blue-600 font-semibold text-white disabled:opacity-50" disabled={busy || code.length !== 6}>
      {busy ? "확인 중…" : "출석하기"}</button>
    <button type="button" className="w-full text-sm underline" disabled={busy} onClick={() => setStage(undefined)}>다시 로그인하기</button>
  </form>;
  return <form className="mt-6 space-y-4" action={api + "?action=login"} method="post">
    {stage && Object.hasOwn(errors, stage) && <p role="alert" className="text-sm text-red-700">{errors[stage]}</p>}
    <p className="text-sm leading-6 text-slate-600">카카오 로그인 후 강의에서 안내받은 출석코드를 입력해 주세요. 출석 확인과 신청·결제 명단 대조를 위해 이름, 전화번호, 이메일, 강의명, 출석시간을 기록합니다.</p>
    <button className="flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-[#fee500] font-semibold text-black">
      <MessageCircle size={19} fill="currentColor" aria-hidden />카카오로 로그인</button>
  </form>;
}
