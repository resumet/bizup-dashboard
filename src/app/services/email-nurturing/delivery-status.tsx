import { deliveryState } from "@/lib/email-nurturing/analytics";
import { Badge } from "@/components/ui/badge";
import { statusNames, type Job } from "@/lib/email-nurturing/model";

const colors: Record<string, string> = {
  domain_excluded: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200",
  queued: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  sending: "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-200",
  accepted: "bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-200",
  delivered: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200",
  bounced: "bg-orange-100 text-orange-900 dark:bg-orange-950 dark:text-orange-200",
  complained: "bg-pink-100 text-pink-800 dark:bg-pink-950 dark:text-pink-200",
  failed: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200",
  unsubscribed: "bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200",
};

export function DeliveryStatus(job: Pick<Job, "status" | "error" | "sent_at">) {
  const {status,error}=job;
  const state=deliveryState(job);
  let reason = error === status ? null : error;
  if (status === "failed" && error === "bounced") {
    reason = "이전 메일 반송으로 발송 제외";
  } else if (status === "failed" && error === "complained") {
    reason = "스팸 신고로 발송 제외";
  }

  return (
    <>
      <Badge variant="secondary" className={colors[state] ?? colors.unsubscribed}>
        {state==="canceled"?"예약 취소":state==="excluded"?"발송 제외":statusNames[status] ?? status}
      </Badge>
      {reason && (
        <div className="mt-1 min-w-28 max-w-64 text-xs text-muted-foreground">
          {reason}
        </div>
      )}
    </>
  );
}
