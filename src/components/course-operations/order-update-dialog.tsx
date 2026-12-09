"use client";

import { useRef, useState } from "react";
import { Loader2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/toast";
import { shortestSelectedCourseName } from "@/lib/course-orders/parse";
import type { PaidRosterImportSyncResult } from "@/lib/course-orders/server";
import type { CourseOrderPreview } from "@/lib/course-orders/types";

type Selection = { needsSelection: true; preview: CourseOrderPreview; savedProducts: string[] };
type Completed = { needsSelection: false; savedCount: number; courseName: string; warning?: string; paidRosterSync: PaidRosterImportSyncResult | null };
const count = (value: number) => value.toLocaleString("ko-KR");

export function OrderUpdateDialog({ courseId, onUpdated }: { courseId: string; onUpdated: (result: Completed) => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const [file, setFile] = useState<File | null>(null);
  const [choose, setChoose] = useState(false);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [products, setProducts] = useState<string[]>([]);

  function changeOpen(next: boolean) {
    if (inFlight.current) return;
    setOpen(next);
    if (next) {
      setFile(null);
      setChoose(false);
      setSelection(null);
      setProducts([]);
    }
  }

  async function update(upload: File, confirmSelection = false) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    try {
      const body = new FormData();
      body.set("file", upload);
      if (confirmSelection && selection) {
        body.set("products", JSON.stringify(products));
        body.set("expectedProducts", JSON.stringify(selection.savedProducts));
      } else {
        setSelection(null);
        if (choose) body.set("choose", "true");
      }
      const response = await fetch(`/api/course-operations/${courseId}/orders`, { method: "POST", body });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "주문내역을 업데이트하지 못했습니다.");
      const result: Selection | Completed = data;
      if (result.needsSelection) {
        const saved = new Set(result.savedProducts);
        setProducts(result.preview.products.filter(item => saved.size ? saved.has(item.name) : item.suggested).map(item => item.name));
        setSelection(result);
        return;
      }
      const sync = result.paidRosterSync;
      const summary = sync ? [
        `신규 ${count(sync.addedCount)}명`, `결제정보 갱신 ${count(sync.updatedCount)}명`,
        sync.refundedCount && `환불 ${count(sync.refundedCount)}명`,
        sync.beforeWebinarExcludedCount && `웨비나 이전 결제 제외 ${count(sync.beforeWebinarExcludedCount)}건`,
        sync.reviewRequiredCount && `수동 확인 필요 ${count(sync.reviewRequiredCount)}건`,
      ].filter(Boolean).join(" · ") : "";
      toast(`주문 ${count(result.savedCount)}건을 업데이트했습니다.${sync ? " 유료수강생 " + summary : ""}`);
      if (result.warning) toast(result.warning + " 주문내역 탭의 유료수강생 업데이트에서 재시도해 주세요.", { tone: "error" });
      if (sync?.inviteWarning) toast(sync.inviteWarning, { tone: "info" });
      onUpdated(result);
      setOpen(false);
    } catch (error) {
      toast(error instanceof Error ? error.message : "파일을 처리하지 못했습니다. 다시 선택해 주세요.", { tone: "error" });
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  const items = selection?.preview.products ?? [];
  const selectedCount = items.reduce((sum, item) => sum + (products.includes(item.name) ? item.count : 0), 0);
  const courseName = shortestSelectedCourseName(products);
  return <Dialog open={open} onOpenChange={changeOpen}>
    <DialogTrigger asChild><Button type="button"><Upload />주문내역 업데이트</Button></DialogTrigger>
    <DialogContent aria-describedby={undefined} showCloseButton={!busy} className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
      <DialogHeader><DialogTitle>주문내역 업데이트</DialogTitle></DialogHeader>
      <div className="space-y-2">
        <Label htmlFor="order-update-file">주문결제 엑셀 파일 (.xlsx, 최대 4MB)</Label>
        <p className="text-sm text-muted-foreground">파일을 선택하면 바로 분석합니다. 저장된 연결 항목이 있으면 주문내역과 유료수강생 명단을 바로 업데이트합니다.</p>
        <Input id="order-update-file" type="file" accept=".xlsx" disabled={busy} onChange={event => {
          const upload = event.currentTarget.files?.[0];
          if (!upload) return;
          event.currentTarget.value = "";
          setFile(upload);
          void update(upload);
        }} />
        {file && <p className="break-all text-sm">{file.name}</p>}
      </div>
      {!selection && <label className="flex items-center gap-2 text-sm"><Checkbox checked={choose} disabled={busy} onCheckedChange={value => setChoose(value === true)} />연결할 주문항목 다시 선택</label>}
      {busy && <p role="status" className="flex items-center gap-2 text-sm"><Loader2 className="size-4 animate-spin" />{selection ? "주문내역과 유료수강생 명단을 업데이트하고 있습니다." : "파일 분석 및 연결 항목을 확인하고 있습니다."}</p>}
      {selection && <fieldset disabled={busy} className="min-w-0 space-y-3">
        <legend className="font-medium">이 강의에 연결할 주문항목</legend>
        {selection.savedProducts.length > 0 && <p className="text-sm text-muted-foreground">{choose ? "저장하면 이번에 선택한 항목으로 연결을 변경합니다." : "이 파일에 기존 연결 항목이 없습니다. 파일을 다시 선택하거나 새로 연결할 항목을 선택하세요."}</p>}
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm">전체 {count(selection.preview.totalCount)}건 · 선택 {count(selectedCount)}건</span>
          <Button type="button" size="sm" variant="outline" onClick={() => setProducts(products.length === items.length ? [] : items.map(item => item.name))}>{products.length === items.length ? "전체 해제" : "전체 선택"}</Button>
        </div>
        <div className="max-h-[32dvh] space-y-2 overflow-auto">
          {items.map(item => <label key={item.name} className="flex cursor-pointer items-center gap-3 rounded-md border p-3 text-sm">
            <Checkbox checked={products.includes(item.name)} onCheckedChange={checked => setProducts(current => checked === true ? [...current, item.name] : current.filter(name => name !== item.name))} />
            <span className="min-w-0 flex-1 break-words">{item.name}{item.optionName && <span className="block text-xs text-muted-foreground">{item.optionName}</span>}</span>
            <span>{count(item.count)}건</span>
          </label>)}
        </div>
        {courseName && <p className="text-sm">저장할 강의명 <strong>{courseName}</strong></p>}
      </fieldset>}
      {selection && <DialogFooter><Button disabled={busy || !selectedCount} onClick={() => file && void update(file, true)}>연결 저장 및 업데이트</Button></DialogFooter>}
    </DialogContent>
  </Dialog>;
}
