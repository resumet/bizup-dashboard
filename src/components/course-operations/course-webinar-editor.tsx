"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { GroupedNumberInput } from "@/components/ui/grouped-number-input";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { emptyWebinarMetrics, formatPeakDuration, parsePeakDuration, isAutomaticWebinarField, parseEditableWebinarMetrics, webinarFields, type WebinarField, type WebinarRecord } from "@/lib/course-webinars/metrics";
import { toast, ToastNotice } from "@/components/ui/toast";

type Draft = Record<WebinarField, string>;
const toDraft = (record: ReturnType<typeof emptyWebinarMetrics>): Draft => Object.fromEntries(webinarFields.map(({ key }) => [key, key === "hours_to_peak" ? formatPeakDuration(record[key]) : record[key]?.toString() ?? ""])) as Draft;

export function CourseWebinarEditor({ courseId }: { courseId: string }) {
  const [draft, setDraft] = useState(() => toDraft(emptyWebinarMetrics()));
  const [saved, setSaved] = useState(() => toDraft(emptyWebinarMetrics()));
  const [version, setVersion] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reload, setReload] = useState(0);
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/course-operations/${courseId}/webinar${reload ? "?update=1" : ""}`, { cache: "no-store", signal: controller.signal })
      .then(async response => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || "웨비나 실적을 불러오지 못했습니다.");
        const record = body.metrics as WebinarRecord | null;
        const next = toDraft(record ?? emptyWebinarMetrics());
        if (controller.signal.aborted) return;
        setDraft(body.sources ? toDraft({ ...record, ...body.sources }) : next);
        setSaved(next); setVersion(record?.version ?? 0); setLoaded(true); setError("");
        if (reload) toast("최신 자료를 불러왔습니다. 변경된 실적은 저장 버튼으로 반영해 주세요.");
      }).catch(error => { if (!controller.signal.aborted) { setError(error.message); if (reload) toast(error.message, { tone: "error" }); } })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [courseId, reload]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  let preview = emptyWebinarMetrics();
  let validation = "";
  try {
    preview = { ...parseEditableWebinarMetrics({ ...draft, hours_to_peak: parsePeakDuration(draft.hours_to_peak) }),
      payment_count: draft.payment_count === "" ? null : Number(draft.payment_count),
      revenue: draft.revenue === "" ? null : Number(draft.revenue) };
  } catch (error) { validation = (error as Error).message; }
  async function save(event: React.FormEvent) {
    event.preventDefault(); setNotice(""); setError("");
    if (validation) { setError(validation); return; }
    setSaving(true);
    try {
      const response = await fetch(`/api/course-operations/${courseId}/webinar`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ metrics: preview, version }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "웨비나 실적을 저장하지 못했습니다.");
      const record = body.metrics as WebinarRecord;
      const next = toDraft(record);
      setDraft(next); setSaved(next); setVersion(record.version);
      setNotice("웨비나 실적을 저장했습니다. WORK 대시보드에 반영됩니다.");
    } catch (error) { setError(error instanceof Error ? error.message : "저장하지 못했습니다."); }
    finally { setSaving(false); }
  }
  return <div className="space-y-6">
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
        <CardTitle>웨비나 실적</CardTitle>
        <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
          {dirty && <span className="text-xs text-muted-foreground">저장하지 않은 변경사항</span>}
          <Button type="button" variant="outline" disabled={loading || saving} onClick={() => {
            if (dirty && !window.confirm("저장하지 않은 입력을 버리고 최신 자료로 업데이트할까요?")) return;
            setLoading(true); setNotice(""); setReload(value => value + 1);
          }}>{loading && reload > 0 ? "업데이트 중…" : "업데이트"}</Button>
          <Button type="submit" form="webinar-metrics" disabled={!loaded || loading || saving || Boolean(validation)}>{saving ? "저장 중…" : "웨비나 실적 저장"}</Button>
        </div>
      </CardHeader>
      <CardContent>
        {error && <p role="alert" className="mb-4 text-sm text-destructive">{error}</p>}
        <ToastNotice message={notice} onDismiss={() => setNotice("")} />
        {loading && <p role="status" className="mb-4 text-sm text-muted-foreground">웨비나 실적을 불러오는 중입니다.</p>}
        <form id="webinar-metrics" onSubmit={save}>
          <fieldset disabled={!loaded || loading || saving} className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {webinarFields.map(field => <div key={field.key} className="space-y-2">
              <Label htmlFor={`webinar-${field.key}`}>{field.label}{field.key !== "hours_to_peak" && ` (${field.unit})`}</Label>
              {field.key === "hours_to_peak" ? <Input id="webinar-hours_to_peak" value={draft.hours_to_peak} placeholder="예: 1시간 25분"
                onChange={event => setDraft({ ...draft, hours_to_peak: event.target.value })}
                onBlur={() => {
                  try { setDraft({ ...draft, hours_to_peak: formatPeakDuration(parsePeakDuration(draft.hours_to_peak)) }); }
                  catch { /* Keep the input for correction. */ }
                }} /> : <GroupedNumberInput id={`webinar-${field.key}`} readOnly={isAutomaticWebinarField(field.key)} min={0} max={field.max}
                step={field.key === "revenue" ? "0.01" : 1} value={draft[field.key]} placeholder="미입력"
                onValueChange={value => { setDraft(current => ({ ...current, [field.key]: value })); setNotice(""); }} />}
              {isAutomaticWebinarField(field.key) && <p className="text-xs text-muted-foreground">유료수강생 명단의 {field.key === "payment_count" ? "결제 건수" : "전체 결제금액"}를 자동으로 집계합니다.</p>}
              {field.key === "group_chat_count" && <p className="text-xs text-muted-foreground">무료 단톡방이 여러 개라면 합산 인원을 입력합니다.</p>}
            </div>)}
          </fieldset>
          {validation && <p className="mt-4 text-sm text-destructive">{validation}</p>}
        </form>
      </CardContent>
    </Card>
  </div>;
}
