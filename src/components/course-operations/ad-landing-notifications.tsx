"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import { editSchedule, slotLabel, type SavedRule } from "@/lib/course-ad-landings/schedule";
import { NotificationHistory } from "./notification-history";

const labels = { alimtalk: "알림톡", lms: "문자(LMS)" };
type Action = keyof typeof labels | "save" | `preview-${keyof typeof labels}`;
type Preview = { title: string; body: string; button: string | null; link: string };

export function AdLandingNotifications({ courseId, initial, saved }: {
  courseId: string;
  saved: SavedRule[];
  initial: { alimtalk: boolean; lms: boolean; code: string; immediate: Record<keyof typeof labels,string> };
}) {
  const [settings, setSettings] = useState(initial);
  const [schedule, setSchedule] = useState(() => editSchedule(saved));
  const [index, setIndex] = useState(-1);
  const current = schedule[index];
  const update = (changes: Partial<typeof current>) => setSchedule(rows => rows.map((row,i) => i === index ? { ...row, ...changes } : row));
  const [pending, setPending] = useState<Action | null>(null);
  const [preview, setPreview] = useState<(Preview & { talk: boolean }) | null>(null);
  async function submit(action: Action) {
    if (pending || ((action === "alimtalk" || action === "lms") && !confirm(`010-2378-7490으로 ${labels[action]}을 실제 발송할까요?`))) return;
    setPending(action);
    try {
      const response = await fetch(`/api/course-operations/${courseId}/ad-landings/notifications`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...settings, action, schedule, slot: current?.slot }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message);
      if (action.startsWith("preview-")) {
        setPreview({ ...result, talk: action === "preview-alimtalk" });
        return;
      }
      toast(action === "save" ? "발송 설정을 저장했습니다." : "슝에 테스트 발송을 접수했습니다.");
    } catch (error) {
      toast(error instanceof Error ? error.message : "요청에 실패했습니다.", { tone: "error" });
    } finally { setPending(null); }
  }
  return <fieldset disabled={!!pending} className="min-w-0 space-y-3 rounded-xl border p-5 text-sm">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-lg font-semibold">국내매체·구글 공통 자동 발송</h2>
      <NotificationHistory courseId={courseId} />
      <Button size="sm" onClick={() => submit("save")}>{pending === "save" ? "저장 중" : "설정 저장"}</Button>
    </div>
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
    <p className="text-xs leading-relaxed text-muted-foreground">{current && current.slot !== "60" ? "기존 국내매체·구글 신청자도 포함됩니다. 지난 시점은 제외합니다." : "저장 이후 신규 신청자에게 적용됩니다."} 테스트는 010-2378-7490으로만 발송합니다.</p>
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
