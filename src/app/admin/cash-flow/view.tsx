"use client";
import Link from "next/link";
import { useState } from "react";
import { ItemDialog } from "./day-items";
import type { FlowItem } from "@/lib/cash-ledger/daily-flow";
import { AdCard } from "./ad-card";
import { RecurringExpenses } from "./recurring-expenses";
import { Funding, useFunding } from "./funding";
import { ChevronLeft, ChevronRight, ArrowUpRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { GroupedNumberInput } from "@/components/ui/grouped-number-input";
import { forecast, monthPath, shift } from "@/lib/cash-ledger/daily-flow";
import type { loadDailyFlow } from "@/lib/cash-ledger/daily-flow-server";

const fmt = (v: number | null | undefined) =>
  v == null ? "—" : v.toLocaleString("ko-KR");
const won = (v: number | null | undefined) => (v == null ? "—" : fmt(v) + "원");
const cell = (v: number) => (v ? fmt(v) : "—");
const href = (m: string) => "/admin/cash-flow?month=" + m;
type Props = Awaited<ReturnType<typeof loadDailyFlow>> & { max: string };

export function FlowView({
  today,
  through,
  month,
  currentBalance,
  recurringExpenses,
  cashEvents,
  cardRecords,
  lastEntry,
  rows,
  max,
}: Props) {
  const [raw, setRaw] = useState("");
  const [selected, setSelected] = useState<{
    day: string;
    category: FlowItem["kind"];
  } | null>(null);
  const selectedRow = rows.find((r) => r.day === selected?.day);
  const { save, busy } = useFunding();
  const snapshot = cashEvents.filter((e) => e.kind === "balance").at(-1);
  const pending = cashEvents
    .filter((e) => e.kind === "repayment" && !e.paid && e.event_date <= today)
    .reduce((s, e) => s + e.amount, 0);
  const override = raw !== "" && Number.isSafeInteger(Number(raw));
  const balance = override ? Number(raw) : currentBalance;
  const { balances, required, incomplete } = forecast(
    rows,
    today,
    through,
    balance,
    pending,
  );
  const margin = balance == null ? null : balance - required;
  const due = rows.find((r) => r.day === through)!.due!;
  const visible = rows.filter((row) => row.day.startsWith(month));
  const prev = shift(month + "-01", -1).slice(0, 7);
  const next = shift(visible[visible.length - 1].day, 1).slice(0, 7);
  const sum = (
    key:
      | "income"
      | "payout"
      | "borrowed"
      | "repaid"
      | "meals"
      | "dinner"
      | "trip"
      | "google"
      | "meta"
      | "personal"
      | "ownerAdvance"
      | "cardOutstanding"
      | "bankAd"
      | "extra"
      | "calls"
      | "rent"
      | "recurring"
      | "net",
  ) => visible.reduce((s, r) => s + r[key], 0);
  return (
    <main className="w-full min-w-0 max-w-none space-y-5 px-2 py-4 tabular-nums lg:px-3 lg:py-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">일별 자금 흐름</h1>
        <div className="flex gap-2">
          <Button variant="outline" asChild>
            <Link href="/services/cash-ledger">입출금 장부</Link>
          </Button>
          <Button asChild>
            <Link prefetch={false} href={monthPath + "?month=" + month}>
              월별 통합정산 <ArrowUpRight />
            </Link>
          </Button>
        </div>
      </header>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4 [&>section]:space-y-2 [&>section]:rounded-2xl [&>section]:border [&>section]:p-5 [&_h2]:text-sm [&_h2]:font-semibold [&_strong]:block [&_strong]:text-2xl [&_p]:text-xs">
        <section>
          <h2>
            현재 잔액 ·{" "}
            {override ? "입력 중" : snapshot ? "통장 기준" : "장부 기준"}
          </h2>
          <strong>{won(balance)}</strong>
          <p className="text-muted-foreground">
            {snapshot
              ? "기준 잔액 " +
                snapshot.event_date +
                " · " +
                won(snapshot.amount)
              : "장부 최종 기록 " + (lastEntry ?? "없음")}{" "}
            · 은행 미연동
          </p>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (
                override &&
                confirm(
                  today +
                    " 통장 잔액을 " +
                    won(Number(raw)) +
                    "으로 설정할까요? 오늘까지의 입출금을 포함한 금액을 입력해 주세요.",
                )
              )
                save({ kind: "balance", amount: Number(raw) }, () =>
                  setRaw(""),
                );
            }}
          >
            <GroupedNumberInput
              required
              aria-label="현재 잔액 직접 입력"
              value={raw}
              onValueChange={setRaw}
              placeholder="오늘 통장 잔액"
              className="h-8 min-w-0 text-sm"
            />
            <Button size="sm" disabled={!override || busy}>
              잔액 저장
            </Button>
          </form>
        </section>
        <section>
          <h2>다음 달 강사료 · {through}</h2>
          <strong className={due.payoutEstimated ? "bg-yellow-50" : ""}>
            {won(due.payout)}
          </strong>
          <p className="text-muted-foreground">
            미지급 기준{due.payoutEstimated ? " · 예상 포함" : ""}
            {due.missing ? " · 미산정 " + fmt(due.missing) + "건 제외" : ""}
          </p>
          <Link
            prefetch={false}
            className="inline-flex items-center gap-1 text-sm text-blue-700 hover:underline"
            href={monthPath + "?month=" + through.slice(0, 7)}
          >
            노바 입금{" "}
            <span className={due.incomeEstimated ? "bg-yellow-50" : ""}>
              {won(due.income)}
            </span>{" "}
            <ArrowUpRight className="size-4" />
          </Link>
        </section>
        <section className="bg-slate-900 text-white">
          <h2>{through}까지 최소 필요 잔액</h2>
          <strong>
            <span className="rounded bg-yellow-50 px-1 text-slate-900">
              {won(required)}
            </span>
          </strong>
          <p className="text-slate-300">
            내일부터 15일까지 일별 누적 부족액의 최댓값
          </p>
          <p className="text-slate-300">당일 노바 입금 후 강사료 지급 가정</p>
        </section>
        <section>
          <h2>
            {margin != null && margin < 0
              ? "추가로 필요한 금액"
              : "필요 잔액 제외 후 여유금"}
          </h2>
          <strong
            className={
              margin != null && margin < 0
                ? "bg-yellow-50 text-red-600"
                : "bg-yellow-50 text-emerald-700"
            }
          >
            {won(margin == null ? null : Math.abs(margin))}
          </strong>
          <p>
            다음 달 15일 예상 잔액{" "}
            <span className="bg-yellow-50">{won(balances.get(through))}</span>
          </p>
          <Link
            className="inline-block text-sm text-blue-700 hover:underline"
            href={href(through.slice(0, 7))}
            prefetch={false}
          >
            다음 달 흐름 보기 →
          </Link>
        </section>
      </div>
      <AdCard
        records={cardRecords}
        current={rows.find((r) => r.day === today)!}
      />
      <Funding events={cashEvents} today={today} />
      <RecurringExpenses
        rules={recurringExpenses}
        today={today}
        month={month}
        total={sum("recurring")}
      />
      {pending > 0 && (
        <p className="text-sm text-amber-800">
          오늘까지 상환 확인이 필요한 {won(pending)}을 필요 잔액에 포함했습니다.
        </p>
      )}
      {incomplete && (
        <p
          role="status"
          className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900"
        >
          정산 미산정 항목이 있어 필요 잔액과 여유금은 확인된 금액만 반영한
          잠정치입니다.
        </p>
      )}
      <section className="overflow-hidden rounded-2xl border bg-background">
        <div className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex items-center gap-2">
            {month > "2000-01" && (
              <Button asChild size="icon" variant="outline">
                <Link prefetch={false} aria-label="이전 달" href={href(prev)}>
                  <ChevronLeft />
                </Link>
              </Button>
            )}
            <h2 className="px-2 font-bold">{month.replace("-", "년 ")}월</h2>
            {month < max && (
              <Button asChild size="icon" variant="outline">
                <Link prefetch={false} aria-label="다음 달" href={href(next)}>
                  <ChevronRight />
                </Link>
              </Button>
            )}
            <Button size="sm" variant="outline" asChild>
              <Link prefetch={false} href={href(today.slice(0, 7))}>
                이번 달
              </Link>
            </Button>
          </div>
          <span className="text-xs text-muted-foreground">
            <span className="bg-yellow-50 px-2 py-1">예상 금액</span> · 단위 원
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full whitespace-nowrap text-right text-sm [&_td]:px-2 [&_td]:py-3 [&_th]:px-2 [&_th]:py-3 [&_tr>:first-child]:sticky [&_tr>:first-child]:left-0 [&_tr>:first-child]:bg-slate-100 [&_tr>:first-child]:text-slate-900">
            <thead className="sticky top-0 z-10 bg-slate-100 text-slate-700">
              <tr>
                <th className="text-left">날짜</th>
                <th>노바 입금</th>
                <th>강사료</th>
                <th>차입</th>
                <th>상환</th>
                <th>구글 광고비</th>
                <th>메타 광고비</th>
                <th>카드 사용</th>
                <th>대표 선정산</th>
                <th>미정산 잔액</th>
                <th>통장 광고비</th>
                <th>콜세일즈</th>
                <th>임대료</th>
                <th>정기 지출</th>
                <th>추가 지출</th>
                <th>점심·커피</th>
                <th>저녁</th>
                <th>출장비</th>
                <th>예상 순증감</th>
                <th>장부 순증감</th>
                <th>일말 잔액</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((r) => {
                const end =
                  r.day === today
                    ? balance
                    : r.day < today
                      ? r.booked
                      : balances.get(r.day);
                return (
                  <tr
                    className={
                      "border-t align-top hover:bg-slate-50 " +
                      (r.day === today
                        ? "ring-1 ring-inset ring-blue-300"
                        : r.due
                          ? "bg-blue-50"
                          : "")
                    }
                    key={r.day}
                  >
                    <td className="text-left font-medium">
                      <button
                        className="cursor-pointer underline underline-offset-4"
                        title="예상 지출 입력"
                        onClick={() =>
                          setSelected({ day: r.day, category: "expense" })
                        }
                      >
                        {r.day.slice(5).replace("-", "/")} (
                        {"일월화수목금토"[r.weekday]})
                      </button>{" "}
                      {r.day === today ? "오늘" : ""}
                      {r.due && (
                        <Link
                          prefetch={false}
                          href={monthPath + "?month=" + month}
                          className="ml-2 text-xs text-blue-700 underline"
                        >
                          정산
                        </Link>
                      )}
                    </td>
                    <td
                      className={
                        r.due?.incomeEstimated
                          ? "text-blue-700 bg-yellow-50"
                          : "text-blue-700"
                      }
                    >
                      {r.due ? fmt(r.due.income) : "—"}
                    </td>
                    <td
                      className={r.due?.payoutEstimated ? "bg-yellow-50" : ""}
                    >
                      {r.due ? fmt(r.payout) : "—"}
                      {r.unknown && (
                        <div className="text-xs text-amber-700">
                          일부 미산정
                        </div>
                      )}
                    </td>
                    <td>{cell(r.borrowed)}</td>
                    <td className={r.planned ? "bg-yellow-50" : ""}>
                      {cell(r.repaid)}
                    </td>
                    {(["google", "meta"] as const).map((category) => {
                      return (
                        <td
                          key={category}
                          className={
                            r.ads.some((a) => a.estimated) ? "bg-yellow-50" : ""
                          }
                        >
                          {r.ads.length ? (
                            <button
                              className="cursor-pointer text-right underline decoration-dotted underline-offset-4"
                              title="강의별 광고비 확인"
                              onClick={() =>
                                setSelected({ day: r.day, category })
                              }
                            >
                              {r.ads.some((a) => a.known)
                                ? fmt(r[category])
                                : "미집계"}
                            </button>
                          ) : (
                            "—"
                          )}
                        </td>
                      );
                    })}
                    <td
                      className={
                        r.cardActive && r.ads.some((a) => a.estimated)
                          ? "text-violet-700 bg-yellow-50"
                          : "text-violet-700"
                      }
                    >
                      {cell(r.personal)}
                    </td>
                    <td
                      className={
                        r.day > today && r.ownerAdvance ? "bg-yellow-50" : ""
                      }
                    >
                      {cell(r.ownerAdvance)}
                    </td>
                    <td className={r.cardEstimate ? "bg-yellow-50" : ""}>
                      {r.cardActive || r.ownerTotal > 0
                        ? r.cardOutstanding < 0
                          ? "선입금 " + fmt(-r.cardOutstanding)
                          : fmt(r.cardOutstanding)
                        : "—"}
                    </td>
                    <td
                      className={
                        r.ads.some((a) => a.estimated) ? "bg-yellow-50" : ""
                      }
                    >
                      {r.ads.length && !r.cardActive ? fmt(r.bankAd) : "—"}
                    </td>
                    {(["calls", "rent", "recurring"] as const).map((key) => {
                      const details = r.automatic.filter((a) => a.kind === key);
                      return (
                        <td
                          key={key}
                          className={details.length ? "bg-yellow-50" : ""}
                        >
                          {details.length ? (
                            <details>
                              <summary className="cursor-pointer">
                                {r[key] ? fmt(r[key]) : "미산정"}
                              </summary>
                              {details.map((a, i) => (
                                <p
                                  className="mt-2 max-w-48 whitespace-normal text-xs"
                                  key={i}
                                >
                                  {a.name} · {a.note} · {won(a.amount)}
                                </p>
                              ))}
                            </details>
                          ) : (
                            "—"
                          )}
                        </td>
                      );
                    })}
                    <td className={r.extra ? "bg-yellow-50" : ""}>
                      <button
                        className="cursor-pointer text-blue-700"
                        onClick={() =>
                          setSelected({ day: r.day, category: "expense" })
                        }
                      >
                        {r.extra ? fmt(r.extra) : "+ 입력"}
                      </button>
                    </td>
                    <td className={r.meals ? "bg-yellow-50" : ""}>
                      {cell(r.meals)}
                    </td>
                    <td className={r.dinner ? "bg-yellow-50" : ""}>
                      {cell(r.dinner)}
                    </td>
                    <td className={r.trip ? "bg-yellow-50" : ""}>
                      {cell(r.trip)}
                    </td>
                    <td
                      className={
                        r.net < 0
                          ? "bg-yellow-50 text-red-600"
                          : "bg-yellow-50 text-blue-700"
                      }
                    >
                      {fmt(r.net)}
                    </td>
                    <td>
                      {r.actual ? fmt(r.actual.income - r.actual.expense) : "—"}
                    </td>
                    <td
                      className={
                        "font-semibold " +
                        (r.day > today ? "bg-yellow-50 " : "") +
                        (end != null && end < 0 ? "text-red-600" : "")
                      }
                    >
                      {fmt(end)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot className="sticky bottom-0 bg-slate-100 font-bold text-slate-900">
              <tr>
                <td className="text-left">월 합계</td>
                {(
                  [
                    "income",
                    "payout",
                    "borrowed",
                    "repaid",
                    "google",
                    "meta",
                    "personal",
                    "ownerAdvance",
                    "cardOutstanding",
                    "bankAd",
                    "calls",
                    "rent",
                    "recurring",
                    "extra",
                    "meals",
                    "dinner",
                    "trip",
                    "net",
                  ] as const
                ).map((k) => (
                  <td
                    key={k}
                    className={
                      visible.some((r) =>
                        k === "ownerAdvance"
                          ? r.day > today && r.ownerAdvance > 0
                          : k === "cardOutstanding"
                            ? !!r.cardEstimate
                            : k === "google" ||
                                k === "meta" ||
                                k === "bankAd" ||
                                k === "personal"
                              ? r.ads.some((a) => a.estimated)
                              : k === "repaid"
                                ? r.planned
                                : k === "income" || k === "payout"
                                  ? k === "income"
                                    ? r.due?.incomeEstimated
                                    : r.due?.payoutEstimated
                                  : k !== "borrowed" && r[k] !== 0,
                      )
                        ? "bg-yellow-50"
                        : ""
                    }
                  >
                    {k === "cardOutstanding"
                      ? visible.at(-1)?.cardActive || visible.at(-1)?.ownerTotal
                        ? fmt(visible.at(-1)?.cardOutstanding)
                        : "—"
                      : k === "income" &&
                          visible.some((r) => r.due?.income === null)
                        ? "—"
                        : fmt(sum(k))}
                  </td>
                ))}
                <td colSpan={2} />
              </tr>
            </tfoot>
          </table>
        </div>
      </section>
      {selected && selectedRow && (
        <ItemDialog
          row={selectedRow}
          category={selected.category}
          close={() => setSelected(null)}
        />
      )}
      <div className="space-y-1 text-sm leading-6 text-muted-foreground">
        <p>
          날짜를 누르면 추가 지출을 입력할 수 있습니다. 콜세일즈는 웨비나 전날에
          등록 비용을 우선 적용하고, 없으면 현재 명단의 유효 전화번호 수로
          계산합니다. 월세는 최근 장부의 납부일과 금액을 매월 반복하고 일회성
          임대료는 해당 월에만 표시합니다.
        </p>
        <p>
          광고비 금액을 누르면 강의별 내역이 열립니다. 오늘 집행액이 없으면
          오늘부터, 등록되면 내일부터 남은 예산을 광고 종료일(미설정 시
          웨비나일)까지 균등 배분합니다. 구글·메타 비율은 강의별 누적 집행
          비율이며, 실적이 없으면 절반씩 나눕니다. 카드 결제 시작일부터 통장
          지출에는 대표에게 입금한 선정산액만 반영합니다. 노란색 미정산 잔액에는
          예상 광고비도 포함됩니다.
        </p>
        <p>
          주말·공휴일을 제외한 점심과 커피는 하루 100,000원, 웨비나 저녁과
          출장비는 각각 해당일에 50,000원입니다. 팀 일정의 출장·외근 제목 및
          유형과 출장보고서 기간을 합쳐 하루 한 번 계산합니다.
        </p>
        <p>
          현재 잔액은 오늘 마감 기준입니다. 통장 잔액 저장 후 새로 기록한
          입출금과 차입·상환 완료분을 더하거나 뺍니다. 차입·상환은 장부에 중복
          등록하지 마세요. 오늘까지의 예상 순증감은 장부에 중복 반영하지
          않습니다. 이후 잔액에는 표의 항목만 반영하며 미산정 금액은 제외합니다.
        </p>
      </div>
    </main>
  );
}
