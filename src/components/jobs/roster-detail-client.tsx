"use client";
import { PaymentMethodBadge } from "@/components/jobs/payment-method";
import { PaidRosterSummaryCards } from "./paid-roster-summary-cards";
import { summarizePaidRoster } from "@/lib/jobs/paid-roster-summary";
import { refundDate } from "@/lib/jobs/refund";
import {
  buildCourseOptionInviteMap,
  isOpenableInviteLink,
  optionKey,
  optionLabel,
  validateInviteValues,
  type InviteValues,
} from "@/lib/messages/invite";
import { downloadResponseFile } from "@/lib/download-file";
import { RefundedRoster } from "@/components/jobs/refunded-roster";
import { PartialRefundRoster } from "@/components/jobs/partial-refund-roster";
import { PreviousPaidStudentDialog } from "@/components/jobs/previous-paid-student-dialog";
import { isPartialRefundRosterRow } from "@/lib/jobs/partial-refund";
import Link from "next/link";
import { RosterInviteOptionsTable } from "./roster-invite-options-table";
import { DEFAULT_ROSTER_TEST_RECIPIENT, parseRosterTestRecipient } from "@/lib/messages/test-recipient";
import { invitePreviewBody, renderMessagePreview } from "@/lib/messages/preview";
import { normalizeDirectalkVariables } from "@/lib/messages/provider/directalk-values";
import { useRouter } from "next/navigation";
import { createPortal } from "react-dom";
import { PaidRosterActionsContext } from "./paid-roster-actions-context";
import { StudentSettlementReset } from "@/components/course-operations/student-settlement-reset";
import { useContext, useEffect, useEffectEvent, useId, useMemo, useState } from "react";
import {
  Check,
  ChevronDown,
  Download,
  History,
  Loader2,
  MessageSquareText,
  Search,
  Send,
  TestTube2,
} from "lucide-react";
import { RosterUpdateDialog } from "@/components/jobs/roster-update-dialog";
import { PaymentIdButton } from "@/components/jobs/payment-id-button";
import { CourseRosterShareDialog } from "@/components/course-operations/course-roster-share-dialog";
import { PaidStudentComparisonDialog } from "@/components/course-operations/paid-student-comparison-dialog";
import { useRosterInvites } from "./use-roster-invites";
import { PaidRosterColumnOptions, usePaidRosterColumns, type PaidRosterColumn } from "@/components/jobs/paid-roster-column-options";
import { rosterRecipient } from "@/lib/jobs/linked-student";
import { resolveRosterMessageTargets } from "@/lib/messages/roster-recipients";
import { RosterAnalysisCards } from "@/components/jobs/roster-analysis-cards";
import { DeleteSelectedEnrollmentsButton } from "@/components/jobs/delete-selected-enrollments-button";
import { EnrollmentMemoInput } from "@/components/jobs/enrollment-memo-input";
import { ManualEnrollmentDialog } from "@/components/jobs/manual-enrollment-dialog";
import { ManualEnrollmentName } from "@/components/jobs/manual-enrollment-name";
import { RosterNotesCard } from "@/components/jobs/roster-notes-card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  analyzeRosterOptions,
  analyzeRosterSources,
  filterGroupChatNonParticipants,
  filterRosterRows,
  formatPhone,
  sortRosterRows,
  uniqueValues,
} from "@/lib/jobs/filter";
import {
  buildTargetContactCsv,
  targetContactCsvFileName,
} from "@/lib/jobs/target-csv";
import {
  EMPTY_ROSTER_FILTERS,
  type LinkedCourseOptionInvite,
  type RosterFilters,
  type RosterRow,
  type RosterSort,
} from "@/lib/jobs/types";
import type { CourseJobNote } from "@/lib/jobs/notes";
import {
  MESSAGE_SCOPE_LABELS,
  MESSAGE_TEMPLATE_LABELS,
  type MessageHistoryItem,
} from "@/lib/messages/types";
import { rosterSourceId } from "@/lib/messages/recipient-source";
import {
  rosterSelectionStorageKey,
  serializeRosterSelection,
} from "@/lib/messages/roster-selection-transfer";
import { toast,ToastNotice } from "@/components/ui/toast";

type Props = {
  paidRoster?: boolean;
  shareCourseId?: string;
  jobId: string;
  jobName: string;
  jobVersion: number;
  jobStatus: string;
  defaultCourseName: string;
  rows: RosterRow[];
  messageHistory: MessageHistoryItem[];
  linkedCourseOptionInvites: LinkedCourseOptionInvite[];
  hasLinkedCourse: boolean;
  currentUserId: string;
  currentUserEmail: string;
  notes: CourseJobNote[];
  notesError?: string;
  loadError?: string;
  historyError?: string;
};
type Scope = "all" | "filtered" | "selected";
const PAYER_AUDIENCES = [
  { value: "all", label: "전체인원", color: "border-blue-300 bg-blue-50 text-blue-900 peer-checked:border-blue-700 peer-checked:bg-blue-700 peer-checked:text-white" },
  { value: "selected", label: "선택인원", color: "border-emerald-300 bg-emerald-50 text-emerald-900 peer-checked:border-emerald-700 peer-checked:bg-emerald-700 peer-checked:text-white" },
  { value: "notJoined", label: "단톡방미참여인원", color: "border-violet-300 bg-violet-50 text-violet-900 peer-checked:border-violet-700 peer-checked:bg-violet-700 peer-checked:text-white" },
] as const;
type PayerAudience = (typeof PAYER_AUDIENCES)[number]["value"];
const EMPTY_OPTION_INVITES: Record<string, InviteValues> = {};

export function RosterDetailClient({
  paidRoster = false,
  shareCourseId,
  jobId,
  jobName,
  defaultCourseName,
  rows: initialRows,
  messageHistory,
  linkedCourseOptionInvites,
  hasLinkedCourse,
  currentUserId,
  currentUserEmail,
  notes,
  notesError,
  loadError,
  historyError,
}: Props) {
  const router = useRouter();
  const paidActions = useContext(PaidRosterActionsContext);
  const { hiddenColumns, setHiddenColumns } = usePaidRosterColumns(currentUserId);
  const showColumn = (column: PaidRosterColumn) => !paidRoster || !hiddenColumns.includes(column);
  const [editableRows, setRows] = useState(initialRows);
  const allRows = useMemo(() => {
    if (!paidRoster || editableRows === initialRows) return editableRows;
    // Order imports may correct a payment time without creating a new roster version.
    const paymentTimes = new Map(initialRows.map(row => [row.id, row.paymentCompletedAt]));
    return editableRows.map(row => {
      const paymentCompletedAt = paymentTimes.get(row.id);
      return row.paymentCompletedAt === paymentCompletedAt ? row : { ...row, paymentCompletedAt };
    });
  }, [editableRows, initialRows, paidRoster]);
  const paidSummary = useMemo(() => paidRoster ? summarizePaidRoster(allRows) : null, [paidRoster, allRows]);
  const partialRefundRows = useMemo(
    () => paidRoster ? sortRosterRows(allRows.filter(isPartialRefundRosterRow), "paymentDesc") : [],
    [allRows, paidRoster],
  );
  const rows = useMemo(
    () => allRows.filter((row) => !refundDate(row.values)
      && (!paidRoster || !isPartialRefundRosterRow(row))),
    [allRows, paidRoster],
  );
  const paidSummaryRows = useMemo(
    () => paidRoster ? [...rows, ...partialRefundRows] : rows,
    [paidRoster, partialRefundRows, rows],
  );
  const refundedRows = useMemo(
    () => allRows.filter((row) => refundDate(row.values) && (!paidRoster || !isPartialRefundRosterRow(row))),
    [allRows, paidRoster],
  );
  const [filters, setFilters] = useState<RosterFilters>(EMPTY_ROSTER_FILTERS);
  const defaultSort: RosterSort = paidRoster ? "paymentDesc" : "original";
  const [sort, setSort] = useState<RosterSort>(defaultSort);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [downloading, setDownloading] = useState(false);
  const [savingParticipation, setSavingParticipation] = useState<Set<string>>(
    new Set(),
  );
  const [savingExtraParticipant, setSavingExtraParticipant] = useState<
    Set<string>
  >(new Set());
  const courseName =
    defaultCourseName ||
    paidSummaryRows.find((row) => row.values.courseName)?.values.courseName ||
    "";
  const sortedRows = useMemo(() => sortRosterRows(rows, sort), [rows, sort]);
  const filteredRows = useMemo(
    () => filterRosterRows(sortedRows, filters),
    [sortedRows, filters],
  );
  const [searchTarget, setSearchTarget] = useState<{ id: string; visit: number } | null>(null);
  const revealSearchTarget = useEffectEvent((hash: string) => {
    const match = /^#enrollment-([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/iu.exec(hash);
    if (!match) {
      setSearchTarget(null);
      return;
    }
    const id = match[1].toLowerCase();
    if (rows.some(row => row.id === id) && !filteredRows.some(row => row.id === id)) {
      setFilters(EMPTY_ROSTER_FILTERS);
    }
    setSearchTarget(previous => ({ id, visit: (previous?.visit ?? 0) + 1 }));
  });
  useEffect(() => {
    const followHash = () => revealSearchTarget(window.location.hash);
    const frame = requestAnimationFrame(followHash);
    function followLink(event: MouseEvent) {
      if (event.button || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (link instanceof HTMLAnchorElement && link.target !== "_blank" && link.origin === location.origin &&
        link.pathname === location.pathname && link.search === location.search && link.hash.startsWith("#enrollment-")) {
        revealSearchTarget(link.hash);
      }
    }
    window.addEventListener("hashchange", followHash);
    window.addEventListener("popstate", followHash);
    document.addEventListener("click", followLink, true);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("hashchange", followHash);
      window.removeEventListener("popstate", followHash);
      document.removeEventListener("click", followLink, true);
    };
  }, [jobId]);
  useEffect(() => {
    if (!searchTarget) return;
    const row = document.getElementById("enrollment-" + searchTarget.id);
    const details = row?.closest("details");
    if (details) details.open = true;
    row?.scrollIntoView({ block: "center" });
  }, [searchTarget]);
  const targetId = searchTarget?.id;
  const partialTarget = targetId && partialRefundRows.some(row => row.id === targetId) ? targetId : undefined;
  const refundTarget = targetId && refundedRows.some(row => row.id === targetId) ? targetId : undefined;

  const sourceAnalysis = useMemo(() => analyzeRosterSources(paidSummaryRows), [paidSummaryRows]);
  const optionAnalysis = useMemo(() => analyzeRosterOptions(paidSummaryRows), [paidSummaryRows]);
  const selectedRows = sortedRows.filter((row) => selected.has(row.id));
  const allFilteredSelected =
    filteredRows.length > 0 &&
    filteredRows.every((row) => selected.has(row.id));
  const messageIdsToSync = messageHistory
    .filter(
      (message) =>
        !message.isTest &&
        message.provider === "directalk" &&
        (message.status === "processing" || !message.deliveryCheckedAt),
    )
    .map((message) => message.id);
  const messageIdsToSyncKey = messageIdsToSync.join(",");
  const linkedOptionInvites = useMemo(
    () =>
      buildCourseOptionInviteMap(
        paidSummaryRows.map((row) => row.values.optionName),
        linkedCourseOptionInvites,
      ),
    [linkedCourseOptionInvites, paidSummaryRows],
  );
  const linkedOptionInviteVersion = linkedCourseOptionInvites
    .map((option) => `${option.optionName}:${option.entryCode}:${option.linkName}`)
    .join("|");

  useEffect(() => {
    if (!messageIdsToSyncKey) return;
    const messageIds = messageIdsToSyncKey.split(",").filter(Boolean);
    let syncing = false;
    const sync = async () => {
      if (syncing) return;
      syncing = true;
      try {
        await Promise.allSettled(
          messageIds.map((messageId) =>
            fetch(`/api/jobs/${jobId}/messages/${messageId}/sync`, {
              method: "POST",
            }),
          ),
        );
        router.refresh();
      } finally {
        syncing = false;
      }
    };
    const timer = window.setInterval(sync, 5_000);
    return () => window.clearInterval(timer);
  }, [jobId, messageIdsToSyncKey, router]);

  function setFilter<K extends keyof RosterFilters>(
    key: K,
    value: RosterFilters[K],
  ) {
    setFilters((current) => ({ ...current, [key]: value }));
  }
  function toggleRow(id: string, checked: boolean) {
    setSelected((current) => {
      const next = new Set(current);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  }
  function toggleFiltered(checked: boolean) {
    setSelected((current) => {
      const next = new Set(current);
      filteredRows.forEach((row) => {
        if (checked) next.add(row.id);
        else next.delete(row.id);
      });
      return next;
    });
  }
  async function toggleGroupChatJoined(row: RosterRow, checked: boolean) {
    setRows((current) =>
      current.map((item) =>
        item.id === row.id ? { ...item, groupChatJoined: checked } : item,
      ),
    );
    setSavingParticipation((current) => new Set(current).add(row.id));

    try {
      const response = await fetch(`/api/jobs/${jobId}/enrollments/${row.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ groupChatJoined: checked }),
      });
      if (!response.ok) {
        const body = await response.json();
        throw new Error(
          body.message ?? "단톡방 참여 여부를 저장하지 못했습니다.",
        );
      }
    } catch (error) {
      setRows((current) =>
        current.map((item) =>
          item.id === row.id
            ? { ...item, groupChatJoined: row.groupChatJoined }
            : item,
        ),
      );
      toast(error instanceof Error
          ? error.message
          : "단톡방 참여 여부를 저장하지 못했습니다.", { tone: "error" });
    } finally {
      setSavingParticipation((current) => {
        const next = new Set(current);
        next.delete(row.id);
        return next;
      });
    }
  }
  async function toggleExtraParticipant(row: RosterRow, checked: boolean) {
    setRows((current) =>
      current.map((item) =>
        item.id === row.id ? { ...item, isExtraParticipant: checked } : item,
      ),
    );
    setSavingExtraParticipant((current) => new Set(current).add(row.id));

    try {
      const response = await fetch(`/api/jobs/${jobId}/enrollments/${row.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isExtraParticipant: checked }),
      });
      if (!response.ok) {
        const body = await response.json();
        throw new Error(
          body.message ?? "별도 추가 인원 여부를 저장하지 못했습니다.",
        );
      }
    } catch (error) {
      setRows((current) =>
        current.map((item) =>
          item.id === row.id
            ? { ...item, isExtraParticipant: row.isExtraParticipant }
            : item,
        ),
      );
      toast(error instanceof Error
          ? error.message
          : "별도 추가 인원 여부를 저장하지 못했습니다.", { tone: "error" });
    } finally {
      setSavingExtraParticipant((current) => {
        const next = new Set(current);
        next.delete(row.id);
        return next;
      });
    }
  }
  async function download(scope: "filtered" | "selected") {
    setDownloading(true);
    try {
      const response = await fetch(`/api/jobs/${jobId}/export`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scope, filters, selectedIds: [...selected] }),
      });
      if (!response.ok)
        throw new Error(
          (await response.json()).message ?? "엑셀 생성에 실패했습니다.",
        );
      await downloadResponseFile(response, paidRoster ? "유료수강생명단.xlsx" : jobName + ".xlsx");
    } catch (error) {
      toast(error instanceof Error ? error.message : "엑셀 생성에 실패했습니다.", { tone: "error" });
    } finally {
      setDownloading(false);
    }
  }

  function openGeneralMessageAutomation() {
    if (selectedRows.length === 0) return;
    if (selectedRows.length > 1_000) {
      toast("한 번에 최대 1,000명까지 선택 발송할 수 있습니다.", { tone: "error" });
      return;
    }
    const sourceId = rosterSourceId(jobId);
    const selectionKey = crypto.randomUUID();
    sessionStorage.setItem(
      rosterSelectionStorageKey(selectionKey),
      serializeRosterSelection(
        sourceId,
        selectedRows.map((row) => row.id),
        resolveRosterMessageTargets(selectedRows).map((row) => ({
          id: row.id,
          name: row.values.customerName,
          phone: row.normalizedPhone,
        })),
      ),
    );
    router.push(
      `/services/message-automation?bookId=${encodeURIComponent(sourceId)}&selectionKey=${encodeURIComponent(selectionKey)}`,
    );
  }

  if (loadError)
    return (
      <Alert variant="destructive">
        <AlertTitle>상세 명단을 불러오지 못했습니다.</AlertTitle>
        <AlertDescription>{loadError}</AlertDescription>
      </Alert>
    );
  if (allRows.length === 0 && !paidRoster)
    return (
      <Alert>
        <AlertTitle>저장된 상세 명단이 없습니다.</AlertTitle>
        <AlertDescription>
          이전에 만든 작업이라면 상세 데이터 보강 작업을 실행해야 합니다.
        </AlertDescription>
      </Alert>
    );

  const inviteButton = (
    <MessageDialog
      mode={paidRoster ? "payerInvite" : "standard"}
      jobId={jobId}
      jobName={jobName}
      defaultCourseName={defaultCourseName}
      rows={sortedRows}
      filteredRows={filteredRows}
      selectedRows={selectedRows}
      filters={filters}
      defaultOptionInvites={linkedOptionInvites}
      disabled={rows.length === 0}
    />
  );

  return (
    <div className="space-y-5">
      {targetId && !allRows.some(row => row.id === targetId) && <p role="status">현재 명단에서 검색한 수강생을 찾을 수 없습니다.</p>}
      {paidRoster ? (
        paidActions === undefined ? (
          <div className="flex flex-wrap justify-end gap-2">
            {shareCourseId && <>
              <StudentSettlementReset courseId={shareCourseId} courseName={courseName} target="paid-students"
                onReset={(_, count) => { toast("유료수강생 " + count.toLocaleString("ko-KR") + "명의 명단을 리셋했습니다."); router.refresh(); }} />
              <CourseRosterShareDialog courseId={shareCourseId} />
              <PaidStudentComparisonDialog key={shareCourseId} courseId={shareCourseId} />
            </>}
            {inviteButton}
          </div>
        ) : paidActions && createPortal(inviteButton, paidActions)
      ) : (
        <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-start">
          <div className="min-w-0">
            <h1 className="text-3xl font-semibold tracking-tight">
              {jobName}{courseName ? ` (${courseName})` : ""}
            </h1>
          </div>
          <div className="flex flex-wrap gap-2 lg:max-w-[62%] lg:justify-end">
            <MessageDialog
              key={`group-chat-invite-${linkedOptionInviteVersion}`}
              jobId={jobId}
              jobName={jobName}
              defaultCourseName={defaultCourseName}
              rows={sortedRows}
              filteredRows={filteredRows}
              selectedRows={selectedRows}
              filters={filters}
              mode="groupChatInvite"
              defaultOptionInvites={linkedOptionInvites}
              disabled={!hasLinkedCourse || rows.length === 0}
            />
            {inviteButton}
            <Button
              type="button"
              variant="outline"
              disabled={selectedRows.length === 0}
              onClick={openGeneralMessageAutomation}
            >
              <Send />
              일반 메시지 보내기
            </Button>
          </div>
        </div>
      )}
      {paidSummary && <PaidRosterSummaryCards summary={paidSummary} detailed />}
      <Card>
        {!paidRoster && (
          <CardHeader className="border-b">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <CardTitle>명단 정보 및 필터</CardTitle>
              <div className="flex flex-wrap gap-2">
                <Badge variant="outline">
                  전체 {rows.length.toLocaleString("ko-KR")}명
                </Badge>
                <Badge variant="secondary">
                  필터 결과 {filteredRows.length.toLocaleString("ko-KR")}명
                </Badge>
                <Badge variant={selected.size > 0 ? "default" : "outline"}>
                  선택 {selected.size.toLocaleString("ko-KR")}명
                </Badge>
              </div>
            </div>
          </CardHeader>
        )}
        <CardContent className="space-y-4">
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-6">
            <div className="relative">
              <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                className="pl-9"
                placeholder={paidRoster ? "이름·전화·이메일·RS·비고" : "이름·전화·이메일·추천인·비고"}
                aria-label="수강생 검색"
                value={filters.keyword}
                onChange={(event) => setFilter("keyword", event.target.value)}
              />
            </div>
            <FilterSelect
              value={filters.courseName}
              placeholder="전체 강의"
              values={uniqueValues(rows, "courseName")}
              onChange={(value) => setFilter("courseName", value)}
            />
            <FilterSelect
              value={filters.optionName}
              placeholder="전체 옵션"
              values={uniqueValues(rows, "optionName")}
              onChange={(value) => setFilter("optionName", value)}
            />
            <FilterSelect
              value={filters.source}
              placeholder={paidRoster ? "전체 RS" : "전체 유입 경로"}
              values={uniqueValues(rows, "source")}
              onChange={(value) => setFilter("source", value)}
            />
            <FilterSelect
              value={filters.adMedia}
              placeholder="전체 광고 매체"
              values={uniqueValues(rows, "adMedia")}
              onChange={(value) => setFilter("adMedia", value)}
            />
            <Select
              value={filters.groupChat}
              onValueChange={(value) =>
                setFilter("groupChat", value as RosterFilters["groupChat"])
              }
            >
              <SelectTrigger aria-label="단톡방 입장 여부">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">전체</SelectItem>
                <SelectItem value="notJoined">
                  단톡방 입장 안한 사람
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-wrap items-center gap-2 border-t pt-4">
            {paidRoster && <PaidRosterColumnOptions hiddenColumns={hiddenColumns} onChange={setHiddenColumns} />}
            <RosterUpdateDialog jobId={jobId} label={paidRoster ? "수강생 엑셀로 추가" : undefined} />
            <ManualEnrollmentDialog
              jobId={jobId}
              courseName={courseName}
              paidRoster={paidRoster}
              onAdded={(row) => setRows((current) => [...current, row])}
            />
            <DeleteSelectedEnrollmentsButton
              jobId={jobId}
              selectedIds={selectedRows.map((row) => row.id)}
            />
            <div className="flex items-center gap-2">
              <Label htmlFor={`${jobId}-roster-sort`} className="shrink-0 text-sm text-muted-foreground">
                목록 정렬
              </Label>
              <Select
                value={sort}
                onValueChange={(value) => setSort(value as RosterSort)}
              >
                <SelectTrigger id={`${jobId}-roster-sort`} className="w-48" aria-label={paidRoster ? "유료수강생 목록 정렬" : "수강생 이름 정렬"}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {paidRoster && <SelectItem value="paymentDesc">결제일시 최신순 (기본)</SelectItem>}
                  <SelectItem value="original">{paidRoster ? "등록된 순서" : "원래 목록순"}</SelectItem>
                  <SelectItem value="nameAsc">{paidRoster ? "가나다순 (가→하)" : "이름 오름차순"}</SelectItem>
                  <SelectItem value="nameDesc">{paidRoster ? "가나다 역순 (하→가)" : "이름 내림차순"}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <Button
              variant="outline"
              onClick={() => setSort(defaultSort)}
              disabled={sort === defaultSort}
            >
              {paidRoster ? "기본 정렬로" : "원래 목록대로"}
            </Button>
            <Button
              variant="outline"
              onClick={() => download("filtered")}
              disabled={downloading || filteredRows.length === 0}
            >
              {downloading ? <Loader2 className="animate-spin" /> : <Download />}
              필터 결과 엑셀
            </Button>
            <Button
              variant="outline"
              onClick={() => download("selected")}
              disabled={downloading || selected.size === 0}
            >
              <Download />
              선택 엑셀
            </Button>
          </div>
        </CardContent>
      </Card>
      <Card className="overflow-hidden">
        {paidRoster && (
          <p className="flex flex-wrap gap-x-3 px-4 text-xs tabular-nums text-muted-foreground" aria-live="polite" aria-atomic="true">
            <span>전체 {rows.length.toLocaleString("ko-KR")}명</span>
            <span>필터 결과 {filteredRows.length.toLocaleString("ko-KR")}명</span>
            <span>선택 {selectedRows.length.toLocaleString("ko-KR")}명</span>
          </p>
        )}
        <div className="overflow-x-auto">
          <Table aria-label={paidRoster ? "유료수강생 명단" : "수강생 명단"}>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10">
                  <Checkbox
                    aria-label="필터 결과 전체 선택"
                    checked={allFilteredSelected}
                    onCheckedChange={(value) => toggleFiltered(value === true)}
                  />
                </TableHead>
                {showColumn("customerName") && <TableHead>{paidRoster ? "결제자" : "고객명"}</TableHead>}
                {paidRoster && showColumn("paymentCompletedAt") && <TableHead aria-sort={sort === "paymentDesc" ? "descending" : undefined}>결제일시</TableHead>}
                {showColumn("groupChat") && <TableHead className="whitespace-nowrap text-center">
                  단톡방 참여
                </TableHead>}
                {showColumn("extraParticipant") && <TableHead className="whitespace-nowrap text-center">
                  별도 추가 인원
                </TableHead>}
                {showColumn("phone") && <TableHead>{paidRoster ? "결제자 연락처" : "연락처"}</TableHead>}
                {paidRoster && showColumn("recipient") && <TableHead>수신 수강생</TableHead>}
                {showColumn("email") && <TableHead>이메일</TableHead>}
                {showColumn("optionName") && <TableHead>옵션명</TableHead>}
                {paidRoster ? <>
                  {showColumn("paymentMethod") && <TableHead>결제방법</TableHead>}
                  {showColumn("rs") && <TableHead>RS</TableHead>}
                  {showColumn("paymentId") && <TableHead>결제ID</TableHead>}
                  {showColumn("paymentAmount") && <TableHead className="text-right">결제금액</TableHead>}
                </> : <><TableHead>추천인</TableHead><TableHead>유입 경로</TableHead><TableHead>광고 매체</TableHead></>}
                {showColumn("memo") && <TableHead>비고</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredRows.map((row) => (
                <TableRow
                  key={row.id} id={`enrollment-${row.id}`} className={targetId === row.id ? "bg-sky-100 dark:bg-sky-950" : undefined}
                  data-state={selected.has(row.id) ? "selected" : undefined}
                >
                  <TableCell>
                    <Checkbox
                      aria-label={`${row.values.customerName} 선택`}
                      checked={selected.has(row.id)}
                      onCheckedChange={(value) =>
                        toggleRow(row.id, value === true)
                      }
                    />
                  </TableCell>
                  {showColumn("customerName") && <TableCell className="font-medium">
                    <ManualEnrollmentName
                      paidRoster={paidRoster}
                      jobId={jobId}
                      enrollmentId={row.id}
                      normalizedPhone={row.normalizedPhone}
                      values={row.values}
                      onSaved={(enrollment) =>
                        setRows((current) =>
                          current.map((item) =>
                            item.id === row.id
                              ? {
                                  ...item,
                                  groupChatJoined: refundDate(enrollment.values) ? false : item.groupChatJoined,
                                  normalizedPhone: enrollment.normalizedPhone,
                                  values: enrollment.values,
                                }
                              : item,
                          ),
                        )
                      }
                    />
                    {paidRoster && <PreviousPaidStudentDialog courseId={shareCourseId ?? jobId} name={row.values.customerName} phone={row.normalizedPhone} email={row.values.email} />}
                    {targetId === row.id && row.values.studentName && row.values.studentName !== row.values.customerName && <p className="text-xs">실수강생 {row.values.studentName}</p>}
                    {row.isDuplicate && (
                      <Badge variant="secondary" className="ml-2">
                        중복
                      </Badge>
                    )}
                  </TableCell>}
                  {paidRoster && showColumn("paymentCompletedAt") && <TableCell className="whitespace-nowrap tabular-nums">{row.paymentCompletedAt?.replace("T", " ") || "—"}</TableCell>}
                  {showColumn("groupChat") && <TableCell>
                    <div className="flex justify-center">
                      <Checkbox
                        aria-label={`${row.values.customerName || "수강생"} 단톡방 참여`}
                        checked={row.groupChatJoined}
                        disabled={savingParticipation.has(row.id)}
                        onCheckedChange={(value) =>
                          toggleGroupChatJoined(row, value === true)
                        }
                      />
                    </div>
                  </TableCell>}
                  {showColumn("extraParticipant") && <TableCell>
                    <div className="flex justify-center">
                      <Checkbox
                        aria-label={`${row.values.customerName || "수강생"} 별도 추가 인원`}
                        checked={row.isExtraParticipant}
                        disabled={savingExtraParticipant.has(row.id)}
                        onCheckedChange={(value) =>
                          toggleExtraParticipant(row, value === true)
                        }
                      />
                    </div>
                  </TableCell>}
                  {showColumn("phone") && <TableCell className="font-mono text-sm">
                    {formatPhone(row.normalizedPhone)}
                  </TableCell>}
                  {paidRoster && showColumn("recipient") && <TableCell className="min-w-40">
                    {row.values.hasDifferentStudent ? <div className="space-y-1">
                      <Badge variant="secondary">수강생 연결</Badge>
                      <p className="font-medium">{rosterRecipient(row).name || "이름 확인 필요"}</p>
                      <p className="whitespace-nowrap font-mono text-xs">{formatPhone(rosterRecipient(row).phone) || "전화번호 확인 필요"}</p>
                    </div> : <span className="text-sm text-muted-foreground">결제자 본인</span>}
                  </TableCell>}
                  {showColumn("email") && <TableCell>{row.values.email || "-"}</TableCell>}
                  {showColumn("optionName") && <TableCell>{row.values.optionName || "-"}</TableCell>}
                  {paidRoster ? <>
                    {showColumn("paymentMethod") && <TableCell><PaymentMethodBadge value={row.values.paymentMethod} /></TableCell>}
                    {showColumn("rs") && <TableCell>{row.values.rs || row.values.source || "—"}</TableCell>}
                    {showColumn("paymentId") && <TableCell><PaymentIdButton value={row.values.paymentId} name={row.values.customerName} /></TableCell>}
                    {showColumn("paymentAmount") && <TableCell className="text-right tabular-nums">{row.values.paymentAmount ? `${Number(row.values.paymentAmount).toLocaleString("ko-KR")}원` : "—"}</TableCell>}
                  </> : <><TableCell>{row.values.referrer || "-"}</TableCell><TableCell>{row.values.source || "-"}</TableCell><TableCell>{row.values.adMedia || "-"}</TableCell></>}
                  {showColumn("memo") && <TableCell>
                    <EnrollmentMemoInput
                      jobId={jobId}
                      enrollmentId={row.id}
                      initialValue={row.memo}
                      studentName={row.values.customerName}
                      onSaved={(memo) =>
                        setRows((current) =>
                          current.map((item) =>
                            item.id === row.id ? { ...item, memo } : item,
                          ),
                        )
                      }
                    />
                  </TableCell>}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        {filteredRows.length === 0 && (
          <div className="py-16 text-center text-sm text-muted-foreground">
            조건에 맞는 수강생이 없습니다.
          </div>
        )}
      </Card>
      {paidRoster ? <PartialRefundRoster key={partialTarget ? searchTarget?.visit : "partial"} initialRowId={partialTarget} rows={partialRefundRows} courseId={shareCourseId ?? jobId} /> : null}
      <RefundedRoster key={refundTarget ? searchTarget?.visit : "refunded"} initialRowId={refundTarget} rows={refundedRows} courseId={shareCourseId ?? jobId} jobId={jobId} onRowSaved={(id, values) => {
        setRows(current => current.map(row => row.id === id ? { ...row, groupChatJoined: false, values } : row));
        router.refresh();
      }} />
      <RosterAnalysisCards
        sourceLabel={paidRoster ? "RS" : undefined}
        sourceItems={sourceAnalysis}
        optionItems={optionAnalysis}
        totalCount={paidSummaryRows.length}
      />
      <RosterNotesCard
        jobId={jobId}
        currentUserId={currentUserId}
        currentUserEmail={currentUserEmail}
        initialNotes={notes}
        loadError={notesError}
      />
      <MessageHistoryCard
        jobId={jobId}
        items={messageHistory}
        error={historyError}
      />
    </div>
  );
}

function FilterSelect({
  value,
  placeholder,
  values,
  onChange,
}: {
  value: string;
  placeholder: string;
  values: string[];
  onChange: (value: string) => void;
}) {
  return (
    <Select
      value={value || "__all"}
      onValueChange={(next) => onChange(next === "__all" ? "" : next)}
    >
      <SelectTrigger className="w-full">
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="__all">{placeholder}</SelectItem>
        {values.map((item) => (
          <SelectItem key={item} value={item}>
            {item}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function MessageHistoryCard({
  jobId,
  items,
  error,
}: {
  jobId: string;
  items: MessageHistoryItem[];
  error?: string;
}) {
  if (error)
    return (
      <Alert variant="destructive">
        <AlertTitle>발송 이력을 불러오지 못했습니다.</AlertTitle>
        <AlertDescription>{error}</AlertDescription>
      </Alert>
    );
  return (
    <Card className="overflow-hidden">
      <details className="group">
        <summary className="cursor-pointer list-none rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 [&::-webkit-details-marker]:hidden">
          <CardHeader className="flex flex-row items-center justify-between gap-4">
            <CardTitle className="flex items-center gap-2 text-base">
              <History className="size-4" />
              발송 이력
              <Badge variant="secondary">{items.length.toLocaleString("ko-KR")}건</Badge>
            </CardTitle>
            <ChevronDown className="size-5 text-muted-foreground transition-transform group-open:rotate-180" />
          </CardHeader>
        </summary>
        {items.length === 0 ? (
          <CardContent>
            <p className="py-8 text-center text-sm text-muted-foreground">
              아직 발송 이력이 없습니다.
            </p>
          </CardContent>
        ) : (
          <div className="overflow-x-auto border-t">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>발송 시간</TableHead>
                  <TableHead>구분</TableHead>
                  <TableHead>템플릿</TableHead>
                  <TableHead className="text-right">대상</TableHead>
                  <TableHead className="text-right">실제 성공</TableHead>
                  <TableHead className="text-right">실제 실패</TableHead>
                  <TableHead>상태</TableHead>
                  <TableHead>
                    <span className="sr-only">상세보기</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell className="whitespace-nowrap text-muted-foreground">
                      {formatDateTime(item.createdAt)}
                    </TableCell>
                    <TableCell>
                      {item.isTest ? (
                        <Badge variant="secondary">테스트</Badge>
                      ) : (
                        (MESSAGE_SCOPE_LABELS[item.targetScope] ??
                        item.targetScope)
                      )}
                    </TableCell>
                    <TableCell className="font-medium">
                      {MESSAGE_TEMPLATE_LABELS[item.templateKey]}
                    </TableCell>
                    <TableCell className="text-right font-mono">
                      {item.requestedCount.toLocaleString("ko-KR")}
                    </TableCell>
                    <TableCell className="text-right font-mono text-emerald-600">
                      {item.successCount.toLocaleString("ko-KR")}
                    </TableCell>
                    <TableCell className="text-right font-mono text-destructive">
                      {item.failedCount.toLocaleString("ko-KR")}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          item.status === "completed"
                            ? "default"
                            : item.status === "failed"
                              ? "destructive"
                              : "secondary"
                        }
                      >
                        {item.status === "completed"
                          ? "완료"
                          : item.status === "failed"
                            ? "실패"
                            : item.status === "partial_failed"
                              ? "일부 실패"
                              : "처리 중"}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Button variant="outline" size="sm" asChild>
                        <Link
                          href={`/services/course-roster/${jobId}/messages/${item.detailId}`}
                        >
                          상세보기
                        </Link>
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </details>
    </Card>
  );
}

function formatDateTime(value: string) {
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(new Date(value));
}

export function MessageDialog({
  jobId,
  jobName,
  defaultCourseName,
  rows,
  filteredRows,
  selectedRows,
  filters,
  mode = "standard",
  defaultOptionInvites = EMPTY_OPTION_INVITES,
  disabled = false,
  sendEndpoint,
  selectedOnly = false,
}: {
  jobId: string;
  jobName: string;
  defaultCourseName: string;
  rows: RosterRow[];
  filteredRows: RosterRow[];
  selectedRows: RosterRow[];
  filters: RosterFilters;
  mode?: "standard" | "groupChatInvite" | "payerInvite";
  defaultOptionInvites?: Record<string, InviteValues>;
  disabled?: boolean;
  sendEndpoint?: string;
  selectedOnly?: boolean;
}) {
  const router = useRouter();
  const isGroupChatInvite = mode === "groupChatInvite";
  const [open, setOpen] = useState(false);
  const isPayerInvite = mode === "payerInvite";
  const audienceGroup = useId();
  const [audience, setAudience] = useState<PayerAudience>("all");
  const [selectedScope, setScope] = useState<Scope>(
    selectedOnly ? "selected" : isGroupChatInvite ? "all" : "filtered",
  );
  const [selectedTemplate, setTemplate] = useState(
    isGroupChatInvite ? "paid_invite" : "paid_confirm",
  );
  const [courseName, setCourseName] = useState(defaultCourseName);
  const invites = useRosterInvites(jobId, defaultOptionInvites);
  const { optionInvites } = invites;
  const [testRecipient, setTestRecipient] = useState(DEFAULT_ROSTER_TEST_RECIPIENT);
  const [testOption, setTestOption] = useState("");
  const [filterNonParticipants, setOnlyGroupChatNonParticipants] =
    useState(isGroupChatInvite);
  const [confirmed, setConfirmed] = useState(false);
  const [sending, setSending] = useState(false);
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState("");

  const template = isPayerInvite ? "paid_invite" : selectedTemplate;
  const scope = isPayerInvite ? (audience === "selected" ? "selected" : "all") : selectedScope;
  const onlyGroupChatNonParticipants = isPayerInvite ? audience === "notJoined" : filterNonParticipants;
  const scopeTargets = scope === "all" ? rows : scope === "filtered" ? filteredRows : selectedRows;
  const payerTargets = useMemo(() => isPayerInvite && open ? {
    all: resolveRosterMessageTargets(rows),
    selected: resolveRosterMessageTargets(selectedRows),
    notJoined: resolveRosterMessageTargets(filterGroupChatNonParticipants(rows, true)),
  } : null, [isPayerInvite, open, rows, selectedRows]);
  const targets = payerTargets?.[audience] ?? resolveRosterMessageTargets(
    filterGroupChatNonParticipants(scopeTargets, onlyGroupChatNonParticipants),
  );
  const targetOptionKeys = [
    ...new Set(targets.map((row) => optionKey(row.values.optionName))),
  ];
  const allOptionKeys = useMemo(() => [...new Set(rows.map(row => optionKey(row.values.optionName)))], [rows]);
  const previewTarget = targets[0];
  const previewInvite = previewTarget && optionInvites[optionKey(previewTarget.values.optionName)];
  const previewVariables: Record<string, string> = {
    고객명: previewTarget?.values.customerName ?? "",
    강좌명: courseName.trim() || previewTarget?.values.courseName || defaultCourseName,
    ...(template === "paid_invite" ? { 입장코드: previewInvite?.entryCode.trim() ?? "", 링크명: previewInvite?.linkName.trim() ?? "" } : {}),
  };
  const previewBody = template === "paid_invite" ? invites.templates?.paid_invite : invites.templates?.paid_confirm;
  const previewLink = template === "paid_invite" ? previewInvite?.linkName.trim() ?? "" : "";
  const previewText = template === "paid_invite" ? invitePreviewBody(previewBody ?? "", previewLink) : previewBody ?? "";
  const preview = renderMessagePreview(previewText, invites.templates?.provider === "directalk"
    ? normalizeDirectalkVariables(previewVariables) : previewVariables);
  const activeTestOption = allOptionKeys.includes(testOption) ? testOption : (targetOptionKeys[0] ?? allOptionKeys[0] ?? "");
  const testInvite = optionInvites[activeTestOption];
  const parsedTestRecipient = parseRosterTestRecipient(testRecipient);
  const inviteErrors =
    template === "paid_invite"
      ? targetOptionKeys.flatMap((key) =>
          validateInviteValues(
            optionInvites[key] ?? { entryCode: "", linkName: "" },
          ).map((error) => `${optionLabel(key)}: ${error}`),
        )
      : [];
  const testInviteErrors =
    template === "paid_invite"
      ? validateInviteValues(
          testInvite ?? {
            entryCode: "",
            linkName: "",
          },
        )
      : [];
  const testCourseName =
    courseName.trim() ||
    rows.find((row) => optionKey(row.values.optionName) === activeTestOption)
      ?.values.courseName ||
    defaultCourseName.trim();

  function downloadTargetContacts() {
    if (targets.length === 0) return;

    const blob = new Blob([buildTargetContactCsv(targets)], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = targetContactCsvFileName(jobName);
    anchor.click();
    URL.revokeObjectURL(url);
  }

  async function changeOpen(nextOpen: boolean) {
    if (nextOpen) {
      if (isPayerInvite) {
        setAudience(selectedRows.length ? "selected" : "all");
        setConfirmed(false);
      }
      setOpen(true);
      void invites.load();
    } else if (!sending && !testing) {
      // Close also flushes edits made immediately before Escape or clicking outside.
      if (!invites.loaded || await invites.save()) setOpen(false);
    }
  }

  async function sendMessages() {
    setSending(true);
    setResult("");
    try {
      if (template === "paid_invite" && !await invites.save()) return;
      const response = await fetch(
        sendEndpoint ?? `/api/jobs/${jobId}/messages`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            scope,
            template,
            filters,
            selectedIds: selectedRows.map((row) => row.id),
            reviewedIds: isPayerInvite ? targets.map(row => row.id) : undefined,
            onlyGroupChatNonParticipants,
            courseName: courseName.trim(),
            optionInvites,
          }),
        },
      );
      const body = await response.json();
      if (!response.ok)
        throw new Error(body.message ?? "발송 요청에 실패했습니다.");
      toast("알림톡 발송을 요청했습니다.");
      setConfirmed(false);
      setResult("");
      setOpen(false);
      router.refresh();
    } catch (error) {
      setResult(
        error instanceof Error ? error.message : "발송 요청에 실패했습니다.",
      );
    } finally {
      setSending(false);
    }
  }

  async function sendTestMessage() {
    if ("error" in parsedTestRecipient) return;
    setTesting(true);
    setResult("");
    try {
      if (template === "paid_invite" && !await invites.save()) return;
      const response = await fetch(`/api/jobs/${jobId}/messages/test`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          template,
          courseName: testCourseName,
          recipient: parsedTestRecipient,
          optionName: template === "paid_invite" ? optionLabel(activeTestOption) : undefined,
          entryCode: testInvite?.entryCode,
          linkName: testInvite?.linkName,
        }),
      });
      const body = await response.json();
      if (!response.ok)
        throw new Error(body.message ?? "테스트 발송 요청에 실패했습니다.");
      toast("테스트 발송을 완료했습니다. 수신자 " + body.recipient);
    } catch (error) {
      toast(error instanceof Error ? error.message : "테스트 발송 요청에 실패했습니다.", { tone: "error" });
    } finally {
      setTesting(false);
    }
  }

  const inviteVariablesMissing = inviteErrors.length > 0;
  return (
    <Dialog open={open} onOpenChange={(value) => void changeOpen(value)}>
      <DialogTrigger asChild>
        <Button
          variant={isGroupChatInvite ? "secondary" : "default"}
          disabled={disabled}
          title={
            disabled
              ? "먼저 진행중 강의 보기에서 수강생 명단을 강의에 연결해 주세요."
              : undefined
          }
        >
          <MessageSquareText />
          {isGroupChatInvite
            ? "카톡방 미참여 알림톡"
            : "결제자 안내하기"}
        </Button>
      </DialogTrigger>
      <DialogContent aria-describedby={undefined} className="max-h-[min(52rem,calc(100dvh-2rem))] grid-rows-[auto_minmax(0,1fr)_auto] gap-0 overflow-hidden sm:max-w-[calc(100vw-2rem)] lg:max-w-[min(58.667rem,calc((100vw-2rem)*2/3))]">
        <DialogHeader>
          <DialogTitle>알림톡 발송</DialogTitle>
        </DialogHeader>
        <div className="my-3 grid min-h-0 min-w-0 gap-4 overflow-y-auto md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] md:overflow-hidden">
        <div className="grid min-w-0 content-start gap-4 md:overflow-y-auto md:pr-2">
          {isPayerInvite ? <>
            <fieldset className="min-w-0 space-y-2" disabled={sending || testing}>
              <legend className="sr-only">발송 대상</legend>
              <div className="flex flex-wrap gap-2">
                {PAYER_AUDIENCES.map(({ value, label, color }) => (
                  <label key={value} className="cursor-pointer">
                    <input type="radio" name={audienceGroup} value={value} className="peer sr-only"
                      checked={audience === value} onChange={() => { setAudience(value); setConfirmed(false); }} />
                    <span className={`inline-flex min-h-9 items-center gap-1 rounded-full border px-3 py-1 text-sm font-medium peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2 ${color}`}>
                      {audience === value && <Check aria-hidden="true" className="size-4" />}
                      {label} ({(payerTargets?.[value].length ?? 0).toLocaleString("ko-KR")}명)
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          </> : <>
          <div className="grid gap-2">
            <Label>발송 대상</Label>
            <Select
              value={scope}
              onValueChange={(value) => setScope(value as Scope)}
              disabled={isGroupChatInvite || selectedOnly}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">
                  전체 유효 인원 ({rows.length.toLocaleString("ko-KR")}명)
                </SelectItem>
                <SelectItem value="filtered">
                  현재 필터 결과 ({filteredRows.length.toLocaleString("ko-KR")}명)
                </SelectItem>
                <SelectItem value="selected">
                  선택한 인원 ({selectedRows.length.toLocaleString("ko-KR")}명)
                  {selectedRows.length === 1 ? " · 단일" : ""}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
          <label className="flex items-start gap-3 rounded-lg border p-3 text-sm">
            <Checkbox
              checked={onlyGroupChatNonParticipants}
              disabled={isGroupChatInvite}
              onCheckedChange={(value) =>
                setOnlyGroupChatNonParticipants(value === true)
              }
            />
            <span>
              <span className="block font-medium">
                단톡방 참여 안한 사람에게만 보내기
              </span>
              <span className="mt-0.5 block text-muted-foreground">
                선택한 발송 범위 {scopeTargets.length.toLocaleString("ko-KR")}명
                중 미참여자 {targets.length.toLocaleString("ko-KR")}명
                {onlyGroupChatNonParticipants ? " · 별도 추가 인원 제외" : ""}
              </span>
            </span>
          </label>
          <div className="grid gap-2">
            <Label>템플릿</Label>
            <Select
              value={template}
              onValueChange={setTemplate}
              disabled={isGroupChatInvite}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="paid_confirm">
                  유료강의 결제 확인 안내
                </SelectItem>
                <SelectItem value="paid_invite">
                  유료강의 결제자 초대
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
          </>}
          <div className="grid gap-2">
            <Label htmlFor="course-name">
              공통 강좌명{" "}
              <span className="text-muted-foreground">
                (비우면 행의 강의명)
              </span>
            </Label>
            <Input
              id="course-name"
              value={courseName}
              onChange={(event) => setCourseName(event.target.value)}
            />
          </div>
          {template === "paid_invite" && (
            <div className="grid min-w-0 gap-2">
              <RosterInviteOptionsTable optionKeys={allOptionKeys} invites={invites} />
              {inviteErrors.length > 0 && (
                <Alert variant="destructive">
                  <AlertTitle>초대 정보를 다시 확인해 주세요.</AlertTitle>
                  <AlertDescription className="whitespace-pre-line">
                    {inviteErrors.join("\n")}
                  </AlertDescription>
                </Alert>
              )}
            </div>
          )}
          <details className="rounded-lg border border-dashed bg-muted p-3 text-sm">
            <summary className="cursor-pointer font-medium">테스트 발송 설정</summary>
            <fieldset disabled={testing || sending} className="mt-3 grid min-w-0 gap-2">
              <div className={template === "paid_invite" ? "grid grid-cols-[minmax(0,0.85fr)_minmax(0,1.4fr)_minmax(0,1fr)] items-end gap-2" : "grid grid-cols-2 gap-2"}>
                <label className="grid min-w-0 gap-1.5"><span><span className="sr-only">테스트 수신자 </span>이름</span>
                  <Input value={testRecipient.name} maxLength={100} onChange={event => setTestRecipient({ ...testRecipient, name: event.target.value })} />
                </label>
                <label className="grid min-w-0 gap-1.5"><span><span className="sr-only">테스트 수신자 </span>전화번호</span>
                  <Input type="tel" value={testRecipient.phone} onChange={event => setTestRecipient({ ...testRecipient, phone: event.target.value })} />
                </label>
                {template === "paid_invite" && <div className="grid min-w-0 gap-1.5">
                  <Label htmlFor={audienceGroup + "-test-option"}><span><span className="sr-only">테스트에 적용할 </span>옵션</span></Label>
                  <Select value={activeTestOption} onValueChange={setTestOption} disabled={testing || sending || !allOptionKeys.length}>
                    <SelectTrigger id={audienceGroup + "-test-option"} className="w-full min-w-0"><SelectValue placeholder="옵션 없음" /></SelectTrigger>
                    <SelectContent>{allOptionKeys.map(key => <SelectItem key={key} value={key}>{optionLabel(key)}</SelectItem>)}</SelectContent>
                  </Select>
                </div>}
              </div>
              {"error" in parsedTestRecipient && <p className="text-xs text-destructive">{parsedTestRecipient.error}</p>}
              <Button
                type="button"
                className="justify-self-end"
                variant="secondary"
                onClick={sendTestMessage}
                disabled={
                  testing ||
                  sending ||
                  (template === "paid_invite" && !invites.loaded) ||
                  "error" in parsedTestRecipient ||
                  !testCourseName ||
                  testInviteErrors.length > 0
                }
              >
                {testing ? <Loader2 className="animate-spin" /> : <TestTube2 />}
                테스트 발송
              </Button>
            </fieldset>
          </details>
          <ToastNotice message={result} tone="info" onDismiss={() => setResult("")} />
        </div>
        <aside aria-label="메시지 미리보기" className="min-w-0 self-start space-y-3 rounded-lg border bg-muted/30 p-4 pb-3 md:max-h-full md:overflow-y-auto">
          {isGroupChatInvite && (
            <Button type="button" size="sm" variant="outline" disabled={!targets.length} onClick={downloadTargetContacts}>
              <Download /> 대상자 CSV 다운로드
            </Button>
          )}
          {previewTarget ? <>
            <p className="text-sm">{previewTarget.values.customerName} · {formatPhone(previewTarget.normalizedPhone)} · {optionLabel(optionKey(previewTarget.values.optionName))}</p>
            {invites.loading ? <p role="status">템플릿을 불러오는 중입니다.</p>
              : previewBody ? <div className="whitespace-pre-wrap break-words rounded-lg border bg-background p-4 text-sm leading-relaxed">{preview.content}</div>
              : <div className="space-y-3 rounded-lg border bg-background p-4 text-sm">
                  <p className="text-muted-foreground">{invites.templates ? "등록된 미리보기 본문이 없어 발송 변수만 표시합니다." : "미리보기 본문을 불러오지 못해 발송 변수만 표시합니다."}</p>
                  <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">{Object.entries(previewVariables).filter(([name]) => name !== "링크명").map(([name, value]) => <div key={name} className="contents"><dt className="text-muted-foreground">{name}</dt><dd className="break-all">{value || "미입력"}</dd></div>)}</dl>
                </div>}
            {template === "paid_invite" && (isOpenableInviteLink(previewLink)
              ? <Button asChild className="w-full bg-[#fee500] text-neutral-900 hover:bg-[#f4dc00]">
                  <a href={previewLink} target="_blank" rel="noopener noreferrer">입장링크</a>
                </Button>
              : <Button disabled className="w-full">입장링크</Button>)}

          </> : <p className="text-sm text-muted-foreground">미리보기할 발송 대상이 없습니다.</p>}
        </aside>
        </div>
        <DialogFooter className="flex-col bg-background sm:flex-col">
          {invites.error && <p role="alert" className="text-xs text-destructive">{invites.error}</p>}
          <div className="ml-auto flex items-center gap-3">
            <label className="flex cursor-pointer items-center gap-2 text-sm">
              <Checkbox checked={confirmed} onCheckedChange={value => setConfirmed(value === true)} />
              최종 발송 동의
            </label>
            <Button
              onClick={sendMessages}
              disabled={
                !confirmed ||
                sending ||
                testing ||
                (template === "paid_invite" && !invites.loaded) ||
                targets.length === 0 ||
                inviteVariablesMissing
              }
            >
              {sending ? <Loader2 className="animate-spin" /> : <Send />}최종
              발송
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
