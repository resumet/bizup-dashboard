import { Badge } from "@/components/ui/badge";
import type { BusinessTripReport } from "@/lib/business-trip-reports/types";
import { CompletePaymentButton } from "./complete-payment-button";

export function BusinessTripPaymentStatus({ report, canComplete }: {
  report: Pick<BusinessTripReport, "id" | "paymentCompleted" | "version">;
  canComplete: boolean;
}) {
  if (report.paymentCompleted) {
    return <Badge variant="outline" className="border-emerald-200 bg-emerald-50 text-emerald-700">지급완료</Badge>;
  }
  return <div className="flex items-center gap-2">
    <Badge variant="outline" className="border-amber-200 bg-amber-50 text-amber-700">지급대기</Badge>
    {canComplete && <CompletePaymentButton reportId={report.id} version={report.version} />}
  </div>;
}
