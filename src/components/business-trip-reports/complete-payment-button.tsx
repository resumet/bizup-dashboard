"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";

export function CompletePaymentButton({ reportId, version }: { reportId: string; version: number }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function complete() {
    startTransition(async () => {
      try {
        const response = await fetch(`/api/business-trip-reports/${reportId}/complete-payment`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ version }),
        });
        const body = await response.json().catch(() => ({}));
        if (!response.ok || body.ok !== true) {
          toast(body.message ?? "지급완료 처리에 실패했습니다.", { tone: "error" });
          if (response.status === 409) router.refresh();
          return;
        }
        toast("지급완료로 변경했습니다.");
        router.refresh();
      } catch {
        toast("지급 상태를 확인할 수 없습니다. 다시 시도해 주세요.", { tone: "error" });
      }
    });
  }

  return <Button type="button" size="xs" onClick={complete} disabled={pending}>
    {pending ? "처리 중…" : "지급완료"}
  </Button>;
}
