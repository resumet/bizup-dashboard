"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { pastErpCourses } from "@/lib/dashboard/course-metadata";
import { Download, History, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { toKoreaDate } from "@/lib/course-operations/schedule";
import type { PaidRosterImportSyncResult } from "@/lib/course-orders/server";
import type { CourseOrderPreview } from "@/lib/course-orders/types";
import type { buildCourseOrderUpdateReview } from "@/lib/course-orders/update-review";

type ImportInfo = { instructorName: string; latest: { id: string; createdAt: string } | null };
type OrderSource = { token: string | null; preview: CourseOrderPreview; savedProducts: string[]; instructorName: string };
type OrderReview = { review: ReturnType<typeof buildCourseOrderUpdateReview> & { changeCount: number }; courseName: string };
type ImportResult = { success: true; unchanged?: boolean; courseName?: string; savedCount?: number; paidRosterSync?: PaidRosterImportSyncResult | null };
const progress = {
  info: "최근 ERP 반영 내역을 확인하고 있습니다.",
  fetch: "ERP에서 주문내역을 가져오고 있습니다.",
  review: "적용할 변경 내역을 확인하고 있습니다.",
  apply: "주문내역과 수강생 명단에 반영하고 있습니다.",
  restore: "ERP 반영 전 상태로 복원하고 있습니다.",
};
type Operation = keyof typeof progress;
const count = (value: number) => value.toLocaleString("ko-KR");

function initialRange() {
  const endDate = toKoreaDate(new Date().toISOString());
  const previousMonth = new Date(`${endDate}T00:00:00Z`);
  const day = previousMonth.getUTCDate();
  previousMonth.setUTCDate(0);
  previousMonth.setUTCDate(Math.min(day, previousMonth.getUTCDate()));
  return { startDate: previousMonth.toISOString().slice(0, 10), endDate };
}

function ReviewDetails({ review, busy, onMore }: { review: OrderReview; busy: boolean; onMore: () => void }) {
  const { counts, changes, changeCount, roster } = review.review;
  return <section className="min-w-0 space-y-3" aria-label="ERP 반영 미리보기">
    <p>반영할 강의 <strong>{review.courseName}</strong></p>
    <div className="space-y-1">
      <h3 className="font-semibold">주문 변경 내역</h3>
      <p>{Object.entries(counts).map(([label, n]) => `${label} ${count(n)}건`).join(" · ")}</p>
    </div>
    {changes.length > 0 && <div className="max-h-[30dvh] overflow-auto rounded-md border">
      <table className="w-full text-left text-sm">
        <thead className="sticky top-0 bg-muted"><tr>{["구분", "회원명 · 주문항목", "주문상태 · 매출금액"].map(label => <th key={label} className="p-2">{label}</th>)}</tr></thead>
        <tbody>{changes.map((row, index) => <tr key={index} className="border-t align-top">
          <td className="whitespace-nowrap p-2">{row.kind}</td>
          <td className="p-2">{row.member}<span className="block wrap-anywhere text-xs text-muted-foreground">{row.product}</span></td>
          <td className="p-2">{row.status} · {count(row.amount)}원{row.changedFields.map(field =>
            <span key={field} className="block wrap-anywhere text-xs text-muted-foreground">{field}</span>)}</td>
        </tr>)}</tbody>
      </table>
      {changes.length < changeCount && <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={onMore}>더 보기</Button>}
    </div>}
    <div className="space-y-1">
      <h3 className="font-semibold">유료수강생 변경 내역</h3>
      <p>신규 {count(roster.addedCount)}명 · 정보 변경 {count(roster.updatedCount)}명 · 환불 {count(roster.refundedCount)}명 · 기타 제외 {count(roster.removedCount - roster.refundedCount)}명</p>
      {roster.reviewRequiredCount > 0 && <p className="text-muted-foreground">개별 확인 필요 {count(roster.reviewRequiredCount)}건</p>}
    </div>
  </section>;
}

type ImportProps =
  | { courses: ReturnType<typeof pastErpCourses>; courseId?: never; instructorName?: never; onUpdated?: never }
  | { courses?: never; courseId: string; instructorName: string; onUpdated: (result: ImportResult) => void };

export function ErpOrderImportDialog(props: ImportProps) {
  const router = useRouter();
  const [selectedId, setSelectedId] = useState("");
  const courseId = props.courseId ?? selectedId;
  const selected = props.courses?.find(course => course.id === courseId);
  const instructorName = props.instructorName ?? selected?.instructor;
  const title = props.courses ? "ERP 결제내역 가져오기" : "ERP에서 가져오기";
  const [open, setOpen] = useState(false);
  const [info, setInfo] = useState<ImportInfo | null>(null);
  const [infoError, setInfoError] = useState("");
  const [range, setRange] = useState(initialRange);
  const [source, setSource] = useState<OrderSource | null>(null);
  const [products, setProducts] = useState<string[]>([]);
  const [review, setReview] = useState<OrderReview | null>(null);
  const [confirmRestore, setConfirmRestore] = useState(false);
  const [busy, setBusy] = useState<Operation | null>(null);
  const pending = useRef<{ action: Operation; controller: AbortController } | null>(null);
  const teacher = source?.instructorName ?? info?.instructorName ?? instructorName;
  const latest = info?.latest;
  const latestTime = latest && new Date(latest.createdAt).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" });
  const selectedProducts = useMemo(() => new Set(products), [products]);
  const selectedCount = source?.preview.products.reduce((sum, item) => sum + (selectedProducts.has(item.name) ? item.count : 0), 0) ?? 0;
  const mutating = busy === "apply" || busy === "restore";

  useEffect(() => () => pending.current?.controller.abort(), []);

  async function run<T>(action: Operation, params: object, receive: (result: T) => void, target = courseId) {
    if (pending.current || !target) return;
    const endpoint = `/api/course-operations/${encodeURIComponent(target)}/orders/erp`;
    const controller = new AbortController();
    pending.current = { action, controller };
    setBusy(action);
    if (action === "info") setInfoError("");
    try {
      const response = await fetch(endpoint, {
        ...(action !== "info" && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, ...params }) }),
        cache: "no-store", signal: controller.signal,
      });
      const result = await response.json().catch(() => null);
      if (controller.signal.aborted) return;
      if (!response.ok || !result) {
        if (response.status === 410 && (action === "review" || action === "apply")) {
          setSource(null);
          setReview(null);
        } else if (response.status === 409 && (action === "apply" || action === "review")) {
          setReview(null);
        } else if (response.status === 409 && action === "restore") {
          setConfirmRestore(false);
          setInfo(null);
          setInfoError("복원 가능한 최근 ERP 반영 내역을 다시 확인해 주세요.");
        }
        throw new Error(result?.message || "ERP 요청을 처리하지 못했습니다. 다시 시도해 주세요.");
      }
      if ((action === "apply" || action === "restore") && result.success !== true) {
        throw new Error("처리 결과를 확인하지 못했습니다. 최근 ERP 반영 내역을 확인해 주세요.");
      }
      receive(result);
    } catch (reason) {
      if (controller.signal.aborted) return;
      const message = reason instanceof Error ? reason.message : "ERP 요청을 처리하지 못했습니다.";
      if (action === "info") setInfoError(message);
      else toast(message, { tone: "error" });
    } finally {
      if (pending.current?.controller === controller) {
        pending.current = null;
        setBusy(null);
      }
    }
  }

  function selectCourse(id: string) {
    if (props.courses && id !== selectedId) {
      const day = props.courses.find(course => course.id === id)?.webinarDay;
      const recent = initialRange();
      if (day && day < recent.startDate) {
        const end = new Date(day + "T00:00:00Z");
        end.setUTCDate(end.getUTCDate() + 30);
        const endDate = end.toISOString().slice(0, 10);
        setRange({ startDate: day, endDate: endDate < recent.endDate ? endDate : recent.endDate });
      } else setRange(recent);
    }
    setSelectedId(id);
    setInfo(null);
    setInfoError("");
    setSource(null);
    setProducts([]);
    setReview(null);
    setConfirmRestore(false);
    if (id) void run<ImportInfo>("info", {}, setInfo, id);
  }

  function changeOpen(next: boolean) {
    if (pending.current?.action === "apply" || pending.current?.action === "restore") return;
    pending.current?.controller.abort();
    pending.current = null;
    setBusy(null);
    setOpen(next);
    if (!next) return;
    setRange(initialRange());
    selectCourse(props.courseId ?? "");
  }

  function fetchOrders() {
    void run<OrderSource>("fetch", range, result => {
      setSource(result);
      const saved = new Set(result.savedProducts);
      setProducts(result.preview.products.filter(item => saved.size ? saved.has(item.name) : item.suggested).map(item => item.name));
    });
  }

  function loadMoreChanges() {
    if (!source || !review) return;
    const { token, changes, changeCount } = review.review;
    void run<OrderReview>("review", { token: source.token, products, reviewToken: token, offset: changes.length }, next => {
      if (next.review.token !== token || next.review.changeCount !== changeCount) {
        setReview(null);
        throw new Error("주문내역이 변경됐습니다. 변경 내역을 다시 확인해 주세요.");
      }
      if (!next.review.changes.length || changes.length + next.review.changes.length > changeCount) {
        throw new Error("다음 변경 내역을 확인하지 못했습니다. 다시 시도해 주세요.");
      }
      setReview({ ...next, review: { ...next.review, changes: [...changes, ...next.review.changes] } });
    });
  }

  function finish(result: ImportResult, message: string) {
    toast(message);
    if (result.paidRosterSync?.inviteWarning) toast(result.paidRosterSync.inviteWarning, { tone: "info" });
    if (props.onUpdated) props.onUpdated(result);
    else router.refresh();
    setOpen(false);
  }

  return <Dialog open={open} onOpenChange={changeOpen}>
    <DialogTrigger asChild><Button type="button" variant="outline" size={props.courses ? "sm" : "default"} className={props.courses ? "bg-white shadow-sm" : undefined}><Download />{title}</Button></DialogTrigger>
    <DialogContent aria-describedby={undefined} showCloseButton={!mutating} className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
      <DialogHeader><DialogTitle>{confirmRestore ? "최근 ERP 반영 복원" : title}</DialogTitle></DialogHeader>
      {props.courses && <label className="grid min-w-0 gap-1.5 text-sm font-medium">이전 강의 선택
        <select className="h-10 w-full min-w-0 truncate rounded-md border bg-background px-3" value={courseId}
          disabled={!!busy || !!source || confirmRestore} onChange={event => selectCourse(event.target.value)}>
          <option value="">{props.courses.length ? "이전 강의를 선택하세요" : "조회 가능한 이전 강의가 없습니다"}</option>
          {props.courses.map(course => <option key={course.id} value={course.id}>
            {[`(${course.cohort})`, course.instructor, course.name, course.webinarDate].filter(Boolean).join(" · ")}
          </option>)}
        </select>
      </label>}
      {busy && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 aria-hidden className="size-4 animate-spin" />{progress[busy]}</p>}
      {(!props.courses || selected) && (confirmRestore && latest ? <>
        <p>{latestTime}에 ERP에서 반영한 주문내역과 수강생 명단을 반영 직전 상태로 복원할까요?</p>
        <DialogFooter>
          <Button type="button" variant="outline" disabled={mutating} onClick={() => setConfirmRestore(false)}>취소</Button>
          <Button type="button" variant="destructive" disabled={mutating} onClick={() => void run<ImportResult>("restore", { importId: latest.id }, result =>
            finish(result, "최근 ERP 반영 전 상태로 복원했습니다."))}>복원하기</Button>
        </DialogFooter>
      </> : <>
        <p className="text-sm">ERP 조회 강사 <strong>{teacher || "미등록"}</strong>{source && <span className="ml-3 text-muted-foreground">{range.startDate} ~ {range.endDate}</span>}</p>
        {!source && <>
          <form className="space-y-3" onSubmit={event => { event.preventDefault(); fetchOrders(); }}>
            <fieldset disabled={!!busy} className="min-w-0 space-y-2">
              <legend className="font-medium">조회 기간 (결제완료일시 기준)</legend>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="grid gap-1.5">시작일<Input type="date" required max={range.endDate || undefined} value={range.startDate} onChange={e => setRange({ ...range, startDate: e.target.value })} /></label>
                <label className="grid gap-1.5">종료일<Input type="date" required min={range.startDate || undefined} value={range.endDate} onChange={e => setRange({ ...range, endDate: e.target.value })} /></label>
              </div>
            </fieldset>
            {!teacher && <p className="text-sm text-muted-foreground">강의 기본정보에 강사명을 입력해 주세요.</p>}
            <Button type="submit" disabled={!!busy || !teacher}>주문 조회</Button>
          </form>
          {infoError && <div role="alert" className="space-y-2"><p className="text-destructive">{infoError}</p><Button type="button" size="sm" variant="outline" disabled={!!busy} onClick={() => selectCourse(courseId)}>최근 반영 내역 다시 조회</Button></div>}
          {latest && <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
            <span className="text-muted-foreground">최근 ERP 반영 · {latestTime}</span>
            <Button type="button" size="sm" variant="outline" disabled={!!busy} onClick={() => setConfirmRestore(true)}><History />반영 전으로 복원</Button>
          </div>}
        </>}
        {source && !review && <>
          <fieldset className="min-w-0 space-y-2" disabled={!!busy}>
            <legend className="font-semibold">이 강의에 반영할 주문항목</legend>
            <p className="text-muted-foreground">조회 {count(source.preview.totalCount)}건 · 선택 {count(selectedCount)}건</p>
            {source.preview.products.length ? <div className="max-h-[38dvh] divide-y overflow-auto rounded-md border">
              {source.preview.products.map(item => <label key={item.name} className="flex cursor-pointer items-center gap-3 p-3">
                <Checkbox checked={selectedProducts.has(item.name)} disabled={!!busy} onCheckedChange={checked => setProducts(current => checked === true ? [...current, item.name] : current.filter(name => name !== item.name))} />
                <span className="min-w-0 flex-1 wrap-anywhere">{item.name}</span><span className="shrink-0 tabular-nums">{count(item.count)}건</span>
              </label>)}
            </div> : <p>선택한 기간에 이 강사의 주문이 없습니다.</p>}
          </fieldset>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={!!busy} onClick={() => setSource(null)}>조회 기간 변경</Button>
            <Button type="button" disabled={!!busy || !selectedCount || !source.token} onClick={() => void run<OrderReview>("review", { token: source.token, products }, setReview)}>변경 내역 확인</Button>
          </DialogFooter>
        </>}
        {source && review && <>
          <ReviewDetails review={review} busy={!!busy} onMore={loadMoreChanges} />
          <DialogFooter>
            <Button type="button" variant="outline" disabled={!!busy} onClick={() => setReview(null)}>주문항목 다시 선택</Button>
            <Button type="button" disabled={!!busy} onClick={() => void run<ImportResult>("apply", { token: source.token, products, reviewToken: review.review.token }, result =>
              finish(result, result.unchanged ? "이미 최신 주문내역입니다." : `ERP 주문 ${count(result.savedCount ?? selectedCount)}건을 반영했습니다.`))}>ERP 주문 반영</Button>
          </DialogFooter>
        </>}
      </>)}
    </DialogContent>
  </Dialog>;
}
