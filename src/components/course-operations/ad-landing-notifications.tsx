"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import { editSchedule, slotLabel, type SavedRule } from "@/lib/course-ad-landings/schedule";
import { NotificationHistory } from "./notification-history";

const labels = { alimtalk: "알림톡", lms: "문자(LMS)" };
type Action = keyof typeof labels | "save" | "start" | "stop" | `preview-${keyof typeof labels}`;
type Preview = { title: string; body: string; button: string | null; link: string };

export function AdLandingNotifications({ courseId, initial, saved, initialRunning, initialRevision }: {
  courseId: string;
  initialRunning: boolean;
  initialRevision: string | null;
  saved: SavedRule[];
  initial: { alimtalk: boolean; lms: boolean; code: string; immediate: Record<keyof typeof labels,string> };
}) {
  const [settings, setSettings] = useState(initial);
  const [schedule, setSchedule] = useState(() => editSchedule(saved));
  const [running, setRunning] = useState(initialRunning);
  const [revision, setRevision] = useState(initialRevision);
  const snapshot = JSON.stringify([settings,schedule]);
  const [savedSnapshot, setSavedSnapshot] = useState(snapshot);
  const dirty = snapshot !== savedSnapshot;
  const configured = settings.alimtalk || settings.lms || schedule.some(row => row.alimtalkEnabled || row.lmsEnabled);
  const [index, setIndex] = useState(-1);
  const current = schedule[index];
  const update = (changes: Partial<typeof current>) => setSchedule(rows => rows.map((row,i) => i === index ? { ...row, ...changes } : row));
  const [pending, setPending] = useState<Action | null>(null);
  const [preview, setPreview] = useState<(Preview & { talk: boolean }) | null>(null);
  async function submit(action: Action) {
    if (pending || ((action === "alimtalk" || action === "lms") && !confirm(`010-2378-7490으로 ${labels[action]}을 실제 발송할까요?`))) return;
    if (action === "start" && !confirm("저장한 설정으로 국내매체·구글 신청자에게 실제 자동 발송을 시작할까요? 웨비나 기준 예약은 기존 신청자도 포함됩니다.")) return;
    if ((action === "stop" || (action === "save" && running)) && !confirm(
      (action === "save" ? "새 설정을 저장하고 자동 발송을 중지할까요? 저장 후 다시 시작해야 합니다." : "자동 발송을 중지할까요?") +
      "\n이미 슝에 접수된 예약은 다음 처리 때 취소를 요청합니다. 발송이 임박했거나 진행 중인 메시지는 발송될 수 있습니다."
    )) return;
    const toggle = action === "start" || action === "stop";
    setPending(action);
    try {
      const response = await fetch(`/api/course-operations/${courseId}/ad-landings/notifications`, {
        method: toggle ? "PATCH" : "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(toggle ? { action,revision } : { ...settings, action, schedule, slot: current?.slot, revision }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message);
      if (action.startsWith("preview-")) {
        setPreview({ ...result, talk: action === "preview-alimtalk" });
        return;
      }
      if (toggle || action === "save") {
        setRunning(result.running);
        setRevision(result.revision);
        if (action === "save") setSavedSnapshot(snapshot);
        toast(action === "save" ? "설정을 저장했습니다. 자동 발송은 중지 상태입니다." :
          result.running ? "자동 발송을 시작했습니다." : "자동 발송을 중지했습니다. 예약 내역에서 취소 상태를 확인하세요.");
      } else toast("슝에 테스트 발송을 접수했습니다.");
    } catch (error) {
      toast(error instanceof Error ? error.message : "요청에 실패했습니다.", { tone: "error" });
    } finally { setPending(null); }
  }
  return <fieldset disabled={!!pending} className="min-w-0 space-y-3 rounded-xl border p-5 text-sm">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-lg font-semibold">국내매체·구글 공통 자동 발송</h2>
      <span role="status" className={`rounded-full px-2.5 py-1 text-xs font-semibold ${running ? "bg-emerald-100 text-emerald-800" : "bg-muted text-muted-foreground"}`}>
        {running ? "발송 중" : "중지됨"}
      </span>
      <NotificationHistory courseId={courseId} />
      <Button size="sm" variant="outline" disabled={!!revision && !dirty} onClick={() => submit("save")}>{pending === "save" ? "저장 중" : "설정 저장"}</Button>
      <Button size="sm" variant={running ? "destructive" : "default"} disabled={!running && (!revision || dirty || !configured)}
        onClick={() => submit(running ? "stop" : "start")}>
        {pending === "start" ? "시작 중" : pending === "stop" ? "중지 중" : running ? "자동 발송 중지" : "자동 발송 시작"}
      </Button>
    </div>
    {dirty && <p className="text-sm text-amber-700">{running ? "기존 설정으로 발송 중입니다. 변경사항을 저장하면 자동 발송이 중지됩니다." : "설정을 먼저 저장한 후 자동 발송을 시작하세요."}</p>}
    <label className="flex items-center gap-3">무료 단톡방 입장코드
      <Input className="w-40" maxLength={30} placeholder="코드가 없으면 없음" value={settings.code}
        onChange={event => setSettings({ ...settings, code: event.target.value })} />
    </label>
    <div className="flex flex-wrap gap-1.5">
      {["신청 직후", ...schedule.map(row => slotLabel(row.slot))].map((label,i) => {
        const row = schedule[i-1];
        const active = row ? row.alimtalkEnabled || row.lmsEnabled : settings.alimtalk || settings.lms;
        return <Button key={label} size="sm" aria-pressed={index === i-1} variant={index === i-1 ? "default" : "outline"}
          onClick={() => setIndex(i-1)}>{active && <span aria-label="활성" className="size-2 rounded-full bg-emerald-400" />}{label}</Button>;
      })}
    </div>
    {current && current.slot !== "60" && current.slot !== "hour_before" && <label className="flex items-center gap-3">웨비나 {current.slot}일 전 (한국 시간)
      <Input className="w-36" type="time" value={current.time} onChange={e => update({ time: e.target.value })} /></label>}
    <p className="text-xs leading-relaxed text-muted-foreground">{current && current.slot !== "60" ? "기존 국내매체·구글 신청자도 포함됩니다. 지난 시점은 제외합니다." : "자동 발송 시작 이후 신규 신청자에게 적용됩니다."} 테스트는 010-2378-7490으로만 발송합니다.</p>
    {(["alimtalk", "lms"] as const).map(channel => <div key={channel} className="flex flex-wrap items-center gap-2">
      <label className="flex items-center gap-2"><input type="checkbox" checked={current ? current[`${channel}Enabled`] : settings[channel]}
        onChange={event => current ? update({ [channel + "Enabled"]: event.target.checked }) : setSettings({ ...settings, [channel]: event.target.checked })} />{labels[channel]}</label>
      <Input className="min-w-32 flex-1" aria-label={labels[channel] + " 템플릿 코드"} placeholder="슝 템플릿 코드"
        value={current ? current[channel] : settings.immediate[channel]} onChange={e => current
          ? update({ [channel]: e.target.value })
          : setSettings({ ...settings, immediate: { ...settings.immediate, [channel]: e.target.value } })} />
      <Button className="ml-auto" variant="outline" size="sm" aria-label={labels[channel] + " 미리보기"}
        onClick={() => submit(`preview-${channel}`)}>
        {pending === "preview-" + channel ? "조회 중" : "미리보기"}
      </Button>
      <Button variant="outline" size="sm" onClick={() => submit(channel)}>
        {pending === channel ? "접수 중" : labels[channel] + " 테스트"}
      </Button>
    </div>)}
    {current && <p className="text-xs leading-relaxed text-muted-foreground">정보성 텍스트 알림톡과 LMS만 지원합니다. 모든 시점이 함께 저장됩니다. 슝 예약은 발송 1분 전부터 취소할 수 없으므로 변경 후 발송 내역을 확인하세요.</p>}
    <Dialog open={!!preview} onOpenChange={open => { if (!open) setPreview(null); }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md" aria-describedby={undefined}>
        <DialogHeader><DialogTitle>{preview?.talk ? "알림톡" : "문자"} 미리보기</DialogTitle></DialogHeader>
        {preview && <div className="overflow-hidden rounded-xl border bg-background text-sm">
          {preview.talk && <div className="bg-[#fee500] px-5 py-3 font-medium text-black">카카오 알림톡</div>}
          <div className="space-y-4 break-words p-5">
            <strong className="text-lg">{preview.title}</strong>
            <div className="whitespace-pre-wrap leading-relaxed">{preview.body.split(preview.link).map((part, i) =>
              <span key={i}>{i > 0 && <a className="text-blue-600 underline" href={preview.link} target="_blank" rel="noopener noreferrer">{preview.link}</a>}{part}</span>)}</div>
            {preview.button && <div className="space-y-2 text-center">
              <Button asChild variant="outline" className="w-full"><a href={preview.link} target="_blank" rel="noopener noreferrer">{preview.button}</a></Button>
              <p className="text-xs text-muted-foreground">{preview.link}</p>
            </div>}
          </div>
        </div>}
      </DialogContent>
    </Dialog>
  </fieldset>;
}
