"use client";

import { useState } from "react";
import { CheckCircle2, Gift } from "lucide-react";
import { toast } from "@/components/ui/toast";
import { attendanceApi, defaultDesign, type AttendancePageDesign, type PublicBook } from "@/lib/course-attendance/model";

function formatMobile(value: string) {
  const digits = value.replace(/\D/g, "").slice(0, 11);
  return [digits.slice(0, 3), digits.slice(3, 7), digits.slice(7)].filter(Boolean).join("-");
}

export function AttendanceForm({ bookId, book }: { bookId: string; book: PublicBook }) {
  const [complete, setComplete] = useState<AttendancePageDesign | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [consent, setConsent] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [closed, setClosed] = useState(false);
  const page = complete ?? book.entry;
  const gifts = page.gifts.split("\n").map(item => item.trim()).filter(Boolean);
  const action = "flex min-h-12 w-full items-center justify-center rounded-xl bg-blue-600 px-4 py-3 text-center font-semibold text-white hover:bg-blue-700 disabled:opacity-50";
  async function submit() {
    if (busy) return;
    setBusy(true);
    try {
      const response = await fetch(attendanceApi(bookId), {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), phone, consent }),
      });
      const data = await response.json();
      if (data.result === "closed") { setClosed(true); return; }
      if (!response.ok || data.result !== "recorded") throw new Error();
      setComplete(data.complete ?? defaultDesign().complete);
      setName("");
      setPhone("");
      setConfirming(false);
      window.scrollTo(0, 0);
    } catch {
      toast("출석을 기록하지 못했습니다. 다시 시도해 주세요.", { tone: "error" });
    } finally { setBusy(false); }
  }
  if (closed) return <main className="p-10 text-center" role="status">출석 접수가 종료되었습니다.</main>;
  return <main className="min-h-dvh px-4 py-8 text-slate-950 sm:py-16" style={{ backgroundColor: page.background }}>
    <section className="mx-auto max-w-lg space-y-6 rounded-3xl bg-white p-6 shadow-sm [overflow-wrap:anywhere] sm:p-9">
      {complete && <div role="status" className="flex items-center gap-2 font-semibold text-emerald-700">
        <CheckCircle2 aria-hidden size={22} />{book.round}차 출석 완료
      </div>}
      <h1 className="break-keep text-2xl font-bold leading-snug">
        {confirming ? "출석 정보 확인" : page.title || (complete ? book.title : book.title + " · " + book.round + "차 출석")}
      </h1>
      {!confirming && <>
        {page.content && <p className="whitespace-pre-wrap leading-7 text-slate-700">{page.content}</p>}
        {gifts.length > 0 && <section className="rounded-xl bg-slate-50 p-5">
          <h2 className="flex items-center gap-2 font-semibold"><Gift size={19} aria-hidden />출석 선물</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-6">
            {gifts.map((gift, i) => <li key={i}>{gift}</li>)}
          </ul>
        </section>}
      </>}
      {complete ? (page.url && <a href={page.url} className={action}>{page.button || "강의 자세히 보기"}</a>) :
        confirming ? <div className="space-y-4">
          <dl className="grid grid-cols-[5rem_1fr] gap-3 rounded-xl bg-slate-50 p-5">
            <dt>이름</dt><dd>{name.trim()}</dd><dt>전화번호</dt><dd>{phone}</dd>
          </dl>
          <button type="button" disabled={busy} className={action} onClick={submit}>{busy ? "확인 중…" : "출석 확정하기"}</button>
          <button type="button" disabled={busy} className="w-full text-sm underline" onClick={() => setConfirming(false)}>정보 수정</button>
        </div> : <form className="space-y-5 border-t pt-6" onSubmit={event => {
          event.preventDefault();
          if (!name.trim()) return toast("이름을 입력해 주세요.", { tone: "error" });
          setConfirming(true);
          window.scrollTo(0, 0);
        }}>
          <label className="block text-sm font-semibold">이름
            <input required autoComplete="name" maxLength={80} value={name} placeholder="이름을 입력해 주세요"
              className="mt-2 h-12 w-full rounded-xl border px-4 text-base font-normal" onChange={e => setName(e.target.value)} />
          </label>
          <label className="block text-sm font-semibold">전화번호
            <input required type="tel" autoComplete="tel" inputMode="numeric" pattern="010-[0-9]{4}-[0-9]{4}" title="010-0000-0000 형식으로 입력해 주세요."
              value={phone} placeholder="010-0000-0000" className="mt-2 h-12 w-full rounded-xl border px-4 text-base font-normal"
              onChange={e => setPhone(formatMobile(e.target.value))} />
          </label>
          <div className="space-y-2 text-sm">
            <label className="flex items-center gap-2"><input type="checkbox" required className="size-4" checked={consent}
              onChange={e => setConsent(e.target.checked)} />개인정보 수집·이용 동의 (필수)</label>
            <details className="text-slate-600">
              <summary className="cursor-pointer underline">개인정보 제공 동의 내역 보기</summary>
              <p className="my-2 leading-6">비즈업클래스는 출석 확인 및 신청·결제 명단 대조를 위해 이름, 전화번호, 강의명과 출석 시각을 기록합니다. 동의를 거부할 수 있으며, 거부 시 출석 등록이 어렵습니다.</p>
              <a className="underline" target="_blank" rel="noopener noreferrer" href="/public/policies/privacy">보유 기간 및 개인정보 보호방침</a>
            </details>
          </div>
          <button className={action}>출석체크하기</button>
        </form>}
    </section>
  </main>;
}
