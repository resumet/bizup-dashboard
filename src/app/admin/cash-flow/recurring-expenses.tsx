"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { GroupedNumberInput } from "@/components/ui/grouped-number-input";
import {
  frequencies,
  frequencyLabels,
  type RecurringExpense,
} from "@/lib/cash-ledger/daily-flow";
import { useFunding } from "./funding";

const won = (n: number) => n.toLocaleString("ko-KR") + "원";
function cycle(rule: RecurringExpense) {
  const d = new Date(rule.start_date);
  const label = frequencyLabels[rule.frequency];
  if (rule.frequency === "weekly")
    return label + " " + "일월화수목금토"[d.getUTCDay()] + "요일";
  if (rule.frequency === "monthly") return label + " " + d.getUTCDate() + "일";
  if (rule.frequency === "yearly")
    return label + " " + (d.getUTCMonth() + 1) + "월 " + d.getUTCDate() + "일";
  return label;
}
export function RecurringExpenses({
  rules,
  today,
  month,
  total,
}: {
  rules: RecurringExpense[];
  today: string;
  month: string;
  total: number;
}) {
  const { save, busy } = useFunding();
  const [expanded, setExpanded] = useState(true);
  const [editing, setEditing] = useState<RecurringExpense | "new" | null>(null);
  const [amount, setAmount] = useState("");
  const [start, setStart] = useState(today);
  const [frequency, setFrequency] =
    useState<RecurringExpense["frequency"]>("monthly");
  function edit(rule: RecurringExpense | null) {
    setExpanded(true);
    setEditing(rule ?? "new");
    setAmount(rule ? String(rule.amount) : "");
    setStart(rule?.start_date ?? today);
    setFrequency(rule?.frequency ?? "monthly");
  }
  const current = editing === "new" ? null : editing;
  return (
    <section className="rounded-2xl border bg-background p-4 text-sm">
      <div className="flex flex-wrap items-center gap-4">
        <h2 className="font-semibold">
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls="recurring-list"
            onClick={() => setExpanded(!expanded)}
            className="cursor-pointer py-1"
          >
            {expanded ? "▾" : "▸"} 정기 지출
          </button>
        </h2>
        <span>
          {month} 합계 <b>{won(total)}</b>
        </span>
        <Button
          size="sm"
          className="ml-auto"
          disabled={busy}
          onClick={() => edit(null)}
        >
          정기 지출 등록
        </Button>
      </div>
      <div id="recurring-list" hidden={!expanded}>
        {editing && (
          <form
            key={current?.id ?? "new"}
            className="mt-3 flex flex-wrap items-end gap-3 rounded-xl bg-muted/40 p-4"
            onSubmit={(e) => {
              e.preventDefault();
              const form = new FormData(e.currentTarget);
              save(
                {
                  kind: "saveRecurring",
                  name: String(form.get("name")),
                  frequency,
                  start,
                  end: String(form.get("end") || "") || null,
                  amount: Number(amount),
                  existing: current
                    ? { id: current.id, revision: current.revision }
                    : undefined,
                },
                () => setEditing(null),
              );
            }}
          >
            <label className="min-w-40 flex-1 space-y-1">
              항목명
              <Input
                required
                name="name"
                maxLength={120}
                defaultValue={current?.item_name}
                placeholder="예: 서버 이용료"
              />
            </label>
            <label className="space-y-1">
              회당 금액(원)
              <GroupedNumberInput
                required
                min={1}
                max={1000000000000}
                value={amount}
                onValueChange={setAmount}
              />
            </label>
            <label>
              반복 주기
              <select
                className="mt-1 block h-10 rounded-lg border bg-background px-3"
                value={frequency}
                onChange={(e) =>
                  setFrequency(e.target.value as RecurringExpense["frequency"])
                }
              >
                {frequencies.map((f) => (
                  <option value={f} key={f}>
                    {frequencyLabels[f]}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              시작일
              <Input
                type="date"
                required
                value={start}
                onChange={(e) => setStart(e.target.value)}
              />
            </label>
            <label className="space-y-1">
              종료일 (선택)
              <Input
                type="date"
                name="end"
                min={start}
                defaultValue={current?.end_date ?? ""}
              />
            </label>
            <Button disabled={busy}>{current ? "수정 저장" : "등록"}</Button>
            <Button
              disabled={busy}
              type="button"
              variant="outline"
              onClick={() => setEditing(null)}
            >
              취소
            </Button>
            <p className="w-full text-xs text-muted-foreground">
              {frequency === "month_end"
                ? "시작일이 속한 달부터 매월 말일에 계산합니다."
                : "시작일을 기준으로 반복하며 해당 날짜가 없는 달은 말일에 계산합니다."}{" "}
              종료일을 비우면 계속 반복합니다.{" "}
              {current && "수정하면 이전 예상 지출도 다시 계산합니다."}
            </p>
          </form>
        )}
        {rules.map((r) => (
          <div
            key={r.id}
            className="mt-3 flex flex-wrap items-center gap-3 border-t pt-3"
          >
            <b className="break-all">{r.item_name}</b>
            <span>{cycle(r)}</span>
            <span className="text-muted-foreground">
              {r.start_date} ~ {r.end_date ?? "계속"}
            </span>
            {r.end_date && r.end_date < today ? (
              <span>종료</span>
            ) : r.start_date > today ? (
              <span>시작 예정</span>
            ) : null}
            <b className="ml-auto">{won(r.amount)}</b>
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => edit(r)}
            >
              수정
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="text-red-600"
              disabled={busy}
              onClick={() => {
                if (
                  confirm(
                    r.item_name +
                      " 정기 지출을 삭제할까요? 과거와 미래의 예상 지출에서 모두 제외됩니다. 이전 내역을 유지하려면 종료일을 지정하세요.",
                  )
                )
                  save(
                    { kind: "removeRecurring", id: r.id, revision: r.revision },
                    () => {
                      if (current?.id === r.id) setEditing(null);
                    },
                  );
              }}
            >
              삭제
            </Button>
          </div>
        ))}
      </div>
    </section>
  );
}
