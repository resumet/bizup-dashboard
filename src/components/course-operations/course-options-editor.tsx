"use client";

import { Plus, Trash2 } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardHeader, CardContent, CardTitle } from "@/components/ui/card";
import { calculateDiscountRate, calculateEarlyBirdDiscountAmount, calculateTwelveMonthInstallment } from "@/lib/course-operations/pricing";
import type { CourseOptionDraft } from "@/lib/course-operations/types";

const fields = [
  ["name", "옵션명"], ["listPrice", "정상가"], ["salePrice", "판매가"],
  ["groupChatLink", "단톡방 주소"], ["entryCode", "입장코드"],
] as const;

export function CourseOptionsEditor({ options, onChange, onSave, resetButton, busy = false, dirty = false }: {
  options: CourseOptionDraft[];
  onChange: (rows: CourseOptionDraft[]) => void;
  onSave?: () => void;
  resetButton?: ReactNode;
  busy?: boolean;
  dirty?: boolean;
}) {
  return <Card>
    <CardHeader className="flex flex-row flex-wrap items-center gap-2">
      <CardTitle className="mr-auto">강의 옵션과 가격</CardTitle>
      {resetButton}
      <Button type="button" size="sm" variant="outline" disabled={busy || options.length >= 50}
        onClick={() => onChange([...options, { id: crypto.randomUUID(), name: "", listPrice: "", salePrice: "", groupChatLink: "", entryCode: "" }])}>
        <Plus />옵션 추가
      </Button>
      {onSave && <Button type="button" size="sm" disabled={busy || !dirty} onClick={onSave}>옵션 저장</Button>}
    </CardHeader>
    <CardContent className="space-y-3">
      {!options.length && <p className="text-sm text-muted-foreground">등록된 옵션이 없습니다.</p>}
      {options.map((option, index) => {
        const discount = calculateDiscountRate(option.listPrice, option.salePrice);
        const saving = calculateEarlyBirdDiscountAmount(option.listPrice, option.salePrice);
        const monthly = calculateTwelveMonthInstallment(option.listPrice, option.salePrice);
        return <fieldset disabled={busy} key={option.id ?? index} className="space-y-3 rounded-lg border p-4">
          <legend className="sr-only">{index + 1}번 옵션</legend>
          <div className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_2fr_1fr_auto]">
            {fields.map(([key, label]) => {
              const price = key === "listPrice" || key === "salePrice";
              const value = option[key];
              return <label key={key} className="grid min-w-0 gap-1.5 text-sm font-medium">{label}
                <Input aria-label={`${index + 1}번 옵션 ${label}`} type={key === "groupChatLink" ? "url" : "text"}
                  inputMode={price ? "numeric" : undefined} maxLength={key === "entryCode" ? 6 : undefined}
                  value={price && value ? Number(value).toLocaleString("ko-KR") : value}
                  onChange={event => {
                    const next = price ? event.target.value.replace(/\D/gu, "") : event.target.value;
                    onChange(options.map((row, i) => i === index ? { ...row, [key]: next } : row));
                  }} />
              </label>;
            })}
            <Button type="button" variant="ghost" size="icon" aria-label={`${index + 1}번 옵션 삭제`} onClick={() => onChange(options.filter((_, i) => i !== index))}><Trash2 /></Button>
          </div>
          <p className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground">
            <span>할인율 {discount === null ? "–" : `${discount}%`}</span>
            <span>얼리버드 할인금액 {saving === null ? "–" : `${saving.toLocaleString("ko-KR")}원`}</span>
            <span>12개월 무이자 {monthly === null ? "–" : `${monthly.toLocaleString("ko-KR")}원/월`}</span>
          </p>
        </fieldset>;
      })}
    </CardContent>
  </Card>;
}
