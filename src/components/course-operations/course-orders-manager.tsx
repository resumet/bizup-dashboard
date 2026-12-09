"use client";
import { GroupedNumberInput } from "@/components/ui/grouped-number-input";
import { useEffect, useMemo, useState } from "react";
import { ChevronDown, Loader2, RefreshCw, Upload, Users } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { filterCourseOrders, hasActualPayment, isAwaitingDeposit, summarizeCourseOrderOverview } from "@/lib/course-orders/filter";
import { shortestSelectedCourseName } from "@/lib/course-orders/parse";
import { countCompletedOrdersBeforeWebinar, createOrderStudentRoster, formatCourseOrderPhones } from "@/lib/course-orders/student-roster";
import { PaidRosterChangesDialog } from "./paid-roster-changes-dialog";
import { DepositMessageDialog, type DepositPanel } from "./deposit-message-dialog";
import { MessageDialog } from "@/components/jobs/roster-detail-client";
import { EMPTY_ROSTER_FILTERS, type RosterRow } from "@/lib/jobs/types";
import type { RosterPreview } from "@/lib/course-orders/reconcile-roster";
import {
  EMPTY_ORDER_FILTERS, ORDER_CATEGORY_FILTERS,
  type CourseOrder, type CourseOrderFilters, type CourseOrderPreview, type CourseOrdersResponse,
} from "@/lib/course-orders/types";
import { toast } from "@/components/ui/toast";

const money = (value: number) => `${value.toLocaleString("ko-KR", { maximumFractionDigits: 2 })}원`;
const PAGE_SIZE = 50;
const ORDER_VIEWS = [
  { key: "all", label: "전체주문", scope: "전체", empty: "저장된 주문 내역이 없습니다. 위에서 주문결제 엑셀을 가져오세요." },
  { key: "paid", label: "실제결제", scope: "실제결제", empty: "실제 결제금액이 남아 있는 주문이 없습니다." },
  { key: "awaitingDeposit", label: "입금대기", scope: "입금대기", empty: "입금대기인 주문이 없습니다. 입금대기 내역이 포함된 주문결제 엑셀을 가져오면 여기에 표시됩니다." },
] as const;
const COLUMNS: Array<{ key: keyof CourseOrder; label: string; money?: boolean }> = [
  { key: "paymentCompletedAt", label: "결제완료일시" },
  { key: "productName", label: "주문항목명" }, { key: "optionName", label: "옵션명" },
  { key: "memberName", label: "회원명" }, { key: "phone", label: "휴대전화번호" },
  { key: "email", label: "이메일" }, { key: "paymentAmount", label: "결제금액", money: true },
  { key: "refundAmount", label: "환불금액", money: true }, { key: "currentAmount", label: "현 결제금액", money: true },
  { key: "status", label: "주문상태" }, { key: "paymentMethod", label: "결제방법" },
  { key: "rs", label: "RS" }, { key: "adMedia", label: "트래킹 광고 매체" },
  { key: "inflowType", label: "트래킹 유입 구분" }, { key: "paymentId", label: "결제ID" },
  { key: "paymentDate", label: "결제일" }, { key: "refundDate", label: "환불일" },
];
const SELECT_CLASS = "h-10 w-full min-w-0 rounded-md border bg-background px-3 text-sm";

async function responseData<T>(response: Response): Promise<T> {
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.message ?? "요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.");
  if (!data) throw new Error("서버 응답을 읽지 못했습니다.");
  return data as T;
}

export function CourseOrdersManager({ courseId, courseName, onCourseNameChange, onRosterSaved, onRosterChanged }: {
  courseId: string; courseName: string; onCourseNameChange?: (name: string) => void;
  onRosterSaved?: () => void; onRosterChanged: () => void;
}) {
  const [data, setData] = useState<CourseOrdersResponse>({ orders: [], imports: [], webinarDate: "" });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<CourseOrderPreview | null>(null);
  const [products, setProducts] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [filters, setFilters] = useState<CourseOrderFilters>(EMPTY_ORDER_FILTERS);
  const [orderView, setOrderView] = useState<(typeof ORDER_VIEWS)[number]>(ORDER_VIEWS[0]);
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [depositPanel, setDepositPanel] = useState<DepositPanel | null>(null);
  const endpoint = `/api/course-operations/${courseId}/orders`;

  useEffect(() => {
    const controller = new AbortController();
    fetch(endpoint, { cache: "no-store", signal: controller.signal })
      .then(responseData<CourseOrdersResponse>)
      .then((result) => { setData(result); setLoadError(""); })
      .catch((reason: unknown) => { if (!controller.signal.aborted) setLoadError(reason instanceof Error ? reason.message : "주문 내역을 불러오지 못했습니다."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [endpoint, reload]);

  const ordersByView = useMemo(() => ({
    all: data.orders,
    paid: data.orders.filter(hasActualPayment),
    awaitingDeposit: data.orders.filter(isAwaitingDeposit),
  }), [data.orders]);
  const scopedOrders = ordersByView[orderView.key];
  const filtered = useMemo(() => filterCourseOrders(scopedOrders, filters), [scopedOrders, filters]);
  const students = useMemo(() => createOrderStudentRoster(data.orders, data.webinarDate), [data.orders, data.webinarDate]);
  const beforeWebinarExcludedCount = useMemo(
    () => countCompletedOrdersBeforeWebinar(data.orders, data.webinarDate),
    [data.orders, data.webinarDate],
  );
  const overview = useMemo(() => summarizeCourseOrderOverview(data.orders), [data.orders]);
  const choices = useMemo(() => Object.fromEntries(ORDER_CATEGORY_FILTERS.map(([key]) =>
    [key, [...new Set(scopedOrders.map((row) => row[key]))].sort((a, b) => a.localeCompare(b, "ko-KR"))],
  )), [scopedOrders]);
  const selectedCount = preview?.products.reduce((sum, product) => sum + (products.has(product.name) ? product.count : 0), 0) ?? 0;
  const selectedCourseName = shortestSelectedCourseName(products);
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const visible = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  function changeFilters(next: CourseOrderFilters) { setFilters(next); setPage(1); }
  function refresh() { setLoading(true); setReload((value) => value + 1); }

  const [savingRoster, setSavingRoster] = useState(false);
  const [rosterPreview, setRosterPreview] = useState<(RosterPreview & { orderIds: string[] }) | null>(null);
  const [newStudentInvite, setNewStudentInvite] = useState<{ jobId: string; addedRows: RosterRow[] } | null>(null);
  async function saveRoster() {
    if (savingRoster) return;
    setSavingRoster(true);
    try {
      const orderIds = students.map(student => student.orderId);
      const result = await responseData<RosterPreview>(await fetch(`/api/course-operations/${courseId}/paid-students`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "preview", orderIds }),
      }));
      setRosterPreview({ ...result, orderIds });
    } catch (reason) { toast(reason instanceof Error ? reason.message : "유료수강생 명단을 조회하지 못했습니다.", { tone: "error" }); }
    finally { setSavingRoster(false); }
  }

  async function applyRoster(selectedIds: string[]) {
    if (!rosterPreview) return;
    const result = await responseData<{ jobId: string; addedRows: RosterRow[]; addedCount: number; updatedCount: number; removedCount: number; refundedCount: number; inviteError?: string }>(await fetch(`/api/course-operations/${courseId}/paid-students`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "apply", orderIds: rosterPreview.orderIds, token: rosterPreview.token, selectedIds }),
    }));
    const otherRemovals = result.removedCount - result.refundedCount;
    const changes = [
      result.addedCount && `신규 ${result.addedCount.toLocaleString("ko-KR")}건`,
      result.updatedCount && `결제정보 갱신 ${result.updatedCount.toLocaleString("ko-KR")}건`,
      result.refundedCount && `환불자 명단 반영 ${result.refundedCount.toLocaleString("ko-KR")}건`,
      otherRemovals && `제외 ${otherRemovals.toLocaleString("ko-KR")}건`,
    ].filter(Boolean);
    toast(`유료수강생 명단을 갱신했습니다. ${changes.join(" · ")}`);
    if (result.inviteError) toast(result.inviteError, { tone: "error" });
    setRosterPreview(null);
    setNewStudentInvite(result.addedRows.length ? result : null);
    onRosterChanged();
    if (!result.addedRows.length) onRosterSaved?.();
  }

  async function previewFile() {
    if (!file) return;
    setBusy(true); setPreview(null);
    try {
      const body = new FormData(); body.set("file", file);
      const result = await responseData<CourseOrderPreview>(await fetch(`${endpoint}/preview`, { method: "POST", body }));
      setPreview(result);
      setProducts(new Set(result.products.filter((product) => product.suggested).map((product) => product.name)));
    } catch (reason) { toast(reason instanceof Error ? reason.message : "엑셀을 분석하지 못했습니다.", { tone: "error" }); }
    finally { setBusy(false); }
  }

  async function save() {
    if (!file || !products.size) return;
    setBusy(true);
    try {
      const body = new FormData(); body.set("file", file); body.set("products", JSON.stringify([...products]));
      const result = await responseData<{
        savedCount: number;
        courseName?: string;
        warning?: string;
        paidRosterSync?: {
          updatedCount: number;
          removedCount: number;
          refundedCount: number;
          reviewRequiredCount: number;
          beforeWebinarExcludedCount: number;
        } | null;
      }>(await fetch(endpoint, { method: "POST", body }));
      const rosterMessages = result.paidRosterSync ? [
        result.paidRosterSync.updatedCount
          ? `기존 유료수강생 ${result.paidRosterSync.updatedCount.toLocaleString("ko-KR")}명 갱신`
          : "",
        result.paidRosterSync.refundedCount
          ? `환불자 명단 반영 ${result.paidRosterSync.refundedCount.toLocaleString("ko-KR")}건`
          : "",
        result.paidRosterSync.removedCount > result.paidRosterSync.refundedCount
          ? `기존 유료수강생 ${(result.paidRosterSync.removedCount - result.paidRosterSync.refundedCount).toLocaleString("ko-KR")}명 제외`
          : "",
        result.paidRosterSync.beforeWebinarExcludedCount
          ? `웨비나 이전 결제 ${result.paidRosterSync.beforeWebinarExcludedCount.toLocaleString("ko-KR")}건 제외`
          : "",
        result.paidRosterSync.reviewRequiredCount
          ? `확인 필요 ${result.paidRosterSync.reviewRequiredCount.toLocaleString("ko-KR")}건 유지`
          : "",
      ].filter(Boolean) : [];
      toast(`주문 ${result.savedCount.toLocaleString("ko-KR")}건을 저장했습니다. ${rosterMessages.join(" · ")}`.trim());
      if (result.warning) toast(result.warning, { tone: "error" });
      if (result.courseName) onCourseNameChange?.(result.courseName);
      if (result.paidRosterSync && (result.paidRosterSync.updatedCount || result.paidRosterSync.removedCount)) {
        setNewStudentInvite(null);
      }
      onRosterChanged();
      setPreview(null); setProducts(new Set());
      changeFilters(EMPTY_ORDER_FILTERS); refresh();
    } catch (reason) { toast(reason instanceof Error ? reason.message : "주문 내역을 저장하지 못했습니다.", { tone: "error" }); }
    finally { setBusy(false); }
  }

  return (
    <div className="space-y-5">
      {rosterPreview && <PaidRosterChangesDialog preview={rosterPreview} onClose={() => setRosterPreview(null)} onApply={applyRoster} />}
      {newStudentInvite && <Card><CardContent className="flex flex-wrap items-center gap-3 pt-6">
        <p className="text-sm">이번에 신규 추가된 수강생 {newStudentInvite.addedRows.length.toLocaleString("ko-KR")}명에게 카톡방 참여 안내를 보낼 수 있습니다.</p>
        <MessageDialog key={newStudentInvite.addedRows.map(row => row.id).join(",")} jobId={newStudentInvite.jobId} jobName={courseName}
          defaultCourseName={courseName} rows={newStudentInvite.addedRows} filteredRows={newStudentInvite.addedRows}
          selectedRows={newStudentInvite.addedRows} filters={EMPTY_ROSTER_FILTERS} mode="groupChatInvite" selectedOnly />
        <Button type="button" variant="outline" onClick={onRosterSaved}>유료수강생 명단 보기</Button>
      </CardContent></Card>}
      <Card>
        <CardHeader><CardTitle>주문 내역 가져오기</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1 space-y-2">
              <Label htmlFor="course-order-file">주문결제 목록 (.xlsx, 최대 4MB)</Label>
              <Input id="course-order-file" type="file" accept=".xlsx" disabled={busy} onChange={(event) => {
                setFile(event.target.files?.[0] ?? null); setPreview(null); setProducts(new Set());
              }} />
            </div>
            <Button type="button" onClick={previewFile} disabled={!file || busy}>
              {busy ? <Loader2 className="animate-spin" /> : <Upload />}파일 분석
            </Button>
          </div>
          {preview ? (
            <div className="space-y-3 rounded-lg border p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-semibold">이 강의에 연결할 주문항목</h3>
                  <p className="text-sm text-muted-foreground">분할결제 통합 후 전체 {preview.totalCount.toLocaleString("ko-KR")}건 · 선택 {selectedCount.toLocaleString("ko-KR")}건</p>
                </div>
                <Button type="button" variant="outline" size="sm" onClick={() => setProducts(products.size === preview.products.length ? new Set() : new Set(preview.products.map((product) => product.name)))} disabled={busy}>
                  {products.size === preview.products.length ? "전체 해제" : "전체 선택"}
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">강의명과 일치하는 항목을 우선 선택했습니다. 예약자용·신규 등 관련 항목을 확인해 추가하거나 해제하세요.</p>
              {selectedCourseName ? (
                <p className="rounded-md bg-muted p-3 text-sm">
                  저장할 강의명: <strong>{selectedCourseName}</strong>
                  <span className="mt-1 block text-xs text-muted-foreground">선택한 주문항목에서 옵션명을 제외한 가장 짧은 이름을 사용합니다. 저장 시 강의명에 반영됩니다.</span>
                </p>
              ) : null}
              <div className="max-h-80 space-y-2 overflow-y-auto">
                {preview.products.map((product) => (
                  <label key={product.name} className="flex cursor-pointer items-start gap-3 rounded-md border p-3">
                    <Checkbox className="mt-1" checked={products.has(product.name)} disabled={busy} onCheckedChange={(checked) => setProducts((current) => {
                      const next = new Set(current); if (checked === true) next.add(product.name); else next.delete(product.name); return next;
                    })} />
                    <span className="min-w-0 flex-1 break-words text-sm">{product.name}<span className="mt-1 block text-xs text-muted-foreground">옵션: {product.optionName || "옵션 없음"}{product.suggested ? " · 강의명 일치" : ""}</span></span>
                    <span className="shrink-0 text-sm tabular-nums">{product.count.toLocaleString("ko-KR")}건</span>
                  </label>
                ))}
              </div>
              <Button type="button" disabled={busy || !selectedCount || loading || Boolean(loadError)} onClick={save}>
                {busy ? <Loader2 className="animate-spin" /> : null}선택한 {selectedCount.toLocaleString("ko-KR")}건 저장
              </Button>
            </div>
          ) : null}
        </CardContent>
      </Card>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">저장된 주문 내역</h2>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" disabled={loading || busy || savingRoster || Boolean(loadError)} onClick={() => void saveRoster()}>
            {savingRoster ? <Loader2 className="animate-spin" /> : <Users />}{savingRoster ? "변경 내역 확인 중…" : "유료수강생 업데이트"}
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={refresh} disabled={loading || busy}><RefreshCw className={loading ? "animate-spin" : ""} />새로고침</Button>
        </div>
      </div>
      {beforeWebinarExcludedCount ? <Alert role="status">
        <AlertTitle>웨비나 이전 결제 제외</AlertTitle>
        <AlertDescription>결제일이 웨비나일({data.webinarDate})보다 이른 결제완료 주문 {beforeWebinarExcludedCount.toLocaleString("ko-KR")}건은 수강생 명단에 포함되지 않습니다.</AlertDescription>
      </Alert> : null}
      {loadError ? <Alert variant="destructive"><AlertTitle>주문 내역 조회 실패</AlertTitle><AlertDescription>{loadError}</AlertDescription></Alert> : null}
      {loading ? <p role="status" className="text-sm text-muted-foreground">주문 내역을 불러오는 중입니다.</p> : !loadError ? (
        <>
          <section aria-label="전체 주문 요약" className="space-y-3">
            <p className="text-sm text-muted-foreground">이 강의에 저장된 전체 주문 기준입니다.</p>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
              {([
                ["결제완료", overview.completedCount, "text-emerald-700 dark:text-emerald-400"],
                ["부분환불", overview.partialRefundCount, "text-blue-700 dark:text-blue-400"],
                ["입금대기", overview.awaitingDepositCount, "text-amber-700 dark:text-amber-400"],
                ["전액환불", overview.refundedCount, "text-rose-700 dark:text-rose-400"],
                ["전체 주문", overview.count, ""],
              ] as const).map(([label, count, color]) => <Card key={label} role="group" aria-label={`${label} 건수`}>
                <CardContent><p className="text-sm text-muted-foreground">{label}</p><p className={`mt-2 text-2xl font-semibold tabular-nums ${color}`}>{count.toLocaleString("ko-KR")}<span className="ml-1 text-sm font-normal text-muted-foreground">건</span></p></CardContent>
              </Card>)}
            </div>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
              {[
                ["현 결제금액 합계", money(overview.currentAmount), "결제완료 주문의 현 결제금액 기준"],
                ["부분환불 매출금액", money(overview.partialRefundCurrentAmount), "주문금액 − 환불금액"],
                ["전체 매출금액", money(overview.totalRevenueAmount), "현 결제금액 합계 + 부분환불 결제금액"],
                ["입금대기 합계", money(overview.awaitingDepositAmount), "입금대기 상태가 포함된 주문의 결제금액 기준"],
                ["환불금액 합계", money(overview.refundAmount), "전체 주문의 환불금액 기준 · 부분환불 포함"],
              ].map(([label, amount, description]) => <Card key={label} role="group" aria-label={label}>
                <CardContent><p className="text-sm text-muted-foreground">{label}</p><p className="mt-2 break-all text-2xl font-semibold tabular-nums">{amount}</p><p className="mt-2 text-xs text-muted-foreground">{description}</p></CardContent>
              </Card>)}
            </div>
            <p className="text-xs text-muted-foreground">전액환불은 부분환불과 구분해 집계합니다. 분할결제 등으로 여러 상태가 포함된 주문은 상태별 건수에 중복 집계될 수 있습니다.</p>
          </section>
          <Tabs value={orderView.key} onValueChange={(value) => {
            const nextView = ORDER_VIEWS.find(view => view.key === value);
            if (!nextView) return;
            setOrderView(nextView);
            changeFilters(EMPTY_ORDER_FILTERS);
          }}>
            <TabsList aria-label="주문 내역 보기">
              {ORDER_VIEWS.map(view => <TabsTrigger key={view.key} value={view.key} className="px-2 sm:px-4">
                {view.label} ({ordersByView[view.key].length.toLocaleString("ko-KR")})
              </TabsTrigger>)}
            </TabsList>
            <TabsContent value={orderView.key} className="space-y-5">
              {orderView.key === "paid" && <p className="text-sm text-muted-foreground">부분환불이나 분할결제 후에도 실제 결제금액이 남아 있는 주문을 포함합니다.</p>}
              {orderView.key === "awaitingDeposit" && <p className="text-sm text-muted-foreground">주문상태가 입금대기인 항목을 모아 보여줍니다. 분할결제 중 입금대기인 항목이 있는 주문도 포함합니다.</p>}
          <details className="group/filters rounded-xl bg-card text-card-foreground ring-1 ring-foreground/10">
            <summary className="flex cursor-pointer list-none items-center justify-between rounded-xl p-4 text-base font-medium focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
              주문 필터
              <ChevronDown aria-hidden="true" className="size-4 text-muted-foreground transition-transform group-open/filters:rotate-180" />
            </summary>
            <div className="space-y-4 px-4 pb-4 text-sm">
              <Input aria-label="주문 검색" placeholder="회원명·연락처·이메일·주문항목·결제ID 등 검색" value={filters.keyword} onChange={(event) => changeFilters({ ...filters, keyword: event.target.value })} />
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {ORDER_CATEGORY_FILTERS.map(([key, label]) => (
                  <label key={key} className="space-y-1 text-sm"><span>{label}</span>
                    <select className={SELECT_CLASS} aria-label={`${label} 필터`} value={filters.categories[key] === undefined ? "" : JSON.stringify(filters.categories[key])} onChange={(event) => changeFilters({ ...filters, categories: { ...filters.categories, [key]: event.target.value === "" ? undefined : JSON.parse(event.target.value) as string } })}>
                      <option value="">전체</option>{choices[key].map((value: string) => <option key={value} value={JSON.stringify(value)}>{value || "미입력"}</option>)}
                    </select>
                  </label>
                ))}
                <label className="space-y-1 text-sm"><span>환불 여부</span>
                  <select className={SELECT_CLASS} value={filters.refund} onChange={(event) => changeFilters({ ...filters, refund: event.target.value as CourseOrderFilters["refund"] })}>
                    <option value="all">전체</option><option value="refunded">환불 있음</option><option value="notRefunded">환불 없음</option>
                  </select>
                </label>
              </div>
              <details className="rounded-md border p-3">
                <summary className="cursor-pointer text-sm font-medium">금액·환불일 상세 필터</summary>
                <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  {([
                    ["paymentMin", "paymentMax", "결제금액"], ["refundMin", "refundMax", "환불금액"], ["currentMin", "currentMax", "현 결제금액"],
                  ] as const).map(([min, max, label]) => (
                    <fieldset key={min} className="space-y-2"><legend className="text-sm">{label} (원)</legend>
                      <GroupedNumberInput step="0.01" aria-label={`${label} 최소`} placeholder="최소" value={filters[min]} onValueChange={raw => changeFilters({ ...filters, [min]: raw })} />
                      <GroupedNumberInput step="0.01" aria-label={`${label} 최대`} placeholder="최대" value={filters[max]} onValueChange={raw => changeFilters({ ...filters, [max]: raw })} />
                    </fieldset>
                  ))}
                  <fieldset className="space-y-2"><legend className="text-sm">환불일</legend>
                    <Input type="date" aria-label="환불일 시작" value={filters.refundFrom} onChange={(event) => changeFilters({ ...filters, refundFrom: event.target.value })} />
                    <Input type="date" aria-label="환불일 종료" value={filters.refundTo} onChange={(event) => changeFilters({ ...filters, refundTo: event.target.value })} />
                  </fieldset>
                </div>
              </details>
              <Button type="button" size="sm" variant="outline" onClick={() => changeFilters(EMPTY_ORDER_FILTERS)}>필터 초기화</Button>
            </div>
          </details>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground">조회 {filtered.length.toLocaleString("ko-KR")}건 / {orderView.scope} {scopedOrders.length.toLocaleString("ko-KR")}건</p>
            {orderView.key === "awaitingDeposit" && <div className="ml-auto flex flex-wrap justify-end gap-2">
              <Button variant="outline" onClick={() => setDepositPanel({ mode: "history" })}>문자 발송내역</Button>
              <Button disabled={!filtered.length} onClick={() => setDepositPanel({ mode: "preview" })}>입금대기자 문자보내기</Button>
            </div>}
          </div>
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <Table aria-label={`${orderView.scope} 주문 내역`}>
                <TableHeader><TableRow>{COLUMNS.map((column) => <TableHead key={column.key} className={column.money ? "text-right" : ""}>{column.label}</TableHead>)}</TableRow></TableHeader>
                <TableBody>{visible.map((row) => <TableRow key={row.id}>{COLUMNS.map((column) => {
                  const value = row[column.key];
                  let display = value || "-";
                  if (column.money) display = money(Number(value));
                  if (column.key === "phone") display = formatCourseOrderPhones(row.phone);
                  if (column.key === "paymentCompletedAt") display = row.paymentCompletedAt?.replace("T", " ") || "—";
                  if (column.key === "paymentCompletedAt" && isAwaitingDeposit(row)) return <TableCell key={column.key}>
                    <div className="grid justify-items-start gap-1">{row.paymentCompletedAt && <span>{display}</span>}
                      <Button size="sm" variant="outline" onClick={() => setDepositPanel({ mode: "account", row })}>{row.deposit ? "입금 계좌 수정" : "입금 계좌 입력"}</Button>
                    </div>
                  </TableCell>;
                  return <TableCell key={column.key} className={column.money ? "text-right tabular-nums" : column.key === "productName" ? "min-w-72 max-w-96 whitespace-normal" : ""}>{display}</TableCell>;
                })}</TableRow>)}</TableBody>
              </Table>
            </div>
            {!filtered.length ? <p className="p-10 text-center text-sm text-muted-foreground">{scopedOrders.length ? "조건에 맞는 주문이 없습니다." : orderView.empty}</p> : null}
            <div className="flex items-center justify-between gap-3 border-t p-4 text-sm">
              <span>{currentPage} / {pageCount.toLocaleString("ko-KR")}페이지 · 페이지당 {PAGE_SIZE.toLocaleString("ko-KR")}건</span>
              <div className="flex gap-2"><Button variant="outline" size="sm" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>이전</Button><Button variant="outline" size="sm" disabled={currentPage >= pageCount} onClick={() => setPage(currentPage + 1)}>다음</Button></div>
            </div>
          </Card>
            </TabsContent>
          </Tabs>
          {depositPanel && <DepositMessageDialog key={depositPanel.mode} panel={depositPanel} courseId={courseId} courseName={courseName} orders={filtered}
            close={() => setDepositPanel(null)}
            saved={(id, deposit, updatedAt) => setData(current => ({ ...current, orders: current.orders.map(row => row.id === id ? { ...row, deposit, updatedAt } : row) }))} />}
          {data.imports.length ? <Card><CardHeader><CardTitle className="text-base">최근 가져오기 이력</CardTitle></CardHeader><CardContent><ul className="space-y-2 text-sm">{data.imports.map((item) => <li key={item.id} className="flex flex-wrap justify-between gap-2"><span className="break-all">{item.fileName} · {item.rowCount.toLocaleString("ko-KR")}건</span><span className="text-muted-foreground">{new Date(item.createdAt).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })}</span></li>)}</ul></CardContent></Card> : null}
        </>
      ) : null}
    </div>
  );
}
