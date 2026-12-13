"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { useState, type FormEvent } from "react";
import { Copy, ExternalLink, FilePlus2, RotateCcw, Save, Settings, Sheet } from "lucide-react";
import { LinkActions } from "./link-actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { buildChatRoomFormScript, buildDefaultChatRoomFormIntroduction, getChatRoomFormQuestions } from "@/lib/course-operations/chat-room-form-script";
import { getChatRoomInfoError, getChatRoomNoticeError, getQuestionFormUrlError, MAX_CHAT_ROOM_NOTICE_LENGTH, MAX_FORM_INTRODUCTION_LENGTH, type ChatRoomInfoDraft } from "@/lib/course-operations/chat-room-info";
import { buildChatRoomFormPrompt, buildChatRoomNoticeTemplate, HIGHLIGHTS_VARIABLE, renderChatRoomNotice, toChatRoomNoticeTemplate } from "@/lib/course-operations/chat-room-notice";

type CourseContext = { courseId: string; courseName: string; webinarAt: string | null };

const ConnectionDialog = dynamic(() => import("./chat-room-form-connection-dialog").then(module => module.ChatRoomFormConnectionDialog));

async function copyText(text: string, message: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast(message);
  } catch {
    toast("복사하지 못했습니다. 텍스트를 선택해 복사해 주세요.", { tone: "error" });
  }
}

function FormQuestions({ courseName }: { courseName: string }) {
  return <details className="rounded-lg border px-3 py-2 text-sm">
    <summary className="cursor-pointer font-medium">설문 문항 미리보기</summary>
    <ol className="mt-3 list-decimal space-y-3 pl-5">
      {getChatRoomFormQuestions(courseName).map(question => <li key={question.title}>
        <span>{question.title}</span>
        <span className="ml-2 text-xs text-muted-foreground">
          {question.type === "checkbox" ? "체크박스" : "단답형"} · {question.required ? "필수" : "선택"}
        </span>
        {question.helpText && <p className="mt-1 whitespace-pre-line text-muted-foreground">{question.helpText}</p>}
        {question.choices && <p className="mt-1 text-muted-foreground">{question.choices.join(" · ")}</p>}
      </li>)}
    </ol>
  </details>;
}

function SheetsFormAction({ courseName, title, introduction, onIntroductionChange, disabled }: {
  courseName: string; title: string; introduction: string; onIntroductionChange: (value: string) => void; disabled: boolean;
}) {
  return <Dialog>
    <DialogTrigger asChild>
      <Button type="button" disabled={disabled}><Sheet />Google 시트에서 만들기</Button>
    </DialogTrigger>
    <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
      <DialogHeader>
        <DialogTitle>Google 시트에서 만들기</DialogTitle>
        <DialogDescription>컴퓨터에서 강의 운영용 Google 계정으로 진행하세요.</DialogDescription>
      </DialogHeader>
      <ol className="list-decimal space-y-4 pl-5 leading-6 marker:font-semibold">
        <li>
          <Button asChild size="sm"><a href="https://sheets.google.com/create" target="_blank" rel="noopener noreferrer"><ExternalLink />새 Google 시트 열기</a></Button>
          <p className="mt-1">시트에서 <strong>도구 → 새 양식 만들기</strong>를 누르세요. 응답이 이 시트에 자동으로 쌓입니다.</p>
        </li>
        <li>
          <p>열린 설문지에 제목과 안내문을 붙여넣으세요.</p>
          <div className="mt-2 flex items-center justify-between gap-2">
            <span className="min-w-0 wrap-anywhere font-medium">{title}</span>
            <Button type="button" size="sm" variant="outline" onClick={() => void copyText(title, "설문 제목을 복사했습니다.")}><Copy />제목 복사</Button>
          </div>
          <div className="mt-2 grid gap-1">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="sheets-form-introduction">설문 상단 안내문</Label>
              <Button type="button" size="sm" variant="outline" disabled={!introduction.trim()} onClick={() => void copyText(introduction, "설문 안내문을 복사했습니다.")}><Copy />안내문 복사</Button>
            </div>
            <Textarea id="sheets-form-introduction" className="h-24 min-h-20 resize-y field-sizing-fixed" maxLength={MAX_FORM_INTRODUCTION_LENGTH}
              value={introduction} onChange={event => onIntroductionChange(event.target.value)} />
          </div>
        </li>
        <li className="space-y-2">
          <p>설문지 오른쪽의 <strong>질문 가져오기</strong>에서 수정 권한이 있는 기존 설문을 선택하고 아래 여섯 문항만 가져오세요. 처음이라면 직접 입력하세요.</p>
          <FormQuestions courseName={courseName} />
          <p>가져온 문항에서 강의명과 개인정보 동의 문구를 미리보기와 맞춰 주세요. 전화번호는 받지 않습니다.</p>
        </li>
        <li>
          <p>설문에서 <strong>게시 → 관리 → 일반 액세스</strong>를 열고 ‘링크가 있는 모든 사용자’에게 응답자 권한을 준 뒤 게시하세요.</p>
          <p className="mt-1"><strong>게시됨 → 응답자 링크 복사</strong>를 누르세요. 짧은 주소는 ‘URL 축소’를 선택하세요. 공유 전에 시크릿 창에서 로그인 없이 설문이 열리는지 확인하세요.</p>
          <p className="mt-1">이 화면으로 돌아와 참가자용 설문 링크와 처음 연 시트의 주소를 각각 입력하고 <strong>단톡방 정보 저장</strong>을 누르세요.</p>
        </li>
      </ol>
      <DialogClose asChild><Button type="button" variant="outline" className="justify-self-end">닫기</Button></DialogClose>
    </DialogContent>
  </Dialog>;
}

function ManualFormActions(course: CourseContext & { formTitle: string; formIntroduction: string }) {
  const [mode, setMode] = useState<"script" | "prompt" | null>(null);
  const isScript = mode === "script";
  const text = isScript ? buildChatRoomFormScript(course) : mode === "prompt" ? buildChatRoomFormPrompt(course) : "";
  return <>
    <div className="flex flex-wrap gap-2">
      <Button type="button" variant="outline" onClick={() => setMode("script")}>강의별 Apps Script</Button>
      <Button type="button" variant="outline" onClick={() => setMode("prompt")}>ChatGPT용 프롬프트</Button>
    </div>
    <Dialog open={mode !== null} onOpenChange={open => { if (!open) setMode(null); }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{isScript ? "Google 폼·응답 시트 만들기" : "ChatGPT용 프롬프트"}</DialogTitle>
          <DialogDescription>{isScript ? "운영에 사용할 Google 계정에서 아래 코드를 실행하면 사전질문 설문지와 연결된 응답 시트가 만들어집니다."
            : "강의명과 일정이 반영된 프롬프트입니다. ChatGPT가 만든 코드를 본인의 Google Apps Script에서 실행하세요."}</DialogDescription>
        </DialogHeader>
        {isScript && <ol className="list-decimal space-y-1 pl-5 text-sm leading-6">
          <li>새 폼은 새 Apps Script 프로젝트에서 만드세요. 기존 폼의 단축 주소를 받거나 안내문을 바꾸려면 그 폼을 만든 프로젝트를 여세요.</li>
          <li>기본 코드를 교체하고 저장한 다음 <code>createChatRoomForm</code>을 실행하고 Google 권한을 승인하세요.</li>
          <li>실행 로그에서 참가자용 설문 단축 주소 또는 원본 주소를 골라 복사하세요. 운영자용 응답 시트 주소는 별도 입력란에 저장하세요.</li>
          <li>공지 전에 참가자용 링크로 시험 응답을 보내 시트에 기록되는지 확인하세요.</li>
        </ol>}
        <Textarea readOnly aria-label={isScript ? "Google Apps Script 생성 코드" : "ChatGPT 프롬프트"} value={text}
          className={`h-48 min-h-40 max-h-64 resize-y field-sizing-fixed overflow-auto ${isScript ? "font-mono text-xs" : ""}`} />
        <div className="flex flex-wrap gap-2">
          <Button type="button" onClick={() => void copyText(text, isScript ? "생성 코드를 복사했습니다." : "프롬프트를 복사했습니다.")}>
            <Copy />{isScript ? "생성 코드 복사" : "프롬프트 복사"}
          </Button>
          <Button type="button" variant="outline" asChild><a href={isScript ? "https://script.google.com/home/projects/create" : "https://chatgpt.com/"}
            target="_blank" rel="noopener noreferrer"><ExternalLink />{isScript ? "Apps Script 열기" : "ChatGPT 열기"}</a></Button>
        </div>
        {isScript && <p className="text-sm leading-6 text-muted-foreground">
          직접 만들려면 <a className="underline" href="https://forms.google.com/create" target="_blank" rel="noopener noreferrer">Google 설문지</a>에서 질문을 작성하고,
          ‘응답’ 탭에서 Google Sheets에 연결하세요.
        </p>}
      </DialogContent>
    </Dialog>
  </>;
}

function editableDraft(draft: ChatRoomInfoDraft) {
  return draft.noticeOverride == null ? draft : { ...draft, noticeOverride: toChatRoomNoticeTemplate(draft.noticeOverride) };
}

export function ChatRoomInfoEditor({ courseId, courseName, webinarAt, instructorName, registrationUrl, chatUrl, initial, formConfigured, canConfigureForm }: CourseContext & {
  instructorName?: string | null; registrationUrl: string; chatUrl: string; initial: ChatRoomInfoDraft;
  formConfigured: boolean | null; canConfigureForm: boolean;
}) {
  const [saved, setSaved] = useState(initial);
  const [draft, setDraft] = useState(() => editableDraft(initial));
  const [formTitle, setFormTitle] = useState(() => `${courseName} 사전질문`.slice(0, 200));
  const [pending, setPending] = useState<"save" | "create" | null>(null);
  const [configured, setConfigured] = useState(formConfigured);
  const [setupOpen, setSetupOpen] = useState(false);
  const [generatedLinks, setGeneratedLinks] = useState<{ respondentUrl: string; shortRespondentUrl: string | null } | null>(null);
  const [conflict, setConflict] = useState<{ draft: ChatRoomInfoDraft; formTitle?: string } | null>(null);
  const formIntroduction = draft.formIntroduction ?? buildDefaultChatRoomFormIntroduction({ courseName, webinarAt, instructorName });
  const questionUrl = draft.questionFormUrl.trim();
  const questionError = getQuestionFormUrlError(questionUrl, draft.responseSheetUrl);
  const automaticTemplate = buildChatRoomNoticeTemplate({ courseName, webinarAt, registrationUrl,
    questionFormUrl: questionError ? "" : questionUrl });
  const customNotice = draft.noticeOverride != null;
  const template = draft.noticeOverride ?? automaticTemplate;
  const notice = renderChatRoomNotice(template, draft.highlights);
  const noticeError = getChatRoomNoticeError(notice) || (template.split(HIGHLIGHTS_VARIABLE).length !== 2
    ? `본문에 ${HIGHLIGHTS_VARIABLE} 변수를 한 번 넣어 주세요.` : null);
  const noticeChanged = (draft.noticeOverride ?? null) !== (editableDraft(saved).noticeOverride ?? null);
  const canCopyNotice = customNotice ? !noticeError : Boolean(webinarAt && registrationUrl && questionUrl && !questionError);
  const changed = draft.formIntroduction !== saved.formIntroduction || draft.highlights !== saved.highlights ||
    draft.questionFormUrl !== saved.questionFormUrl || draft.responseSheetUrl !== saved.responseSheetUrl || noticeChanged;
  const hasLinks = Boolean(questionUrl || draft.responseSheetUrl.trim() || saved.questionFormUrl.trim() || saved.responseSheetUrl.trim());

  async function submit(action: "save" | "create") {
    const creating = action === "create";
    if (pending || conflict || (creating ? configured === false || hasLinks || !formTitle.trim() : !changed)) return;
    const invalid = getChatRoomInfoError(draft) || noticeError;
    if (invalid) { toast(invalid, { tone: "error" }); return; }
    setPending(action);
    try {
      const base = `/api/course-operations/${encodeURIComponent(courseId)}/chat-room-info`;
      const response = await fetch(creating ? `${base}/form` : base, {
        method: creating ? "POST" : "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(creating ? { draft, original: saved, formTitle: formTitle.trim() } : { draft, original: saved }),
      });
      const body = await response.json();
      if (!response.ok) {
        if (response.status === 409 && body.draft) setConflict({ draft: body.draft, formTitle: body.formTitle });
        throw new Error(body.message || "단톡방 정보를 저장하지 못했습니다.");
      }
      setDraft(editableDraft(body.draft)); setSaved(body.draft); setConflict(null);
      if (creating) {
        setGeneratedLinks(body.links); setConfigured(true);
        if (body.formTitle) setFormTitle(body.formTitle);
      }
      toast(creating ? "설문과 응답 시트를 연결하고 주소를 저장했습니다." : "단톡방 정보를 저장했습니다.");
    } catch (error) {
      toast(error instanceof Error ? error.message : "단톡방 정보를 저장하지 못했습니다.", { tone: "error" });
    } finally {
      setPending(null);
    }
  }

  function save(event: FormEvent) {
    event.preventDefault();
    void submit("save");
  }

  function loadLatest(keepNotice: boolean) {
    if (!conflict) return;
    setSaved(conflict.draft);
    setDraft(keepNotice ? { ...conflict.draft, noticeOverride: draft.noticeOverride } : editableDraft(conflict.draft));
    if (conflict.formTitle) setFormTitle(conflict.formTitle);
    setConflict(null);
  }

  return <div className="grid min-w-0 items-start gap-6 lg:grid-cols-2">
    <form id="chat-room-info" className="min-w-0 space-y-5" onSubmit={save}>
      <Card><CardHeader><CardTitle>사전질문 설문폼</CardTitle></CardHeader>
        <CardContent className="space-y-5">
          {!hasLinks && <div className="grid gap-2">
            <Label htmlFor="form-title">새 설문 제목</Label>
            <Input id="form-title" value={formTitle} maxLength={200} disabled={Boolean(pending)}
              onChange={event => setFormTitle(event.target.value)} />
          </div>}
          <div className="grid gap-2">
            <Label htmlFor="form-introduction">설문 상단 안내문</Label>
            <Textarea id="form-introduction" className="min-h-44 leading-6" disabled={Boolean(pending)} maxLength={MAX_FORM_INTRODUCTION_LENGTH}
              aria-describedby="form-introduction-help" value={formIntroduction}
              onChange={event => setDraft({ ...draft, formIntroduction: event.target.value })} />
            <p id="form-introduction-help" className="text-sm text-muted-foreground">새 설문에 참가자가 첫 질문 위에서 읽을 내용을 입력하세요.</p>
          </div>
          <FormQuestions courseName={courseName} />
          <div className="space-y-2">
            <div className="flex flex-wrap gap-2">
              <SheetsFormAction courseName={courseName} title={formTitle.trim()} introduction={formIntroduction}
                onIntroductionChange={value => setDraft({ ...draft, formIntroduction: value })}
                disabled={hasLinks || !formTitle.trim() || Boolean(pending) || Boolean(conflict)} />
              <Button type="button" disabled={configured === false || hasLinks || !formTitle.trim() || Boolean(pending) || Boolean(conflict)}
                onClick={() => void submit("create")}><FilePlus2 />{pending === "create" ? "생성 중" : "폼·응답 시트 생성"}</Button>
              {canConfigureForm && <Button type="button" variant="outline" disabled={Boolean(pending)} onClick={() => setSetupOpen(true)}><Settings />공용 설문 연결 설정</Button>}
            </div>
            {!hasLinks && <p className="text-sm text-muted-foreground">{configured === null
              ? "공용 연결 상태를 확인하지 못했습니다. Google 시트에서 직접 만들거나 자동 생성을 다시 시도하세요." : configured
              ? "‘폼·응답 시트 생성’을 누르면 공용 연결을 사용해 두 링크를 자동으로 저장합니다."
              : "공용 연결 없이도 ‘Google 시트에서 만들기’를 사용할 수 있습니다."}</p>}
          </div>
          <details className="rounded-lg border px-3 py-2 text-sm">
            <summary className="cursor-pointer font-medium">Apps Script·ChatGPT 도구</summary>
            <div className="mt-3"><ManualFormActions courseId={courseId} courseName={courseName} webinarAt={webinarAt}
              formTitle={formTitle.trim()} formIntroduction={formIntroduction} /></div>
          </details>
          {([
            ["questionFormUrl", "참가자용 설문 링크", "https://forms.gle/…"],
            ["responseSheetUrl", "운영자용 응답 시트 링크", "https://docs.google.com/spreadsheets/…"],
          ] as const).map(([key, label, placeholder]) => <div key={key} className="grid gap-2">
            <Label htmlFor={key}>{label}</Label>
            <div className="flex items-center gap-2">
              <Input type="url" inputMode="url" id={key} className="min-w-0 flex-1" maxLength={2000} value={draft[key]}
                placeholder={placeholder} disabled={Boolean(pending)} aria-describedby={key === "questionFormUrl" ? "question-form-url-help" : undefined}
                onChange={event => setDraft({ ...draft, [key]: event.target.value })} />
              <LinkActions value={draft[key]} label={label} />
            </div>
            {key === "questionFormUrl" && <p id="question-form-url-help" className={questionError ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>
              {questionError || (/^https?:\/\/(?:forms\.gle\/|docs\.google\.com\/forms\/)/i.test(questionUrl)
                ? "Google 설문 편집 화면의 ‘게시됨 → 관리 → 일반 액세스’에서 ‘링크가 있는 모든 사용자’에게 응답자 권한을 주세요. 공유 전에 시크릿 창에서 로그인 없이 열리는지 확인하세요."
                : "단톡방에 공유할 참가자용 단축 주소나 원본 주소를 입력하세요.")}
            </p>}
            {key === "questionFormUrl" && generatedLinks?.shortRespondentUrl && generatedLinks.shortRespondentUrl === questionUrl && <div className="grid gap-1">
              <span className="text-sm font-medium">참가자용 원본 주소</span>
              <div className="flex items-center gap-2"><span className="min-w-0 flex-1 break-all text-sm">{generatedLinks.respondentUrl}</span>
                <LinkActions value={generatedLinks.respondentUrl} label="참가자용 원본 주소" /></div>
            </div>}
          </div>)}
        </CardContent>
      </Card>
      <Card><CardHeader><CardTitle>무료특강 안내 내용</CardTitle></CardHeader>
        <CardContent className="space-y-5">
          <div className="grid gap-2">
            <span className="text-sm font-medium">무료특강 신청 링크</span>
            {registrationUrl ? <div className="flex items-center gap-2"><span className="min-w-0 flex-1 break-all text-sm">{registrationUrl}</span>
              <LinkActions label="무료특강 신청 링크" value={registrationUrl} /></div>
              : <p className="text-sm text-muted-foreground"><Link className="underline" href={`/services/course-operations/${courseId}#course-links`}>강의 링크 관리</Link>에서 기본 랜딩 주소를 입력해 주세요.</p>}
          </div>
          <div className="grid gap-2">
            <Label htmlFor="chat-room-highlights">이번 특강에서 공개할 내용</Label>
            <Textarea id="chat-room-highlights" value={draft.highlights} className="min-h-28" disabled={Boolean(pending)} maxLength={4000}
              aria-describedby="chat-room-highlights-help" onChange={event => {
                const highlights = event.target.value;
                setDraft(current => ({ ...current, highlights }));
              }} />
            <p id="chat-room-highlights-help" className="text-sm text-muted-foreground">한 줄에 하나씩 입력하면 안내문의 ‘이번 특강에서 공개합니다’ 아래에 ✔ 항목으로 표시됩니다.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" disabled={Boolean(pending) || !changed || Boolean(conflict)}><Save />{pending === "save" ? "저장 중" : "단톡방 정보 저장"}</Button>
            {conflict && <Button type="button" variant="outline" onClick={() => loadLatest(false)}>최신 저장본 불러오기</Button>}
          </div>
        </CardContent>
      </Card>
    </form>
    <Card className="min-w-0">
      <CardHeader className="flex flex-wrap items-center justify-between gap-2">
        <CardTitle>단톡방 안내문</CardTitle>
        <div className="flex flex-wrap gap-2">
          {chatUrl && <Button type="button" asChild variant="outline" size="sm"><a href={chatUrl} target="_blank" rel="noopener noreferrer"><ExternalLink />단톡방 열기</a></Button>}
          <Button type="button" size="sm" disabled={!canCopyNotice} onClick={() => void copyText(notice, "단톡방 안내문을 복사했습니다.")}><Copy />안내문 복사</Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <Label htmlFor="chat-room-notice-preview">미리보기</Label>
        <Textarea id="chat-room-notice-preview" className="min-h-80 max-h-[70dvh] leading-6" readOnly value={notice} />
        <details>
        <summary className="cursor-pointer text-sm font-medium">본문 편집</summary>
        <Textarea id="chat-room-notice" form="chat-room-info" aria-label="단톡방 안내문 기본틀" aria-describedby="chat-room-notice-help" aria-invalid={Boolean(noticeError)}
          className="min-h-80 max-h-[70dvh] leading-6" maxLength={MAX_CHAT_ROOM_NOTICE_LENGTH} disabled={Boolean(pending)}
          value={template} onChange={event => setDraft({ ...draft, noticeOverride: event.target.value === automaticTemplate ? null : event.target.value })} />
        <p id="chat-room-notice-help" className={noticeError ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>
          {noticeError || `${HIGHLIGHTS_VARIABLE} 위치에 입력한 공개 항목이 표시됩니다.`}
        </p>
        </details>
        {!customNotice && !canCopyNotice && <p className="text-sm text-muted-foreground">자동 안내문을 복사하려면 웨비나 일정과 무료특강 신청 링크, 참가자용 설문 링크를 입력하세요.</p>}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" form="chat-room-info" disabled={Boolean(pending) || !changed || Boolean(conflict)}>
            <Save />{pending === "save" ? "저장 중" : "변경사항 저장"}
          </Button>
          {customNotice && <Button type="button" variant="outline" disabled={Boolean(pending)}
            onClick={() => setDraft({ ...draft, noticeOverride: null })}><RotateCcw />자동 안내문으로 되돌리기</Button>}
          {conflict && noticeChanged && <Button type="button" variant="outline" onClick={() => loadLatest(true)}>내 안내문만 유지하고 최신 저장본 불러오기</Button>}
        </div>
      </CardContent>
    </Card>
    {canConfigureForm && setupOpen && <ConnectionDialog configured={configured === true} copyText={copyText}
      onClose={() => setSetupOpen(false)} onConnected={() => { setConfigured(true); setSetupOpen(false); }} />}
  </div>;
}
