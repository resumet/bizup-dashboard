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
  const [connecting, setConnecting] = useState(false);

  function generateSecret() {
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    setSecret(Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join(""));
  }

  async function connect(event: FormEvent) {
    event.preventDefault();
    event.stopPropagation();
    if (connecting) return;
    setConnecting(true);
    try {
      const response = await fetch("/api/admin/course-chat-form", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: url.trim(), secret: secret.trim() }),
      });
      const body = await response.json();
      if (!response.ok || !body.configured) throw new Error(body.message || "공용 설문 연결을 확인하지 못했습니다.");
      toast("공용 설문 생성을 연결했습니다.");
      onConnected();
    } catch (error) {
      toast(error instanceof Error ? error.message : "공용 설문을 연결하지 못했습니다.", { tone: "error" });
    } finally {
      setConnecting(false);
    }
  }

  return <Dialog open onOpenChange={open => { if (!open && !connecting) onClose(); }}>
    <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
      <DialogHeader>
        <DialogTitle>공용 설문 생성 연결</DialogTitle>
        <DialogDescription>{configured ? "현재 공용 설문이 연결되어 있습니다. 연결을 변경하려면 새 배포 주소와 연결 키를 등록하세요."
          : "운영용 Google 계정으로 한 번 연결하면 담당자들이 강의 화면에서 설문을 만들 수 있습니다."}</DialogDescription>
      </DialogHeader>
      <form onSubmit={connect} className="space-y-5">
        <ol className="list-decimal space-y-5 pl-5">
          <li className="space-y-2">
            <p>설문과 시트를 보관할 Google 계정에서 새 Apps Script 프로젝트를 열고 아래 코드를 붙여넣어 저장하세요.</p>
            <Textarea readOnly aria-label="공용 Apps Script 코드" value={code} className="h-24 min-h-20 field-sizing-fixed font-mono text-xs" />
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => void copyText(code, "공용 스크립트를 복사했습니다.")}><Copy />코드 복사</Button>
              <Button type="button" variant="outline" size="sm" asChild><a href="https://script.google.com/home/projects/create" target="_blank" rel="noopener noreferrer"><ExternalLink />Apps Script 열기</a></Button>
            </div>
          </li>
          <li className="space-y-2">
            <p>연결 키를 만든 뒤 Google의 <strong>프로젝트 설정 → 스크립트 속성</strong>에 이름 <code>BIZUP_FORM_SECRET</code>, 값은 복사한 키로 저장하세요. 기존 프로젝트라면 등록해 둔 키를 입력하세요.</p>
            <Label htmlFor="form-web-app-key">연결 키</Label>
            <div className="flex flex-wrap gap-2">
              <Input id="form-web-app-key" type="password" autoComplete="new-password" required minLength={32} value={secret}
                disabled={connecting} onChange={event => setSecret(event.target.value)} className="min-w-28 flex-1" />
              <Button type="button" size="sm" variant="outline" disabled={connecting} onClick={generateSecret}>새 키 생성</Button>
              <Button type="button" size="sm" variant="outline" disabled={!secret || connecting} onClick={() => void copyText(secret, "연결 키를 복사했습니다.")}><Copy />키 복사</Button>
            </div>
          </li>
          <li className="space-y-2">
            <p>Google의 <strong>배포 → 새 배포 → 웹 앱</strong>에서 실행 사용자는 <strong>나</strong>, 액세스 권한은 <strong>모든 사용자</strong>로 선택하세요. 배포 후 권한을 승인하고 웹 앱 URL을 입력하세요.</p>
            <Label htmlFor="form-web-app-url">웹 앱 URL</Label>
            <Input id="form-web-app-url" required type="url" value={url} disabled={connecting} onChange={event => setUrl(event.target.value)}
              placeholder="https://script.google.com/macros/s/…/exec" />
          </li>
        </ol>
        <Button type="submit" disabled={connecting || !url.trim() || secret.trim().length < 32}>{connecting ? "연결 확인 중" : "연결 확인 및 저장"}</Button>
      </form>
    </DialogContent>
  </Dialog>;
}
