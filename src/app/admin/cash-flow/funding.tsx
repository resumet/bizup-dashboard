"use client";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { GroupedNumberInput } from "@/components/ui/grouped-number-input";
import { toast } from "@/components/ui/toast";
import {
  loanBalances,
  type CashEvent,
  shift,
} from "@/lib/cash-ledger/daily-flow";
import { saveCashEvent } from "./actions";

const won = (v: number) => v.toLocaleString("ko-KR") + "원";
export function useFunding() {
  const [busy, start] = useTransition();
  function save(item: Parameters<typeof saveCashEvent>[0], after?: () => void) {
    start(async () => {
      try {
        const error = await saveCashEvent(item);
        if (error) return toast(error, { tone: "error" });
        toast(
          item.kind === "removeItem" ||
            item.kind === "removeRecurring" ||
            item.kind === "removeAdvance" ||
            item.kind === "removeLoan"
            ? "삭제했습니다."
            : "저장했습니다.",
        );
        after?.();
      } catch {
        toast("처리 결과를 확인할 수 없습니다. 새로고침 후 확인해 주세요.", {
          tone: "error",
        });
      }
    });
  }
  return { busy, save };
}
export function Funding({
  events,
  today,
}: {
  events: CashEvent[];
  today: string;
}) {
  const { busy, save } = useFunding();
  const loans = loanBalances(events);
  const [expanded, setExpanded] = useState(true);
  const [active, setActive] = useState("");
  const [editing, setEditing] = useState<(typeof loans)[number] | null>(null);
  const [amount, setAmount] = useState("");
  const [party, setParty] = useState("");
  const loan = loans.find((l) => l.id === active);
  const month = today.slice(0, 7);
  const dueMonth =
    today <= month + "-15" ? month : shift(month + "-15", 31).slice(0, 7);
  const total = loans.reduce((s, l) => s + l.remaining, 0);
  const planned = loans.reduce((s, l) => s + l.scheduled, 0);
  function open(id: string) {
    setEditing(null);
    const selected = loans.find((l) => l.id === id);
    setActive(id);
    setAmount(selected ? String(selected.available) : "");
    setParty(selected?.party ?? "");
  }
  return (
    <section className="rounded-2xl border bg-background p-4 text-sm">
      <div className="flex flex-wrap items-center gap-4">
        <h2 className="font-semibold">
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls="loan-details"
            onClick={() => setExpanded(!expanded)}
            className="cursor-pointer py-1"
          >
            <span aria-hidden="true">{expanded ? "▾" : "▸"}</span> 차입금
          </button>
        </h2>
        <span>
          미상환 <b>{won(total)}</b>
        </span>
        <span>
          상환 예정 <b className="bg-yellow-50 px-1">{won(planned)}</b>
        </span>
        <Button
          size="sm"
          disabled={busy}
          className="ml-auto"
          onClick={() => {
            setExpanded(true);
            open("new");
          }}
        >
          차입금 등록
        </Button>
      </div>
      <div id="loan-details" hidden={!expanded}>
        {active && (
          <form
            key={active}
            className="mt-4 flex flex-wrap items-end gap-3 rounded-xl bg-muted/40 p-4"
            onSubmit={(e) => {
              e.preventDefault();
              const date = String(new FormData(e.currentTarget).get("date"));
              const fields = { party, amount: Number(amount) };
              save(
                loan
                  ? {
                      kind: "repayment",
                      loan: loan.id,
                      date: date + "-15",
                      ...fields,
                    }
                  : {
                      kind: "loan",
                      date,
                      name: String(new FormData(e.currentTarget).get("name")),
                      ...fields,
                    },
                () => open(""),
              );
            }}
          >
            {!loan && (
              <label className="space-y-1">
                항목명
                <Input
                  name="name"
                  required
                  maxLength={120}
                  placeholder="예: 1월 광고비"
                />
              </label>
            )}
            <label className="space-y-1">
              {loan ? "상환월 · 15일" : "차입일"}
              <Input
                name="date"
                type={loan ? "month" : "date"}
                required
                defaultValue={loan ? dueMonth : today}
                max={loan ? undefined : today}
                min={loan?.event_date.slice(0, 7)}
              />
            </label>
            <label className="space-y-1">
              {loan ? "상환받는 사람 또는 업체" : "빌려준 사람 또는 업체"}
              <Input
                required
                maxLength={120}
                value={party}
                onChange={(e) => setParty(e.target.value)}
              />
            </label>
            <label className="space-y-1">
              {loan ? "상환액" : "차입액"}
              <GroupedNumberInput
                required
                min={1}
                max={loan?.available ?? 1000000000000}
                value={amount}
                onValueChange={setAmount}
              />
            </label>
            <Button disabled={busy}>
              {loan ? "상환 계획 저장" : "차입 저장"}
            </Button>
            <Button
              variant="outline"
              type="button"
              disabled={busy}
              onClick={() => open("")}
            >
              취소
            </Button>
            <p className="w-full text-xs text-muted-foreground">
              {loan
                ? `${loan.party} 차입금 중 ${won(loan.available)}까지 지정할 수 있습니다. 나눠 갚을 때는 월별로 추가하세요. 실제 이체 후 상환 완료를 눌러 주세요.`
                : "입출금 장부와 별도로 잔액에 반영됩니다. 이미 포함된 차입금은 등록 후 오늘 통장 잔액을 다시 저장하세요."}
            </p>
          </form>
        )}
        {loans.map((l) => (
          <div key={l.id} className="mt-3 border-t pt-3">
            <div className="flex flex-wrap items-center gap-3">
              <b>{l.item_name || "항목명 미입력"}</b>
              <span>차입처 {l.party}</span>
              <span>
                {l.event_date} 차입 {won(l.amount)}
              </span>
              <span>상환 완료 {won(l.paidAmount)}</span>
              <span>잔여 원금 {won(l.remaining)}</span>
              <Button
                className="ml-auto"
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => {
                  open("");
                  setEditing(l);
                }}
              >
                차입금 수정
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="text-red-600"
                disabled={busy}
                onClick={() => {
                  const details = l.records.length
                    ? `\n상환 예정 ${won(l.scheduled)}, 상환 완료 ${won(l.paidAmount)} 기록도 함께 삭제됩니다.`
                    : "";
                  if (
                    !confirm(
                      `${l.event_date} · ${l.item_name || l.party} 차입금 ${won(l.amount)}을 삭제할까요?${details}\n삭제 후에는 복구할 수 없습니다.`,
                    )
                  )
                    return;
                  save(
                    {
                      kind: "removeLoan",
                      id: l.id,
                      revision: l.revision,
                      records: Object.fromEntries(
                        l.records.map((r) => [r.id, r.paid]),
                      ),
                    },
                    () => {
                      if (active === l.id) open("");
                      if (editing?.id === l.id) setEditing(null);
                    },
                  );
                }}
              >
                차입금 삭제
              </Button>
              {l.available > 0 && (
                <Button
                  disabled={busy}
                  variant="outline"
                  size="sm"
                  onClick={() => open(l.id)}
                >
                  15일 상환 계획
                </Button>
              )}
            </div>
            {editing?.id === l.id && (
              <form
                key={editing.id}
                className="mt-3 flex flex-wrap items-end gap-3 rounded-xl bg-muted/40 p-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  const form = new FormData(e.currentTarget);
                  save(
                    {
                      kind: "editLoan",
                      id: editing.id,
                      revision: editing.revision,
                      party: String(form.get("party")),
                      name: String(form.get("name")),
                      date: String(form.get("date")),
                      amount: Number(form.get("amount")),
                    },
                    () => setEditing(null),
                  );
                }}
              >
                <label className="space-y-1">
                  항목명
                  <Input
                    name="name"
                    required
                    maxLength={120}
                    defaultValue={editing.item_name}
                  />
                </label>
                <label className="space-y-1">
                  차입일
                  <Input
                    name="date"
                    type="date"
                    required
                    defaultValue={editing.event_date}
                    max={
                      l.firstRepayment && l.firstRepayment < today
                        ? l.firstRepayment
                        : today
                    }
                  />
                </label>
                <label className="space-y-1">
                  빌려준 사람 또는 업체
                  <Input
                    name="party"
                    required
                    maxLength={120}
                    defaultValue={editing.party}
                  />
                </label>
                <label className="space-y-1">
                  차입액
                  <GroupedNumberInput
                    name="amount"
                    required
                    min={l.minimumPrincipal}
                    max={1000000000000}
                    defaultValue={editing.amount}
                  />
                </label>
                <Button disabled={busy}>수정 저장</Button>
                <Button
                  disabled={busy}
                  type="button"
                  variant="outline"
                  onClick={() => setEditing(null)}
                >
                  취소
                </Button>
                {l.firstRepayment && (
                  <p className="w-full text-xs text-muted-foreground">
                    첫 상환일은 {l.firstRepayment}입니다. 상환 완료액과 예정액을
                    합한 {won(l.minimumPrincipal)} 이상으로 수정할 수 있습니다.
                    기존 상환 대상자는 유지됩니다.
                  </p>
                )}
              </form>
            )}
            {l.records.map((r) => (
              <div
                className="mt-2 flex flex-wrap items-center gap-3 pl-3"
                key={r.id}
              >
                <span>
                  {r.event_date} → {r.party}
                </span>
                <b className={r.paid ? "" : "bg-yellow-50 px-1"}>
                  {won(r.amount)}
                </b>
                <span
                  className={
                    r.paid
                      ? "text-emerald-700"
                      : r.event_date <= today
                        ? "text-red-700"
                        : "text-muted-foreground"
                  }
                >
                  {r.paid
                    ? "상환 완료"
                    : r.event_date <= today
                      ? "상환 확인 필요"
                      : "상환 예정"}
                </span>
                {!r.paid && (
                  <div className="ml-auto flex gap-2">
                    {r.event_date <= today && (
                      <Button
                        size="sm"
                        disabled={busy}
                        onClick={() => {
                          if (
                            confirm(
                              `${r.party}에게 ${won(r.amount)}을 이체하셨나요? 완료로 기록하면 잔액에 반영됩니다.`,
                            )
                          )
                            save({ kind: "complete", id: r.id });
                        }}
                      >
                        상환 완료
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={busy}
                      onClick={() => {
                        if (confirm("이 상환 계획을 취소할까요?"))
                          save({ kind: "cancel", id: r.id }, () => open(""));
                      }}
                    >
                      계획 취소
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}
