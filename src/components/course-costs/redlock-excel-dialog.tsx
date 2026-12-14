"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Loader2, UploadCloud, XCircle } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  checkRedlockChannels,
  normalizedEmail,
  parseRedlockWorksheet,
  reconcileRedlockPayers,
  redlockRowRsFee,
  summarizeRedlockChannelFees,
  type RedlockActualPayer,
  type RedlockChannelFeeSummary,
  type RedlockImportRow,
  type RedlockWorksheet,
} from "@/lib/course-costs/redlock";
import type { YoutubeRsCostDetails } from "@/lib/course-costs/types";
import { normalizeYoutubeRsMatchValue } from "@/lib/course-costs/youtube-rs";

const MAX_FILE_SIZE = 25 * 1024 * 1024;

function won(value: number | null) {
  return value === null ? "확인 필요" : `${value.toLocaleString("ko-KR")}원`;
}

const channelStatus = {
  matched: { label: "일치", variant: "default" as const },
  possible: { label: "유사 채널", variant: "secondary" as const },
  missing: { label: "엑셀 채널명 없음", variant: "destructive" as const },
  unmatched: { label: "실제 채널 미일치", variant: "destructive" as const },
};

export function RedlockExcelDialog({
  courseId,
  instructorName,
  open,
  onOpenChange,
  onApplyChannelFees,
  referenceDetails,
  referenceRsAmount,
  referenceAppearanceAmount,
}: {
  courseId: string;
  instructorName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onApplyChannelFees: (items: RedlockChannelFeeSummary[]) => void;
  referenceDetails?: YoutubeRsCostDetails | null;
  referenceRsAmount?: number | null;
  referenceAppearanceAmount?: number | null;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [parsedRows, setParsedRows] = useState<RedlockImportRow[]>([]);
  const [fileName, setFileName] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [actualChannels, setActualChannels] = useState<string[]>([]);
  const [actualPayers, setActualPayers] = useState<RedlockActualPayer[]>([]);
  const [dragActive, setDragActive] = useState(false);
  const [showMatchingPayers, setShowMatchingPayers] = useState(false);
  const rows = useMemo(
    () => checkRedlockChannels(parsedRows, actualChannels),
    [actualChannels, parsedRows],
  );

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    void fetch(`/api/course-operations/${courseId}/costs/youtube-rs`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        const body = await response.json() as { details?: YoutubeRsCostDetails; actualPayers?: RedlockActualPayer[]; message?: string };
        if (!response.ok || !body.details) throw new Error(body.message || "실제 RS 채널 정보를 불러오지 못했습니다.");
        const sourceDetails = referenceDetails ?? body.details;
        setActualChannels(sourceDetails.channels.map((channel) => channel.channelName).filter(Boolean));
        setActualPayers(Array.isArray(body.actualPayers) ? body.actualPayers : []);
      })
      .catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === "AbortError") return;
        setError(reason instanceof Error ? reason.message : "실제 RS 채널 정보를 불러오지 못했습니다.");
      });
    return () => controller.abort();
  }, [courseId, open, referenceDetails]);

  const channelFees = useMemo(() => summarizeRedlockChannelFees(rows), [rows]);
  const totalFee = useMemo(() => channelFees.reduce((total, item) => total + item.rsFee, 0), [channelFees]);
  const totalAppearanceFee = useMemo(
    () => rows.reduce((total, row) => total + (row.appearanceFee ?? 0), 0),
    [rows],
  );
  const mismatchedCount = rows.filter((row) => row.channelStatus !== "matched").length;
  const payerReconciliations = useMemo(
    () => reconcileRedlockPayers(rows, actualPayers),
    [actualPayers, rows],
  );
  const missingPayers = payerReconciliations.flatMap((item) => item.missingPayers.map((payer) => ({ channelName: item.row.rsChannelName, payer })));
  const missingEmailPayers = payerReconciliations.flatMap((item) => item.missingEmailPayers.map((payer) => ({ channelName: item.row.rsChannelName, payer })));
  const payerAmountComparisons = useMemo(() => rows.flatMap((row) => {
    if (!row.payers.length || row.rsFee === null) return [];
    const channel = referenceDetails?.channels.find((item) => normalizeYoutubeRsMatchValue(item.channelName) === normalizeYoutubeRsMatchValue(row.rsChannelName));
    const dashboardPayers = row.payers.map((payer) => {
      const email = normalizedEmail(payer.email);
      const actual = email ? actualPayers.find((item) => normalizedEmail(item.email) === email) : actualPayers.find((item) => item.name === payer.name && normalizeYoutubeRsMatchValue(item.channelName ?? "") === normalizeYoutubeRsMatchValue(row.rsChannelName));
      const current = channel?.payers.find((item) => item.name === payer.name && normalizeYoutubeRsMatchValue(item.rsLabel) === normalizeYoutubeRsMatchValue(row.rsChannelName))
        ?? (actual?.feeAmount !== undefined ? { feeAmount: actual.feeAmount } : null);
      return { payer, actual, feeAmount: current?.feeAmount ?? null };
    });
    const dashboardAmount = dashboardPayers.every((item) => item.feeAmount !== null)
      ? dashboardPayers.reduce((total, item) => total + (item.feeAmount ?? 0), 0)
      : null;
    return [{ row, payerNames: row.payers.map((item) => item.name).join(", "), emails: row.payers.map((item) => item.email).join(", "), dashboardAmount, matches: row.channelStatus === "matched" && dashboardAmount !== null && Math.round(dashboardAmount) === Math.round(row.rsFee) }];
  }), [actualPayers, referenceDetails, rows]);
  const payerComparisonRows = useMemo(() => {
    const keyFor = (name: string, email: string, channelName: string) => `${normalizeYoutubeRsMatchValue(channelName)}::${normalizeYoutubeRsMatchValue(name) || normalizedEmail(email)}`;
    const redlock = rows.flatMap((row) => row.payers.map((payer) => ({ row, payer })));
    const channels = new Set(rows.map((row) => normalizeYoutubeRsMatchValue(row.rsChannelName)).filter(Boolean));
    const dashboard = actualPayers.filter((payer) => !payer.channelName || channels.has(normalizeYoutubeRsMatchValue(payer.channelName)));
    const redlockNameCounts = new Map<string, number>();
    const dashboardNameCounts = new Map<string, number>();
    redlock.forEach(({ payer }) => { const name = normalizeYoutubeRsMatchValue(payer.name); if (name) redlockNameCounts.set(name, (redlockNameCounts.get(name) ?? 0) + 1); });
    dashboard.forEach((payer) => { const name = normalizeYoutubeRsMatchValue(payer.name); if (name) dashboardNameCounts.set(name, (dashboardNameCounts.get(name) ?? 0) + 1); });
    const keys = new Set([
      ...redlock.map(({ row, payer }) => keyFor(payer.name, payer.email, row.rsChannelName)),
      ...dashboard.map((payer) => keyFor(payer.name, payer.email, payer.channelName ?? "")),
    ]);
    return [...keys].map((key) => {
      const redlockItems = redlock.filter(({ row, payer }) => keyFor(payer.name, payer.email, row.rsChannelName) === key);
      const dashboardItems = dashboard.filter((payer) => keyFor(payer.name, payer.email, payer.channelName ?? "") === key);
      const redlockFee = redlockItems.length ? redlockItems.reduce((total, item) => total + (item.payer.feeAmount ?? (item.row.payers.length === 1 ? item.row.rsFee ?? 0 : 0)), 0) : null;
      const dashboardFee = dashboardItems.length === 1 ? dashboardItems[0].feeAmount ?? null : null;
      const name = redlockItems[0]?.payer.name ?? dashboardItems[0]?.name ?? "";
      const duplicate = redlockItems.length > 1 || dashboardItems.length > 1 || (redlockNameCounts.get(normalizeYoutubeRsMatchValue(name)) ?? 0) > 1 || (dashboardNameCounts.get(normalizeYoutubeRsMatchValue(name)) ?? 0) > 1;
      const matches = dashboardItems.length === 1 && redlockItems.length >= 1 && redlockFee !== null && dashboardFee !== null && Math.round(redlockFee) === Math.round(dashboardFee);
      const compound = matches && redlockItems.length > 1;
      return { key, redlockItems, dashboardItems, redlockFee, dashboardFee, duplicate, matches, compound };
    }).sort((left, right) => (left.matches === right.matches ? (left.redlockItems[0]?.payer.name ?? left.dashboardItems[0]?.name ?? "").localeCompare(right.redlockItems[0]?.payer.name ?? right.dashboardItems[0]?.name ?? "", "ko") : left.matches ? 1 : -1));
  }, [actualPayers, rows]);

  async function readFile(file: File | undefined) {
    if (!file) return;
    setError("");
    setParsedRows([]);
    setFileName(file.name);

    if (!/\.xlsx$/iu.test(file.name)) {
      setError("레드락 정산표는 .xlsx 파일만 입력할 수 있습니다.");
      return;
    }
    if (file.size < 1 || file.size > MAX_FILE_SIZE) {
      setError("파일 크기는 25MB 이하여야 합니다.");
      return;
    }

    setLoading(true);
    try {
      const { default: readXlsxFile } = await import("read-excel-file/browser");
      const sheets = await readXlsxFile(file) as unknown as Array<{ sheet: string; data: unknown[][] }>;
      const parsed = sheets.flatMap((sheet) => parseRedlockWorksheet({
        name: sheet.sheet,
        rows: sheet.data,
      } satisfies RedlockWorksheet, instructorName));
      setParsedRows(parsed);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "레드락 엑셀을 읽지 못했습니다.");
    } finally {
      setLoading(false);
    }
  }

  function reset() {
    setParsedRows([]);
    setFileName("");
    setError("");
    if (inputRef.current) inputRef.current.value = "";
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-6xl">
        <DialogHeader>
          <DialogTitle>레드락 엑셀 입력</DialogTitle>
          <DialogDescription>
            C열 강사명이 현재 정산 강사인 {instructorName || "미입력"}과 일치하는 행만 가져옵니다. 업로드 파일은 브라우저에서만 읽고 저장하지 않습니다.
          </DialogDescription>
        </DialogHeader>

        <div className={`${dragActive ? "border-primary bg-primary/5" : ""} flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/30 p-4`}
          onDragOver={(event) => { event.preventDefault(); setDragActive(true); }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(event) => { event.preventDefault(); setDragActive(false); void readFile(event.dataTransfer.files?.[0]); }}>
          <div>
            <p className="font-medium">레드락 정산표</p>
            <p className="mt-1 text-sm text-muted-foreground">채널명과 RS 금액 열을 자동 인식해 실제 출연 채널과 대조합니다.</p>
          </div>
          <Input
            ref={inputRef}
            className="sr-only"
            type="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            onChange={(event) => void readFile(event.currentTarget.files?.[0])}
          />
          <div className="flex gap-2">
            {fileName ? <Button type="button" variant="outline" disabled={loading} onClick={reset}>초기화</Button> : null}
            <Button type="button" disabled={loading} onClick={() => inputRef.current?.click()}>
              {loading ? <Loader2 className="animate-spin" /> : <UploadCloud />}
              {fileName || "엑셀 선택"}
            </Button>
          </div>
          {dragActive ? <p className="basis-full text-sm font-medium text-primary">여기에 레드락 엑셀 파일을 놓아 주세요.</p> : null}
        </div>

        {error ? <Alert variant="destructive"><XCircle /><AlertTitle>엑셀을 확인할 수 없습니다</AlertTitle><AlertDescription>{error}</AlertDescription></Alert> : null}

        {fileName && !loading && !error ? (
          <>
            <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-6">
              <div className="rounded-xl border p-4"><p className="text-sm text-muted-foreground">가져온 항목</p><p className="mt-1 text-xl font-semibold">{rows.length.toLocaleString("ko-KR")}건</p></div>
              <div className="rounded-xl border p-4"><p className="text-sm text-muted-foreground">RS 수수료 합계</p><p className="mt-1 text-xl font-semibold tabular-nums">{won(totalFee)}</p></div>
              <div className="rounded-xl border p-4"><p className="text-sm text-muted-foreground">출연료 합계</p><p className="mt-1 text-xl font-semibold tabular-nums">{won(totalAppearanceFee)}</p></div>
              <div className="rounded-xl border p-4"><p className="text-sm text-muted-foreground">채널 확인 필요</p><p className="mt-1 text-xl font-semibold">{mismatchedCount.toLocaleString("ko-KR")}건</p></div>
              <div className="rounded-xl border p-4"><p className="text-sm text-muted-foreground">실제 명단 미등록</p><p className="mt-1 text-xl font-semibold text-destructive">{missingPayers.length.toLocaleString("ko-KR")}명</p></div>
              <div className="rounded-xl border p-4"><p className="text-sm text-muted-foreground">이메일 확인 필요</p><p className="mt-1 text-xl font-semibold">{missingEmailPayers.length.toLocaleString("ko-KR")}명</p></div>
            </div>
            {referenceRsAmount !== null && referenceRsAmount !== undefined || referenceAppearanceAmount !== null && referenceAppearanceAmount !== undefined ? (
              <div className="grid gap-3 sm:grid-cols-2">
                {referenceRsAmount !== null && referenceRsAmount !== undefined ? <ComparisonCard label="RS 비용" expected={referenceRsAmount} actual={totalFee} /> : null}
                {referenceAppearanceAmount !== null && referenceAppearanceAmount !== undefined ? <ComparisonCard label="출연료" expected={referenceAppearanceAmount} actual={totalAppearanceFee} /> : null}
              </div>
            ) : null}

            {rows.length ? (
              <div className="overflow-x-auto rounded-xl border">
                <Table>
                  <TableHeader><TableRow><TableHead>시트 · 행</TableHead><TableHead>강사</TableHead><TableHead>레드락 채널명</TableHead><TableHead>실제 RS 채널</TableHead><TableHead>대조</TableHead><TableHead className="text-right">RS 수수료</TableHead><TableHead className="text-right">출연료</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {rows.map((row) => {
                      const status = channelStatus[row.channelStatus];
                      return <TableRow key={`${row.sheetName}-${row.rowNumber}-${row.rsChannelName}`}>
                        <TableCell className="whitespace-nowrap text-muted-foreground">{row.sheetName} · {row.rowNumber.toLocaleString("ko-KR")}행</TableCell>
                        <TableCell>{row.instructorName}</TableCell>
                        <TableCell className="font-medium">{row.rsChannelName || "-"}</TableCell>
                        <TableCell>{row.matchedChannelName || "-"}</TableCell>
                        <TableCell><Badge variant={status.variant}>{status.label}</Badge></TableCell>
                        <TableCell className="text-right font-semibold tabular-nums">{won(redlockRowRsFee(row))}</TableCell>
                        <TableCell className="text-right font-semibold tabular-nums">{won(row.appearanceFee ?? null)}</TableCell>
                      </TableRow>;
                    })}
                  </TableBody>
                </Table>
              </div>
            ) : (
              <Alert><AlertTriangle /><AlertTitle>일치하는 강사 항목이 없습니다</AlertTitle><AlertDescription>C열의 강사명이 현재 정산 강사명과 같은 행만 표시합니다.</AlertDescription></Alert>
            )}
            {false && payerAmountComparisons.length ? <div className="overflow-x-auto rounded-xl border">
              <Table>
                <TableHeader><TableRow><TableHead>강사</TableHead><TableHead>RS 채널</TableHead><TableHead>결제자</TableHead><TableHead>이메일</TableHead><TableHead className="text-right">레드락 RS</TableHead><TableHead className="text-right">대시보드 RS</TableHead><TableHead>비교</TableHead></TableRow></TableHeader>
                <TableBody>{payerAmountComparisons.map(({ row, payerNames, emails, dashboardAmount, matches }) => <TableRow key={`payer-${row.sheetName}-${row.rowNumber}`} className={matches ? undefined : "bg-red-50 text-red-900 dark:bg-red-950/30 dark:text-red-200"}>
                  <TableCell>{row.instructorName}</TableCell><TableCell>{row.rsChannelName || "-"}</TableCell><TableCell>{payerNames || "-"}</TableCell><TableCell>{emails || "-"}</TableCell><TableCell className="text-right font-semibold tabular-nums">{won(row.rsFee)}</TableCell><TableCell className="text-right font-semibold tabular-nums">{dashboardAmount === null ? "-" : won(dashboardAmount)}</TableCell><TableCell><Badge variant={matches ? "default" : "destructive"}>{matches ? "일치" : "불일치"}</Badge></TableCell>
                </TableRow>)}</TableBody>
              </Table>
            </div> : null}
            {payerComparisonRows.length ? <div className="space-y-2">
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-medium">결제자별 RS 비교</p>
                <Button type="button" variant="outline" size="sm" onClick={() => setShowMatchingPayers((value) => !value)}>
                  {showMatchingPayers ? "일치 항목 접기" : `일치 항목 더보기 (${payerComparisonRows.filter((item) => item.matches).length.toLocaleString("ko-KR")})`}
                </Button>
              </div>
              <div className="overflow-x-auto rounded-xl border">
              <Table>
                <TableHeader><TableRow><TableHead colSpan={3}>대시보드 RS 결제자</TableHead><TableHead colSpan={3}>레드락 문서 결제자</TableHead><TableHead>비교</TableHead></TableRow><TableRow><TableHead>이름</TableHead><TableHead>RS 수수료</TableHead><TableHead>상태</TableHead><TableHead>이름</TableHead><TableHead>이메일</TableHead><TableHead>RS 수수료</TableHead><TableHead>비교</TableHead></TableRow></TableHeader>
                <TableBody>{payerComparisonRows.filter((item) => showMatchingPayers || !item.matches).map(({ key, redlockItems, dashboardItems, redlockFee, dashboardFee, duplicate, matches, compound }) => {
                  const dashboard = dashboardItems[0];
                  return <TableRow key={`payer-${key}`} className={matches ? undefined : "bg-red-50 text-red-900 dark:bg-red-950/30 dark:text-red-200"}>
                    <TableCell>{dashboard ? dashboard.name || "-" : "없음"}</TableCell><TableCell className="text-right tabular-nums">{dashboardFee === null ? "-" : won(dashboardFee)}</TableCell><TableCell>{dashboard ? <Badge className={dashboard.paymentStatus === "partial" ? "border-amber-200 bg-amber-100 text-amber-800 hover:bg-amber-100" : "border-blue-200 bg-blue-100 text-blue-800 hover:bg-blue-100"}>{dashboard.paymentStatus === "partial" ? "부분환불" : "결제자"}</Badge> : "-"}</TableCell>
                    <TableCell>{redlockItems.length ? redlockItems.map((item) => item.payer.name || "-").join(", ") : "없음"}</TableCell><TableCell>{redlockItems.length ? redlockItems.map((item) => item.payer.email).filter(Boolean).join(", ") || "-" : "-"}</TableCell><TableCell className="text-right tabular-nums">{redlockFee === null ? "-" : won(redlockFee)}</TableCell><TableCell><Badge className={compound ? "border-amber-300 bg-amber-100 text-amber-900 hover:bg-amber-100" : undefined} variant={matches ? "default" : "destructive"}>{matches ? compound ? "복합결제" : "일치" : duplicate ? "중복/확인" : "불일치"}</Badge></TableCell>
                  </TableRow>;
                })}</TableBody>
              </Table>
              </div>
            </div> : null}
            {missingPayers.length ? (
              <div className="rounded-xl border border-destructive/30">
                <div className="border-b bg-destructive/5 px-4 py-3">
                  <p className="font-medium">실제 결제자 목록에 없는 명단</p>
                  <p className="mt-1 text-sm text-muted-foreground">이메일 기준으로 현재 강의의 결제자 목록에 없는 레드락 결제자입니다.</p>
                </div>
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader><TableRow><TableHead>레드락 채널</TableHead><TableHead>이름</TableHead><TableHead>이메일</TableHead><TableHead>엑셀 행</TableHead></TableRow></TableHeader>
                    <TableBody>
                      {missingPayers.map(({ channelName, payer }) => <TableRow key={`${channelName}-${payer.rowNumber}-${payer.email}`}>
                        <TableCell className="font-medium">{channelName || "-"}</TableCell>
                        <TableCell>{payer.name || "-"}</TableCell>
                        <TableCell>{payer.email}</TableCell>
                        <TableCell>{payer.rowNumber.toLocaleString("ko-KR")}행</TableCell>
                      </TableRow>)}
                    </TableBody>
                  </Table>
                </div>
              </div>
            ) : null}
            {missingEmailPayers.length ? (
              <Alert>
                <AlertTriangle />
                <AlertTitle>이메일이 없어 대조하지 못한 결제자가 있습니다</AlertTitle>
                <AlertDescription>{missingEmailPayers.map(({ channelName, payer }) => `${channelName || "채널 미입력"} · ${payer.name || `${payer.rowNumber.toLocaleString("ko-KR")}행`}`).join(", ")}</AlertDescription>
              </Alert>
            ) : null}
            {mismatchedCount === 0 && rows.length ? <Alert><CheckCircle2 /><AlertTitle>실제 RS 채널명과 모두 일치합니다</AlertTitle></Alert> : null}
          </>
        ) : null}
        <DialogFooter>
          <Button type="button" variant="outline" disabled={loading} onClick={() => onOpenChange(false)}>닫기</Button>
          <Button type="button" disabled={loading || channelFees.length === 0} onClick={() => onApplyChannelFees(channelFees)}>비용 반영</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ComparisonCard({ label, expected, actual }: { label: string; expected: number; actual: number }) {
  const matches = Math.round(expected) === Math.round(actual);
  return <div className={`rounded-xl border p-4 ${matches ? "border-emerald-300 bg-emerald-50/70" : "border-destructive/30 bg-destructive/5"}`}>
    <div className="flex items-center justify-between gap-3">
      <p className="font-medium">{label}</p>
      <Badge variant={matches ? "default" : "destructive"}>{matches ? "일치" : "불일치"}</Badge>
    </div>
    <p className="mt-2 text-sm text-muted-foreground">현재 입력값 {won(expected)} · 레드락 합계 {won(actual)}</p>
  </div>;
}

