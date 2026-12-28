"use client";

import { useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Download, ExternalLink, Loader2, Printer } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { toast } from "@/components/ui/toast";
import { Button } from "@/components/ui/button";
import { DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatPaymentAmount } from "@/lib/jobs/payment-fields";
import { refundFractionPattern } from "@/lib/jobs/refund";
import { REFUND_APPLICATION_FRACTIONS, REFUND_APPLICATION_REASONS, refundApplicantSignature, refundApplicationAmount, refundApplicationSchema, type RefundApplicationInput } from "@/lib/jobs/refund-application";

const fields = [
  { key: "name", label: "이름", type: "text", maxLength: 120 },
  { key: "phone", label: "전화번호", type: "tel", maxLength: 30 },
  { key: "email", label: "이메일 주소 (선택)", type: "email", maxLength: 254 },
  { key: "courseName", label: "강의명", type: "text", maxLength: 200 },
  { key: "paymentAmount", label: "결제금액", type: "text", maxLength: 17 },
  { key: "date", label: "날짜", type: "date", maxLength: undefined },
] as const;

export function RefundApplicationForm({ initialValues, onBack, onMarkRefunded, onBusyChange, children }: {
  children?: ReactNode;
  initialValues: RefundApplicationInput;
  onBack: (values: RefundApplicationInput) => void;
  onMarkRefunded: (values: RefundApplicationInput) => Promise<void>;
  onBusyChange: (busy: boolean) => void;
}) {
  const prefix = useId();
  const [form, setForm] = useState(initialValues);
  const [custom, setCustom] = useState(() => !!initialValues.refundFraction &&
    !REFUND_APPLICATION_FRACTIONS.some(option => option.value === initialValues.refundFraction));
  const [busy, setBusy] = useState<"save" | "print" | "refund" | null>(null);
  const busyRef = useRef(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<keyof RefundApplicationInput, string>>>({});
  let refundAmount: number | null = null;
  try { refundAmount = refundApplicationAmount(form); } catch { /* Display the amount after both numbers are valid. */ }

  async function perform(action: "save" | "print" | "refund") {
    if (busyRef.current) return;
    setError("");
    setStatus("");
    const parsed = refundApplicationSchema.safeParse(form);
    if (!parsed.success) {
      const errors: typeof fieldErrors = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path[0] as keyof RefundApplicationInput;
        errors[field] ??= issue.message;
      }
      setFieldErrors(errors);
      document.getElementById(`${prefix}-${Object.keys(errors)[0]}`)?.focus();
      return;
    }
    setFieldErrors({});
    // Open synchronously while the click still has browser user activation.
    const popup = action === "print" ? window.open("", "_blank") : null;
    if (action === "print" && !popup) {
      setError("출력 창을 열 수 없습니다. 이 사이트의 팝업을 허용해 주세요.");
      return;
    }
    if (popup) {
      popup.opener = null;
      popup.document.title = "환불신청서";
      popup.document.body.textContent = "PDF를 준비하고 있습니다…";
    }
    busyRef.current = true;
    setBusy(action);
    onBusyChange(true);
    try {
      if (action === "refund") {
        await onMarkRefunded(parsed.data);
      } else if (parsed.success) {
        const pdf = await import("@/lib/jobs/refund-application-pdf");
        if (action === "print" && popup) {
          await pdf.printRefundApplicationPdf(parsed.data, popup);
          setStatus("PDF 출력 창을 열었습니다. 인쇄창이 자동으로 열리지 않으면 PDF의 인쇄 버튼을 눌러 주세요.");
        } else {
          await pdf.saveRefundApplicationPdf(parsed.data);
          setStatus("PDF를 다운로드했습니다.");
        }
      }
    } catch (caught) {
      popup?.close();
      const message = caught instanceof Error ? caught.message : "처리하지 못했습니다. 다시 시도해 주세요.";
      if (action === "refund") toast(message, { tone: "error" });
      else setError(message);
    } finally {
      busyRef.current = false;
      setBusy(null);
      onBusyChange(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void perform("save");
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      <DialogHeader className="flex-row flex-wrap items-center gap-3 pr-8">
        <DialogTitle>환불신청하기</DialogTitle>
        <Button asChild variant="outline" size="sm">
          <a href="https://glosign.com/" target="_blank" rel="noopener noreferrer">
            글로사인 전자계약 <ExternalLink aria-hidden="true" />
          </a>
        </Button>
      </DialogHeader>
      {error ? <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert> : null}
      <fieldset disabled={busy !== null} className="grid gap-4 sm:grid-cols-2">
        {fields.map(({ key, label, type, maxLength }) => (
          <div className={key === "courseName" ? "space-y-2 sm:col-span-2" : "space-y-2"} key={key}>
            <Label htmlFor={`${prefix}-${key}`}>{label}{key === "paymentAmount" ? " (원)" : ""}</Label>
            <Input id={`${prefix}-${key}`} name={key} type={type} required={key !== "email"} maxLength={maxLength}
              inputMode={key === "paymentAmount" ? "numeric" : undefined}
              min={key === "date" ? "1900-01-01" : undefined}
              max={key === "date" ? "9999-12-31" : undefined}
              value={form[key] ?? ""}
              aria-invalid={Boolean(fieldErrors[key])}
              aria-describedby={fieldErrors[key] ? `${prefix}-${key}-error` : undefined}
              onChange={(event) => {
                setForm((current) => ({ ...current, [key]: key === "paymentAmount" ? formatPaymentAmount(event.target.value) : event.target.value }));
                setFieldErrors((current) => ({ ...current, [key]: undefined }));
                setStatus("");
              }}
              onBlur={key === "paymentAmount" ? () => setForm((current) => ({ ...current, paymentAmount: formatPaymentAmount(current.paymentAmount) })) : undefined}
            />
            {fieldErrors[key] ? <p id={`${prefix}-${key}-error`} className="text-sm text-destructive">{fieldErrors[key]}</p> : null}
          </div>
        ))}
        {children}
        <div className="space-y-2">
          <Label htmlFor={`${prefix}-refundFraction`}>환불 비율</Label>
          <Select value={custom ? "custom" : form.refundFraction} disabled={busy !== null} required onValueChange={(refundFraction) => {
            setCustom(refundFraction === "custom");
            setForm((current) => ({ ...current, refundFraction: refundFraction === "custom" ? "" : refundFraction }));
            setFieldErrors((current) => ({ ...current, refundFraction: undefined }));
            setStatus("");
          }}>
            <SelectTrigger id={custom ? `${prefix}-refund-select` : `${prefix}-refundFraction`} aria-label="환불 비율" aria-invalid={Boolean(fieldErrors.refundFraction)} aria-describedby={fieldErrors.refundFraction ? `${prefix}-refundFraction-error` : `${prefix}-refund-amount`}>
              <SelectValue placeholder="환불 비율을 선택해 주세요" />
            </SelectTrigger>
            <SelectContent>
              {REFUND_APPLICATION_FRACTIONS.map(({ value, label }) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
              <SelectItem value="custom">직접 입력</SelectItem>
            </SelectContent>
          </Select>
          {custom && <div className="flex items-center gap-2">
            <Input id={`${prefix}-refundFraction`} aria-label="환불 비율 직접 입력" inputMode="decimal"
              placeholder="0~100" value={form.refundFraction.replace(/%$/u, "")}
              aria-invalid={Boolean(fieldErrors.refundFraction)}
              aria-describedby={fieldErrors.refundFraction ? `${prefix}-refundFraction-error` : `${prefix}-refund-amount`}
              onChange={event => {
                const raw = event.target.value.trim().replace(/%$/u, "");
                const refundFraction = raw ? raw + "%" : "";
                setForm(current => ({ ...current, refundFraction }));
                setFieldErrors(current => ({ ...current, refundFraction: raw && !refundFractionPattern.test(refundFraction)
                  ? "0~100 사이의 숫자를 소수점 둘째 자리까지 입력해 주세요." : undefined }));
                setStatus("");
              }} />
            <span>%</span>
          </div>}
          {fieldErrors.refundFraction ? <p id={`${prefix}-refundFraction-error`} className="text-sm text-destructive">{fieldErrors.refundFraction}</p> : null}
          <p id={`${prefix}-refund-amount`} className="text-sm text-muted-foreground">{refundAmount === null ? "결제금액과 환불 비율을 선택하면 환불금액을 계산합니다." : `환불금액 ${refundAmount.toLocaleString("ko-KR")}원 (원 미만 버림)`}</p>
        </div>
        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor={`${prefix}-reason`}>환불 신청 사유</Label>
          <Select value={form.reason} disabled={busy !== null} required onValueChange={(reason) => {
            setForm((current) => ({ ...current, reason }));
            setFieldErrors((current) => ({ ...current, reason: undefined, reasonDetail: undefined }));
            setStatus("");
          }}>
            <SelectTrigger id={`${prefix}-reason`} aria-invalid={Boolean(fieldErrors.reason)} aria-describedby={fieldErrors.reason ? `${prefix}-reason-error` : undefined}>
              <SelectValue placeholder="사유를 선택해 주세요" />
            </SelectTrigger>
            <SelectContent>{REFUND_APPLICATION_REASONS.map(({ value, label }) => <SelectItem key={value} value={value}>{value}. {label}</SelectItem>)}</SelectContent>
          </Select>
          {fieldErrors.reason ? <p id={`${prefix}-reason-error`} className="text-sm text-destructive">{fieldErrors.reason}</p> : null}
        </div>
        {form.reason === "D" ? <div className="space-y-2 sm:col-span-2">
          <Label htmlFor={`${prefix}-reasonDetail`}>기타 사유</Label>
          <Input id={`${prefix}-reasonDetail`} value={form.reasonDetail} required maxLength={120}
            aria-invalid={Boolean(fieldErrors.reasonDetail)} aria-describedby={fieldErrors.reasonDetail ? `${prefix}-reasonDetail-error` : undefined}
            onChange={(event) => {
              setForm((current) => ({ ...current, reasonDetail: event.target.value }));
              setFieldErrors((current) => ({ ...current, reasonDetail: undefined }));
              setStatus("");
            }} />
          {fieldErrors.reasonDetail ? <p id={`${prefix}-reasonDetail-error`} className="text-sm text-destructive">{fieldErrors.reasonDetail}</p> : null}
        </div> : null}
      </fieldset>
      {form.name.trim() ? <p className="text-sm text-muted-foreground">신청자 서명: <span className="whitespace-pre-wrap">{refundApplicantSignature(form.name)}</span></p> : null}
      <p role="status" className="text-sm text-muted-foreground">{status}</p>
      <p className="text-sm text-muted-foreground">선택한 환불 비율과 계산된 환불금액은 ‘환불자로 변경’을 누를 때 함께 저장됩니다. PDF가 필요하면 변경 전에 저장해 주세요. 실제 결제 취소는 별도로 진행해야 합니다.</p>
      <DialogFooter className="sm:flex-wrap">
        <Button type="button" variant="ghost" disabled={busy !== null} onClick={() => onBack(form)}>뒤로</Button>
        <Button type="button" variant="destructive" disabled={busy !== null} onClick={() => void perform("refund")}>{busy === "refund" ? <Loader2 className="animate-spin" /> : null}환불자로 변경</Button>
        <Button type="button" variant="outline" disabled={busy !== null} onClick={() => void perform("print")}>{busy === "print" ? <Loader2 className="animate-spin" /> : <Printer />}출력</Button>
        <Button type="submit" disabled={busy !== null}>{busy === "save" ? <Loader2 className="animate-spin" /> : <Download />}PDF 저장</Button>
      </DialogFooter>
    </form>
  );
}
