"use client";

import { formatPaymentAmount } from "@/lib/jobs/payment-fields";

import { useId, useState, type FormEvent } from "react";
import { Loader2, UserPlus } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { PaymentMethodField } from "@/components/jobs/payment-method";
import { Label } from "@/components/ui/label";
import type { RosterRow } from "@/lib/jobs/types";

type ManualForm = {
  customerName: string;
  phone: string;
  email: string;
  optionName: string;
  referrer: string;
  source: string;
  adMedia: string;
  paymentMethod: string;
  paymentId: string;
  paymentAmount: string;
  rs: string;
};

const EMPTY_FORM: ManualForm = {
  customerName: "",
  phone: "",
  email: "",
  optionName: "",
  referrer: "",
  source: "",
  adMedia: "",
  paymentMethod: "", paymentId: "", paymentAmount: "", rs: "",
};

export function ManualEnrollmentDialog({
  jobId,
  courseName,
  onAdded,
  paidRoster = false,
}: {
  jobId: string;
  courseName: string;
  onAdded: (row: RosterRow) => void;
  paidRoster?: boolean;
}) {
  const fieldPrefix = useId();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<ManualForm>(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  function setField(field: keyof ManualForm, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  function handleOpenChange(nextOpen: boolean) {
    if (submitting) return;
    setOpen(nextOpen);
    if (!nextOpen) {
      setForm(EMPTY_FORM);
      setError("");
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const response = await fetch(`/api/jobs/${jobId}/enrollments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const body = (await response.json()) as {
        message?: string;
        enrollment?: RosterRow;
      };
      if (!response.ok || !body.enrollment) {
        throw new Error(body.message ?? "수강생을 추가하지 못했습니다.");
      }
      onAdded(body.enrollment);
      setOpen(false);
      setForm(EMPTY_FORM);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "수강생을 추가하지 못했습니다.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <UserPlus />
          수강생 수동 추가
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-2xl">
        <form onSubmit={submit} className="space-y-5">
          <DialogHeader>
            <DialogTitle>수강생 수동 추가</DialogTitle>
            <DialogDescription>
              {courseName
                ? `${courseName} 명단에 수강생 한 명을 추가합니다.`
                : "현재 명단에 수강생 한 명을 추가합니다."}
            </DialogDescription>
          </DialogHeader>

          {error ? (
            <Alert variant="destructive">
              <AlertTitle>추가할 수 없습니다</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              id={`${fieldPrefix}-name`}
              label="이름"
              required
              value={form.customerName}
              onChange={(value) => setField("customerName", value)}
            />
            <FormField
              id={`${fieldPrefix}-phone`}
              label="연락처"
              required
              inputMode="tel"
              placeholder="010-0000-0000"
              value={form.phone}
              onChange={(value) => setField("phone", value)}
            />
            <FormField
              id={`${fieldPrefix}-email`}
              label="이메일"
              type="email"
              value={form.email}
              onChange={(value) => setField("email", value)}
            />
            <FormField
              id={`${fieldPrefix}-option`}
              label="옵션명"
              value={form.optionName}
              onChange={(value) => setField("optionName", value)}
            />
            {paidRoster ? <>
              <PaymentMethodField id={`${fieldPrefix}-payment-method`} value={form.paymentMethod} onChange={(value) => setField("paymentMethod", value)} />
              <FormField id={`${fieldPrefix}-rs`} label="RS" value={form.rs} onChange={(value) => setField("rs", value)} />
              <FormField id={`${fieldPrefix}-payment-id`} label="결제ID" value={form.paymentId} onChange={(value) => setField("paymentId", value)} />
              <div className="space-y-2">
                <Label htmlFor={`${fieldPrefix}-payment-amount`}>결제금액</Label>
                <Input
                  id={`${fieldPrefix}-payment-amount`}
                  inputMode="decimal"
                  placeholder="원 단위"
                  value={form.paymentAmount}
                  onChange={(event) => {
                    const input = event.currentTarget;
                    groupPaymentAmount(input, (event.nativeEvent as InputEvent).inputType);
                    setField("paymentAmount", input.value);
                  }}
                  onBlur={() => setField("paymentAmount", formatPaymentAmount(form.paymentAmount))}
                />
              </div>
            </> : <><FormField
              id={`${fieldPrefix}-referrer`}
              label="추천인"
              value={form.referrer}
              onChange={(value) => setField("referrer", value)}
            />
            <FormField
              id={`${fieldPrefix}-source`}
              label="유입 경로"
              value={form.source}
              onChange={(value) => setField("source", value)}
            />
            <FormField
              id={`${fieldPrefix}-ad-media`}
              label="광고 매체"
              value={form.adMedia}
              onChange={(value) => setField("adMedia", value)}
            /></>}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => handleOpenChange(false)}
              disabled={submitting}
            >
              취소
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? <Loader2 className="animate-spin" /> : <UserPlus />}
              {submitting ? "추가 중" : "명단에 추가"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function groupPaymentAmount(input: HTMLInputElement, inputType: string) {
  const raw = input.value;
  const cleaned = raw.replace(/[,\s₩원]/gu, "");
  const match = /^(\d{1,13})(\.\d{0,2})?$/u.exec(cleaned);
  if (!match) return;

  const grouped = match[1].replace(/\B(?=(\d{3})+(?!\d))/gu, ",") + (match[2] ?? "");
  if (raw === grouped) return;

  // Keep the caret beside the same digit when separators move around an edit.
  let remaining = raw.slice(0, input.selectionStart ?? raw.length).replace(/[,\s₩원]/gu, "").length;
  let caret = 0;
  while (remaining > 0 && caret < grouped.length) {
    if (grouped[caret] !== ",") remaining--;
    caret++;
  }
  if (inputType === "deleteContentForward" && grouped[caret] === ",") caret++;
  input.value = grouped;
  input.setSelectionRange(caret, caret);
}

function FormField({
  id,
  label,
  value,
  onChange,
  required = false,
  type = "text",
  inputMode,
  placeholder,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  type?: "text" | "email";
  inputMode?: "tel";
  placeholder?: string;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type={type}
        inputMode={inputMode}
        required={required}
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}
