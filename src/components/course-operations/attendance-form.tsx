"use client";

import { useState } from "react";
import Image from "next/image";
import wordmark from "../../../public/brand/bizup-wordmark.png";
import { CheckCircle2, Gift } from "lucide-react";
import { toast } from "@/components/ui/toast";
import { attendanceApi, defaultDesign, type AttendancePageDesign, type PublicBook } from "@/lib/course-attendance/model";

function formatMobile(value: string) {
  const digits = value.replace(/\D/g, "").slice(0, 11);
  return [digits.slice(0, 3), digits.slice(3, 7), digits.slice(7)].filter(Boolean).join("-");
}

type FormProps = { book: PublicBook } & (
  | { bookId: string; preview?: never }
  | { bookId?: never; preview: { complete: AttendancePageDesign | null; giftUrl: string; origin: string } }
);

export function AttendanceForm({ bookId, book, preview }: FormProps) {
  const [complete, setComplete] = useState<AttendancePageDesign | null>(preview?.complete ?? null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [consent, setConsent] = useState(false);
  const [giftUrl, setGiftUrl] = useState(preview?.giftUrl ?? "");
  const [busy, setBusy] = useState(false);
  const [closed, setClosed] = useState(false);
  const page = complete ?? book.entry;
  const gifts = page.gifts.split("\n").map(item => item.trim()).filter(Boolean);
  const action = "flex min-h-12 w-full items-center justify-center rounded-xl bg-blue-600 px-4 py-3 text-center font-semibold text-white hover:bg-blue-700 disabled:opacity-50";
  async function submit() {
    if (busy || preview) return;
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
      setGiftUrl(data.giftUrl || "");
      window.scrollTo(0, 0);
    } catch {
      toast("출석을 기록하지 못했습니다. 다시 시도해 주세요.", { tone: "error" });
    } finally { setBusy(false); }
  }
  if (closed) return <main className="p-10 text-center" role="status">출석 접수가 종료되었습니다.</main>;
  return <main className={preview ? "px-4 py-8 text-slate-950" : "min-h-dvh px-4 py-8 text-slate-950 sm:py-16"} style={{ backgroundColor: page.background }}>
    <section className="mx-auto max-w-lg space-y-6 rounded-3xl bg-white p-6 shadow-sm [overflow-wrap:anywhere] sm:p-9">
      <Image src={wordmark} alt="비즈업클래스" width={112} className="mb-4 h-auto w-28" loading="eager" />
      {complete && <div role="status" className="flex items-center gap-2 font-semibold text-emerald-700">
        <CheckCircle2 aria-hidden size={22} />{book.round}차 출석 완료
      </div>}
      <h1 className="break-keep text-2xl font-bold leading-snug">
        {page.title || (complete ? book.title : book.title + " · " + book.round + "차 출석")}
      </h1>
        {page.content && <p className="whitespace-pre-wrap leading-7 text-black">{page.content}</p>}
        {page.imageUrl && <img src={page.imageUrl} className="h-auto w-full rounded-xl" alt="출석 선물 목록" />}
        {gifts.length > 0 && <section className="rounded-xl bg-slate-50 p-5">
          <h2 className="flex items-center gap-2 font-semibold"><Gift size={19} aria-hidden />출석 선물</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-6">
            {gifts.map((gift, i) => <li key={i}>{gift}</li>)}
          </ul>
        </section>}
      {complete ? (giftUrl && <a href={giftUrl} target={preview ? "_blank" : undefined} rel="noopener noreferrer" className={action}>선물 받기</a>) : <form className="space-y-5 border-t pt-6" onSubmit={event => {
          event.preventDefault();
          if (preview) return;
          if (!name.trim()) return toast("이름을 입력해 주세요.", { tone: "error" });
          void submit();
        }}>
          <label className="block text-sm font-semibold">이름
            <input required autoComplete="name" maxLength={80} value={name} placeholder="이름을 입력해 주세요"
              className="mt-2 h-12 w-full rounded-xl border px-4 text-base font-normal" onChange={e => setName(e.target.value)} />
          </label>
          <div>
            <label htmlFor="attendance-phone" className="block text-sm font-semibold">전화번호</label>
            <input id="attendance-phone" aria-describedby="attendance-phone-help" required type="tel" autoComplete="tel" inputMode="numeric" pattern="010-[0-9]{4}-[0-9]{4}" title="010-0000-0000 형식으로 입력해 주세요."
              value={phone} placeholder="010-0000-0000" className="mt-2 h-12 w-full rounded-xl border px-4 text-base font-normal"
              onChange={e => setPhone(formatMobile(e.target.value))} />
            <p id="attendance-phone-help" className="mt-1.5 break-keep text-xs leading-5 text-gray-500">※ 전화번호를 잘못 입력하시면 선물을 받으실 수 없어요. 한 번 더 확인해 주세요.</p>
          </div>
          <div className="space-y-2 text-sm">
            <label className="flex items-center gap-2"><input type="checkbox" required className="size-4" checked={consent}
              onChange={e => setConsent(e.target.checked)} />개인정보 수집·이용 동의 (필수)</label>
            <details className="text-slate-600">
              <summary className="cursor-pointer underline">개인정보 제공 동의 내역 보기</summary>
              <p className="my-2 leading-6">비즈업클래스는 출석 확인 및 신청·결제 명단 대조를 위해 이름, 전화번호, 강의명과 출석 시각을 기록합니다. 동의를 거부할 수 있으며, 거부 시 출석 등록이 어렵습니다.</p>
              <a className="underline" target="_blank" rel="noopener noreferrer" href={(preview?.origin ?? "") + "/public/policies/privacy"}>보유 기간 및 개인정보 보호방침</a>
            </details>
          </div>
          <button className={action} disabled={busy || !!preview}>{busy ? "출석 처리 중…" : "출석체크하기"}</button>
        </form>}
    </section>
  </main>;
}
