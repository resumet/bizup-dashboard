"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { toast } from "@/components/ui/toast";
import { CourseSettlementCheckbox } from "./course-settlement-checkbox";

export function CoursePayoutStatus({
  courseId,
  settled,
  nova,
  children,
}: {
  courseId: string;
  settled: boolean;
  nova: boolean;
  children: ReactNode;
}) {
  const [paid, setPaid] = useState(settled);
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  async function change(next: boolean) {
    if (
      saving ||
      !confirm(
        next
          ? "강사료를 지급 완료로 기록할까요?"
          : "강사료를 미지급 상태로 변경할까요?",
      )
    )
      return;
    setSaving(true);
    try {
      const response = await fetch(
        `/api/course-operations/${courseId}/payment-summary`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ instructorSettled: next }),
        },
      );
      const result = await response.json();
      if (!response.ok || result.id !== courseId)
        throw new Error(
          result.message || "강사 정산 상태를 저장하지 못했습니다.",
        );
      setPaid(next);
      toast("저장했습니다.");
      router.refresh();
    } catch (error) {
      toast(
        error instanceof Error
          ? error.message
          : "강사 정산 상태를 저장하지 못했습니다.",
        { tone: "error" },
      );
    } finally {
      setSaving(false);
    }
  }
  return (
    <section className="grid gap-3 rounded-xl border bg-card p-4 text-sm">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold">강사료</h2>
        {children}
      </div>
      <div className="flex items-center justify-between gap-2">
        <span>강사료 지급</span>
        <CourseSettlementCheckbox
          label="강사 정산 완료"
          checked={paid}
          saving={saving}
          onCheckedChange={change}
        />
      </div>
      <div className="flex items-center justify-between gap-2">
        <span>강의료 · 노바 입금</span>
        <span className={nova ? "text-emerald-700" : "text-muted-foreground"}>
          {nova ? "입금 완료" : "미정산"}
        </span>
      </div>
    </section>
  );
}
