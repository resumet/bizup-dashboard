"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";

const labels = { alimtalk: "알림톡", lms: "문자(LMS)" };
type Action = keyof typeof labels | "save" | `preview-${keyof typeof labels}`;
type Preview = { title: string; body: string; button: string | null; link: string };

export function AdLandingNotifications({ courseId, initial }: {
  courseId: string;
  initial: { alimtalk: boolean; lms: boolean; code: string };
}) {
  const [settings, setSettings] = useState(initial);
  const [pending, setPending] = useState<Action | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  async function submit(action: Action) {
    if (pending || ((action === "alimtalk" || action === "lms") && !confirm(`010-2378-7490으로 ${labels[action]}을 실제 발송할까요?`))) return;
    setPending(action);
    try {
      const response = await fetch(`/api/course-operations/${courseId}/ad-landings/notifications`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...settings, action }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message);
      if (action.startsWith("preview-")) {
        setPreview(result);
        return;
      }
      toast(action === "save" ? "발송 설정을 저장했습니다." : "슝에 테스트 발송을 접수했습니다.");
    } catch (error) {
      toast(error instanceof Error ? error.message : "요청에 실패했습니다.", { tone: "error" });
    } finally { setPending(null); }
  }
  return <fieldset disabled={!!pending} className="space-y-3 border-t pt-4 text-sm">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-semibold">신청 완료 자동 발송</h3>
      <Button size="sm" onClick={() => submit("save")}>{pending === "save" ? "저장 중" : "설정 저장"}</Button>
    </div>
    <label className="flex items-center gap-3">무료 단톡방 입장코드
      <Input className="w-40" maxLength={30} placeholder="코드가 없으면 없음" value={settings.code}
        onChange={event => setSettings({ ...settings, code: event.target.value })} />
    </label>
    <p className="text-xs text-muted-foreground">저장 후 신규 신청자에게 체크한 채널로 각각 한 번 발송합니다. 테스트는 010-2378-7490으로만 발송합니다.</p>
    {(["alimtalk", "lms"] as const).map(channel => <div key={channel} className="flex flex-wrap items-center gap-2">
      <label className="flex items-center gap-2"><input type="checkbox" checked={settings[channel]}
        onChange={event => setSettings({ ...settings, [channel]: event.target.checked })} />{labels[channel]}</label>
      <Button className="ml-auto" variant="outline" size="sm" aria-label={labels[channel] + " 미리보기"}
        onClick={() => submit(`preview-${channel}`)}>
        {pending === "preview-" + channel ? "조회 중" : "미리보기"}
      </Button>
      <Button variant="outline" size="sm" onClick={() => submit(channel)}>
        {pending === channel ? "접수 중" : labels[channel] + " 테스트"}
      </Button>
    </div>)}
    <Dialog open={!!preview} onOpenChange={open => { if (!open) setPreview(null); }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md" aria-describedby={undefined}>
        <DialogHeader><DialogTitle>신청 완료 {preview?.button ? "알림톡" : "문자"} 미리보기</DialogTitle></DialogHeader>
        {preview && <div className="overflow-hidden rounded-xl border bg-background text-sm">
          {preview.button && <div className="bg-[#fee500] px-5 py-3 font-medium text-black">카카오 알림톡</div>}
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
