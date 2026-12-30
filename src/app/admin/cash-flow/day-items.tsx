"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { GroupedNumberInput } from "@/components/ui/grouped-number-input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import type { DailyRow, FlowItem } from "@/lib/cash-ledger/daily-flow";
import { useFunding } from "./funding";

const won = (n: number) => n.toLocaleString("ko-KR") + "원";
const labels = { google: "구글", meta: "메타", expense: "예상 지출" };
type Category = FlowItem["kind"];
export function ItemDialog({
  row,
  category,
  close,
}: {
  row: DailyRow;
  category: Category;
  close: () => void;
}) {
  const expense = category === "expense";
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {row.day} · {labels[category]}
            {expense ? "" : " 광고비"}
          </DialogTitle>
          <DialogDescription>
            {expense
              ? "자동으로 계산된 항목 외에 추가로 지출할 비용을 입력하세요."
              : "개인카드 납부액은 해당 강의와 매체의 당일 광고비 한도에서만 통장 지출 예상액에서 제외합니다. 회사 결제로 되돌리려면 해당 내역을 삭제하세요."}
          </DialogDescription>
        </DialogHeader>
        {expense ? (
          <ItemForm
            day={row.day}
            category="expense"
            records={row.expenses}
            courseId={null}
          />
        ) : (
          row.ads.map((ad) => {
            const records = ad.cards.filter((c) => c.kind === category);
            const amount = ad[category],
              paid = ad[category === "google" ? "googleCard" : "metaCard"];
            return (
              <section
                className="space-y-3 rounded-xl border p-4"
                key={ad.courseId}
              >
                <h3 className="font-semibold">{ad.name}</h3>
                <div className="flex flex-wrap gap-3 text-sm">
                  <span className={ad.estimated ? "bg-yellow-50" : ""}>
                    광고비 {ad.known ? won(amount) : "미집계"}
                  </span>
                  <span>개인카드 {won(paid)}</span>
                  <b>통장 지출 {won(Math.max(0, amount - paid))}</b>
                </div>
                {paid > amount && (
                  <p className="text-xs text-amber-800">
                    광고비 초과분 {won(paid - amount)}은 다른 지출에서 차감하지
                    않습니다.
                  </p>
                )}
                <ItemForm
                  day={row.day}
                  category={category}
                  records={records}
                  courseId={ad.courseId}
                  remaining={Math.max(0, amount - paid)}
                />
              </section>
            );
          })
        )}
      </DialogContent>
    </Dialog>
  );
}

function ItemForm({
  day,
  category,
  records,
  courseId,
  remaining,
}: {
  day: string;
  category: Category;
  records: FlowItem[];
  courseId: string | null;
  remaining?: number;
}) {
  const { save, busy } = useFunding();
  const [editing, setEditing] = useState<FlowItem | null>(null);
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const expense = category === "expense";
  function edit(item: FlowItem | null) {
    setEditing(item);
    setName(item?.item_name ?? "");
    setAmount(item ? String(item.amount) : "");
  }
  return (
    <div className="space-y-3 text-sm">
      {records.map((item) => (
        <div
          className="flex flex-wrap items-center gap-2 border-b pb-2"
          key={item.id}
        >
          <span className="min-w-0 flex-1 break-all">
            {item.item_name || "개인카드"}
          </span>
          <b>{won(item.amount)}</b>
          <Button
            disabled={busy}
            variant="outline"
            size="sm"
            onClick={() => edit(item)}
          >
            수정
          </Button>
          <Button
            disabled={busy}
            size="sm"
            variant="ghost"
            onClick={() => {
              if (confirm(won(item.amount) + " 내역을 삭제할까요?"))
                save(
                  { kind: "removeItem", id: item.id, revision: item.revision },
                  () => edit(null),
                );
            }}
          >
            삭제
          </Button>
        </div>
      ))}
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          save(
            {
              kind: "saveItem",
              category,
              courseId,
              name,
              amount: Number(amount),
              date: day,
              existing: editing
                ? { id: editing.id, revision: editing.revision }
                : undefined,
            },
            () => edit(null),
          );
        }}
      >
        <label className="min-w-36 flex-1 space-y-1">
          {expense ? "항목명" : "메모 (선택)"}
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            required={expense}
            maxLength={120}
            placeholder={expense ? "예: 소모품 구입" : "예: 개인카드 1차"}
          />
        </label>
        <label className="min-w-36 flex-1 space-y-1">
          {expense ? "예상 지출액" : "개인카드 납부액"}
          <GroupedNumberInput
            required
            value={amount}
            onValueChange={setAmount}
            min={1}
            max={1000000000000}
            placeholder="금액 (원)"
          />
        </label>
        {!expense && !!remaining && !editing && (
          <Button
            type="button"
            variant="outline"
            onClick={() => setAmount(String(remaining))}
          >
            잔액 전부
          </Button>
        )}
        {editing && (
          <Button variant="ghost" type="button" onClick={() => edit(null)}>
            취소
          </Button>
        )}
        <Button disabled={busy}>
          {editing ? "수정 저장" : expense ? "지출 추가" : "카드 납부 추가"}
        </Button>
      </form>
    </div>
  );
}
