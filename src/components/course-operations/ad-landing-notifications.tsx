"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";

const labels = { alimtalk: "알림톡", lms: "문자(LMS)" };
type Action = keyof typeof labels | "save";

export function AdLandingNotifications({ courseId, initial }: {
  courseId: string;
  initial: { alimtalk: boolean; lms: boolean; code: string };
}) {
  const [settings, setSettings] = useState(initial);
  const [pending, setPending] = useState<Action | null>(null);
  async function submit(action: Action) {
    if (pending || (action !== "save" && !confirm(`010-2378-7490으로 ${labels[action]}을 실제 발송할까요?`))) return;
    setPending(action);
    try {
      const response = await fetch(`/api/course-operations/${courseId}/ad-landings/notifications`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...settings, action }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message);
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
    {(["alimtalk", "lms"] as const).map(channel => <div key={channel} className="flex items-center justify-between gap-2">
      <label className="flex items-center gap-2"><input type="checkbox" checked={settings[channel]}
        onChange={event => setSettings({ ...settings, [channel]: event.target.checked })} />{labels[channel]}</label>
      <Button variant="outline" size="sm" onClick={() => submit(channel)}>
        {pending === channel ? "접수 중" : labels[channel] + " 테스트"}
      </Button>
    </div>)}
  </fieldset>;
}
