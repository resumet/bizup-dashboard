"use client";

import { useState, type FormEvent } from "react";
import { Copy, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { buildChatRoomFormWebAppScript } from "@/lib/course-operations/chat-room-form-web-app";

export function ChatRoomFormConnectionDialog({ configured, onClose, onConnected, copyText }: {
  configured: boolean;
  onClose: () => void;
  onConnected: () => void;
  copyText: (value: string, message: string) => Promise<void>;
}) {
  const [code] = useState(buildChatRoomFormWebAppScript);
  const [url, setUrl] = useState("");
  const [secret, setSecret] = useState("");
  const [changingConnection, setChangingConnection] = useState(false);
  const [pending, setPending] = useState<"save" | "test-saved" | null>(null);
  const connecting = pending !== null;

  function generateSecret() {
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    setSecret(Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join(""));
  }

  async function checkConnection(action: "save" | "test-saved") {
    if (connecting) return;
    setPending(action);
    try {
      const response = await fetch("/api/admin/course-chat-form", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(action === "test-saved" ? { action } : { url: url.trim(), secret: secret.trim() }),
      });
      const body = await response.json();
      if (!response.ok || !body.configured) throw new Error(body.message || "공용 설문 연결을 확인하지 못했습니다.");
      if (action === "test-saved") {
        toast("저장된 공용 설문 연결이 정상입니다.");
      } else {
        toast("공용 설문 생성을 연결했습니다.");
        onConnected();
      }
    } catch (error) {
      toast(error instanceof Error ? error.message : "공용 설문을 연결하지 못했습니다.", { tone: "error" });
    } finally {
      setPending(null);
    }
  }

  function save(event: FormEvent) {
    event.preventDefault();
    event.stopPropagation();
    void checkConnection("save");
  }

  return <Dialog open onOpenChange={open => { if (!open && !connecting) onClose(); }}>
    <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
      <DialogHeader>
        <DialogTitle>공용 설문 생성 연결</DialogTitle>
        <DialogDescription>{configured ? "저장된 웹 앱 주소와 연결 키로 Google 연결 상태를 확인할 수 있습니다."
          : "운영용 Google 계정으로 한 번 연결하면 담당자들이 강의 화면에서 설문을 만들 수 있습니다."}</DialogDescription>
      </DialogHeader>
      {configured && <div className="flex flex-wrap gap-2">
        <Button type="button" disabled={connecting} onClick={() => void checkConnection("test-saved")}>
          {pending === "test-saved" ? "연결 확인 중" : "저장된 연결 확인"}
        </Button>
        <Button type="button" variant="outline" disabled={connecting} aria-expanded={changingConnection}
          aria-controls="course-form-connection-settings" onClick={() => setChangingConnection(!changingConnection)}>
          {changingConnection ? "연결 설정 접기" : "연결 설정 변경"}
        </Button>
      </div>}
      {(!configured || changingConnection) && <form id="course-form-connection-settings" onSubmit={save} className="space-y-5">
        <ol className="list-decimal space-y-5 pl-5">
          <li className="space-y-2">
            <p>설문과 시트를 보관할 Google 계정으로 Apps Script를 여세요. 공용 설문용 프로젝트를 선택하거나 새로 만든 뒤, <strong>편집기 → Code.gs</strong>에 아래 공용 코드 전체를 붙여넣고 저장하세요.</p>
            <Textarea readOnly aria-label="공용 Apps Script 코드" value={code} className="h-24 min-h-20 field-sizing-fixed font-mono text-xs" />
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => void copyText(code, "공용 스크립트를 복사했습니다.")}><Copy />공용 코드 복사</Button>
              <Button type="button" variant="outline" size="sm" asChild><a href="https://script.google.com/home" target="_blank" rel="noopener noreferrer"><ExternalLink />Apps Script 열기</a></Button>
            </div>
          </li>
          <li className="space-y-2">
            <p>Google 왼쪽의 <strong>프로젝트 설정(⚙) → 스크립트 속성</strong>을 여세요. 처음 등록할 때는 <strong>스크립트 속성 추가</strong>를 눌러 두 칸을 채우고 저장하세요.</p>
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded-md border p-3 text-sm">
              <dt className="font-medium">속성</dt><dd><code>BIZUP_FORM_SECRET</code></dd>
              <dt className="font-medium">값</dt><dd>아래에서 <strong>새 키 생성 → 키 복사</strong>를 누르고 붙여넣으세요.</dd>
            </dl>
            <p className="text-sm text-muted-foreground">Google에 이미 이 속성을 등록했다면 기존 값을 아래 연결 키 칸에 입력하세요.</p>
            <Label htmlFor="form-web-app-key">연결 키</Label>
            <div className="flex flex-wrap gap-2">
              <Input id="form-web-app-key" type="password" autoComplete="new-password" required minLength={32} value={secret}
                disabled={connecting} onChange={event => setSecret(event.target.value)} className="min-w-28 flex-1" />
              <Button type="button" size="sm" variant="outline" disabled={connecting} onClick={generateSecret}>새 키 생성</Button>
              <Button type="button" size="sm" variant="outline" disabled={!secret || connecting} onClick={() => void copyText(secret, "연결 키를 복사했습니다.")}><Copy />키 복사</Button>
            </div>
          </li>
          <li className="space-y-2">
            <p>처음 배포할 때는 Google에서 <strong>배포 → 새 배포 → 웹 앱</strong>을 선택하세요. 실행 사용자는 <strong>나</strong>, 액세스 권한은 <strong>모든 사용자</strong>로 설정하고 배포하세요. 권한 승인이 뜨면 승인하세요.</p>
            <details className="rounded-md border px-3 py-2 text-sm">
              <summary className="cursor-pointer font-medium">이미 배포한 웹 앱의 코드 업데이트 및 확인</summary>
              <ol className="mt-2 list-decimal space-y-1 pl-5">
                <li>위의 <strong>공용 코드 복사</strong>로 가져온 코드를 해당 프로젝트의 Code.gs에 저장하세요.</li>
                <li><strong>배포 → 배포 관리</strong>에서 사용 중인 웹 앱을 선택하고 연필 아이콘을 누르세요. <strong>버전 → 새 버전 → 배포</strong>를 선택하면 기존 웹 앱 URL에 새 코드가 반영됩니다.</li>
                <li>시크릿 창에서 그 URL을 열어 “비즈업 설문 웹 앱이 배포되어 있습니다.”가 표시되는지 확인하세요.</li>
              </ol>
            </details>
            <Label htmlFor="form-web-app-url">웹 앱 URL</Label>
            <p id="form-web-app-url-help" className="text-sm text-muted-foreground">Google 배포 화면의 웹 앱 URL을 복사하세요. 주소 끝은 <code>/exec</code>입니다.</p>
            <Input id="form-web-app-url" required type="url" value={url} disabled={connecting} onChange={event => setUrl(event.target.value)}
              aria-describedby="form-web-app-url-help" placeholder="https://script.google.com/macros/s/…/exec" />
          </li>
        </ol>
        <Button type="submit" disabled={connecting || !url.trim() || secret.trim().length < 32}>{pending === "save" ? "연결 확인 중" : "연결 확인 및 저장"}</Button>
      </form>}
    </DialogContent>
  </Dialog>;
}
