"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { GroupedNumberInput } from "@/components/ui/grouped-number-input";
import type { CardRecord, DailyRow } from "@/lib/cash-ledger/daily-flow";
import { useFunding } from "./funding";

const won = (n: number) => n.toLocaleString("ko-KR") + "원";
const version = (r: CardRecord) => ({ id: r.id, revision: r.revision });

export function AdCard({
  records,
  current,
}: {
  records: CardRecord[];
  current: DailyRow;
}) {
  const setting = records.find((r) => r.kind === "start");
  const transfers = records.filter((r) => r.kind === "advance");
  const today = current.day;
  const outstanding = current.cardActual - current.ownerTotal;
  const { busy, save } = useFunding();
  const [editing, setEditing] = useState<CardRecord | null>(null);
  const [amount, setAmount] = useState("");
  function edit(r: CardRecord | null) {
    setEditing(r);
    setAmount(r ? String(r.amount) : "");
  }
  return (
    <section className="space-y-4 rounded-2xl border bg-background p-5 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold">광고비 카드 결제</h2>
        <form
          key={setting?.revision ?? 0}
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const date = String(new FormData(e.currentTarget).get("date"));
            if (
              setting &&
              date !== setting.event_date &&
              !confirm(
                "시작일을 변경하면 해당 날짜부터 모든 강의의 광고비를 다시 집계합니다. 변경할까요?",
              )
            )
              return;
            save({
              kind: "cardStart",
              date,
              existing: setting ? version(setting) : undefined,
            });
          }}
        >
          <label htmlFor="card-start">결제 시작일</label>
          <Input
            type="date"
            className="w-auto"
            name="date"
            id="card-start"
            required
            defaultValue={setting?.event_date}
          />
          <Button disabled={busy} variant="outline">
            {setting ? "시작일 변경" : "시작일 저장"}
          </Button>
        </form>
      </div>
      {!setting ? (
        <p className="text-muted-foreground">
          시작일을 지정하면 그날부터 모든 강의의 구글·메타 광고비가 대표 카드
          사용액으로 누적됩니다.
        </p>
      ) : (
        <>
          <div className="grid gap-3 rounded-xl bg-muted/40 p-4 sm:grid-cols-3 [&_b]:mt-1 [&_b]:block [&_b]:text-xl">
            <div>
              카드 사용액 · 오늘까지 집행 실적<b>{won(current.cardActual)}</b>
            </div>
            <div>
              대표에게 입금한 선정산액<b>{won(current.ownerTotal)}</b>
            </div>
            <div className="text-blue-700">
              {outstanding < 0 ? "초과 입금 잔액" : "대표에게 남은 정산액"}
              <b>{won(Math.abs(outstanding))}</b>
            </div>
          </div>
          <form
            key={editing?.id ?? "new"}
            className="flex flex-wrap items-end gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              const date = String(new FormData(e.currentTarget).get("date"));
              save(
                {
                  kind: "ownerAdvance",
                  date,
                  amount: Number(amount),
                  existing: editing ? version(editing) : undefined,
                },
                () => edit(null),
              );
            }}
          >
            <label className="space-y-1">
              대표 입금일
              <Input
                required
                name="date"
                type="date"
                defaultValue={editing?.event_date ?? today}
              />
            </label>
            <label className="space-y-1">
              선정산 금액
              <GroupedNumberInput
                required
                value={amount}
                onValueChange={setAmount}
                min={1}
                max={1000000000000}
                placeholder="입금액 (원)"
              />
            </label>
            <Button disabled={busy}>
              {editing ? "수정 저장" : "대표 입금 기록"}
            </Button>
            {editing && (
              <Button
                type="button"
                variant="outline"
                onClick={() => edit(null)}
              >
                취소
              </Button>
            )}
          </form>
          <p className="text-xs text-muted-foreground">
            미래 입금은 예정으로 표시하고 입금일에 잔액에서 자동 차감합니다.
            실제 이체는 별도로 진행해 주세요. 입출금 장부에 중복 입력하지
            마세요. 초과 입금액은 다음 카드 사용액에서 차감합니다.
          </p>
          {!!transfers.length && (
            <details>
              <summary className="cursor-pointer font-medium">
                대표 입금 내역 {transfers.length.toLocaleString("ko-KR")}건
              </summary>
              {transfers
                .slice()
                .reverse()
                .map((t) => (
                  <div
                    key={t.id}
                    className="mt-2 flex flex-wrap items-center gap-2 border-t pt-2"
                  >
                    <span
                      className={
                        t.event_date > today ? "bg-yellow-50 px-1" : ""
                      }
                    >
                      {t.event_date} · 대표 입금
                      {t.event_date > today ? " 예정" : ""}
                    </span>
                    <b className="ml-auto">{won(t.amount)}</b>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={busy}
                      onClick={() => edit(t)}
                    >
                      수정
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={busy}
                      onClick={() => {
                        if (
                          confirm(
                            t.event_date +
                              " 대표 입금 " +
                              won(t.amount) +
                              " 기록을 삭제할까요?",
                          )
                        )
                          save({ kind: "removeAdvance", ...version(t) }, () =>
                            edit(null),
                          );
                      }}
                    >
                      삭제
                    </Button>
                  </div>
                ))}
            </details>
          )}
        </>
      )}
    </section>
  );
}
