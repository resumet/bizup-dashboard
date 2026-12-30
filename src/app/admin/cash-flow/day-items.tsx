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
type Category = "google" | "meta" | "expense";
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
              : "강의별 광고비입니다. 카드 결제 시작일부터 모든 강의에 같은 기준이 적용됩니다."}
          </DialogDescription>
        </DialogHeader>
        {expense ? (
          <ItemForm day={row.day} records={row.expenses} />
        ) : (
          row.ads.map((ad) => (
            <div
              key={ad.courseId}
              className="flex justify-between gap-3 border-b pb-3 text-sm"
            >
              <span>{ad.name}</span>
              <b
                className={
                  ad.estimated
                    ? "whitespace-nowrap bg-yellow-50"
                    : "whitespace-nowrap"
                }
              >
                {ad.known ? won(ad[category]) : "미집계"}
              </b>
            </div>
          ))
        )}
      </DialogContent>
    </Dialog>
  );
}

function ItemForm({ day, records }: { day: string; records: FlowItem[] }) {
  const { save, busy } = useFunding();
  const [editing, setEditing] = useState<FlowItem | null>(null);
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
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
          <span className="min-w-0 flex-1 break-all">{item.item_name}</span>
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
              category: "expense",
              courseId: null,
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
          항목명
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            maxLength={120}
            placeholder="예: 소모품 구입"
          />
        </label>
        <label className="min-w-36 flex-1 space-y-1">
          예상 지출액
          <GroupedNumberInput
            required
            value={amount}
            onValueChange={setAmount}
            min={1}
            max={1000000000000}
            placeholder="금액 (원)"
          />
        </label>
        {editing && (
          <Button variant="ghost" type="button" onClick={() => edit(null)}>
            취소
          </Button>
        )}
        <Button disabled={busy}>{editing ? "수정 저장" : "지출 추가"}</Button>
      </form>
    </div>
  );
}
