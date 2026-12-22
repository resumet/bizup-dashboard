"use client";

import Link from "next/link";
import { surveyQuestions, type Survey } from "@/lib/course-operations/chat-survey";
import { useState, type FormEvent } from "react";
import { Copy, ExternalLink, RotateCcw, Save, Sheet } from "lucide-react";
import { LinkActions } from "./link-actions";
import { SurveyLinkRow } from "./survey-link-row";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { buildDefaultChatRoomFormIntroduction } from "@/lib/course-operations/chat-room-form-script";
import { getChatRoomInfoError, getChatRoomNoticeError, getQuestionFormUrlError, MAX_CHAT_ROOM_NOTICE_LENGTH, MAX_FORM_INTRODUCTION_LENGTH, type ChatRoomInfoDraft } from "@/lib/course-operations/chat-room-info";
import { buildChatRoomNoticeTemplate, HIGHLIGHTS_VARIABLE, renderChatRoomNotice, toChatRoomNoticeTemplate } from "@/lib/course-operations/chat-room-notice";

type CourseContext = { courseId: string; courseName: string; webinarAt: string | null };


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
      {surveyQuestions(courseName).map(question => <li key={question.key}>
        <span>{question.title}</span>
        <span className="ml-2 text-xs text-muted-foreground">
          {question.type === "radio" ? "단일 선택" : question.type === "checkbox" ? "체크박스" : `최대 ${question.maxLength}자`} · {question.required ? "필수" : "선택"}
        </span>
        {question.helpText && <p className="mt-1 whitespace-pre-line text-muted-foreground">{question.helpText}</p>}
        {question.choices && <p className="mt-1 text-muted-foreground">{question.choices.join(" · ")}</p>}
      </li>)}
    </ol>
  </details>;
}

function editableDraft(draft: ChatRoomInfoDraft) {
  return draft.noticeOverride == null ? draft : { ...draft, noticeOverride: toChatRoomNoticeTemplate(draft.noticeOverride) };
}

export function ChatRoomInfoEditor({ courseId, courseName, webinarAt, instructorName, registrationUrl, chatUrl, initial, initialSurvey }: CourseContext & {
  instructorName?: string | null; registrationUrl: string; chatUrl: string; initial: ChatRoomInfoDraft;
  initialSurvey: Survey | null;
}) {
  const [saved, setSaved] = useState(initial);
  const [draft, setDraft] = useState(() => editableDraft(initial));
  const [survey, setSurvey] = useState(initialSurvey);
  const [formTitle, setFormTitle] = useState(() => initialSurvey?.title ?? `${courseName} 사전질문`.slice(0, 200));
  const [pending, setPending] = useState<"save" | "create" | "toggle" | null>(null);
  const [conflict, setConflict] = useState<{ draft: ChatRoomInfoDraft; formTitle?: string } | null>(null);
  const formIntroduction = draft.formIntroduction ?? buildDefaultChatRoomFormIntroduction({ courseName, webinarAt, instructorName });
  const questionUrl = draft.questionFormUrl.trim();
  const connected = survey && questionUrl.endsWith("/survey/" + survey.token);
  const formUrl = (connected && survey?.form_short_url) || questionUrl;
  const questionError = getQuestionFormUrlError(questionUrl, draft.responseSheetUrl);
  const automaticTemplate = buildChatRoomNoticeTemplate({ courseName, webinarAt, registrationUrl,
    questionFormUrl: questionError ? "" : formUrl });
  const customNotice = draft.noticeOverride != null;
  const template = draft.noticeOverride ?? automaticTemplate;
  const notice = renderChatRoomNotice(formUrl !== questionUrl ? template.replaceAll(questionUrl, formUrl) : template, draft.highlights);
  const noticeError = getChatRoomNoticeError(notice) || (template.split(HIGHLIGHTS_VARIABLE).length !== 2
    ? `본문에 ${HIGHLIGHTS_VARIABLE} 변수를 한 번 넣어 주세요.` : null);
  const noticeChanged = (draft.noticeOverride ?? null) !== (editableDraft(saved).noticeOverride ?? null);
  const canCopyNotice = !(connected && !survey?.accepting) && (customNotice ? !noticeError : Boolean(webinarAt && registrationUrl && questionUrl && !questionError));
  const changed = (survey && formTitle.trim() !== survey.title) || draft.formIntroduction !== saved.formIntroduction || draft.highlights !== saved.highlights ||
    draft.questionFormUrl !== saved.questionFormUrl || draft.responseSheetUrl !== saved.responseSheetUrl || noticeChanged;
  async function submit(action: "save" | "create" | "toggle") {
    const native = !!survey || action === "create";
    if (pending || conflict) return;
    if (native && !formTitle.trim()) { toast("설문 제목을 입력해 주세요.", { tone: "error" }); return; }
    if (action === "create" && (questionUrl || draft.responseSheetUrl) &&
      !window.confirm("단톡방 안내문과 강의 링크를 직접 설문으로 변경할까요? 기존 응답은 이전 응답시트에서 계속 확인할 수 있습니다.")) return;
    const accepting = action === "toggle" ? !survey?.accepting : action === "create" || !!survey?.accepting;
    const invalid = (native ? null : getChatRoomInfoError(draft)) || noticeError;
    if (invalid) { toast(invalid, { tone: "error" }); return; }
    setPending(action);
    try {
      const base = `/api/course-operations/${encodeURIComponent(courseId)}/chat-room-info`;
      const response = await fetch(native ? `${base}/survey` : base, {
        method: native ? "POST" : "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(native ? {
          change: { draft: { ...draft, formIntroduction }, original: saved, formTitle: formTitle.trim() },
          accepting, revision: survey?.revision ?? 0,
        } : { draft, original: saved }),
      });
      const body = await response.json();
      if (!response.ok) {
        if (response.status === 409 && body.draft) setConflict({ draft: body.draft, formTitle: body.formTitle });
        throw new Error(body.message || "단톡방 정보를 저장하지 못했습니다.");
      }
      setDraft(editableDraft(body.draft)); setSaved(body.draft); setConflict(null);
      if (native) {
        setSurvey(current => ({ token: body.token, title: body.title, revision: body.revision, accepting: body.accepting,
          form_short_url: current?.form_short_url ?? null, answers_short_url: current?.answers_short_url ?? null,
          previous_form: survey ? survey.previous_form : saved.questionFormUrl,
          previous_sheet: survey ? survey.previous_sheet : saved.responseSheetUrl }));
        setFormTitle(body.title);
      }
      toast(action === "create" ? "설문을 열고 단톡방 안내문에 연결했습니다." :
        action === "toggle" ? (accepting ? "응답 접수를 재개했습니다." : "응답 접수를 마감했습니다.") : "단톡방 정보를 저장했습니다.");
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
          <div className="grid gap-2">
            <Label htmlFor="form-title">설문 제목</Label>
            <Input id="form-title" value={formTitle} maxLength={200} disabled={Boolean(pending)}
              onChange={event => setFormTitle(event.target.value)} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="form-introduction">설문 상단 안내문</Label>
            <Textarea id="form-introduction" className="min-h-44 leading-6" disabled={Boolean(pending)} maxLength={MAX_FORM_INTRODUCTION_LENGTH}
              aria-describedby="form-introduction-help" value={formIntroduction}
              onChange={event => setDraft({ ...draft, formIntroduction: event.target.value })} />
            <p id="form-introduction-help" className="text-sm text-muted-foreground">새 설문에 참가자가 첫 질문 위에서 읽을 내용을 입력하세요.</p>
          </div>
          <FormQuestions courseName={courseName} />
          <div className="flex flex-wrap items-center gap-2">
            {!connected ? <Button type="button" disabled={!!pending || !formTitle.trim() || !!conflict} onClick={() => void submit("create")}>
              {pending === "create" ? "연결 중…" : "직접 설문 시작하기"}
            </Button> : <>
              <span className={survey?.accepting ? "text-sm font-semibold text-emerald-700" : "text-sm text-muted-foreground"}>
                {survey?.accepting ? "응답 접수 중" : "접수 마감"}
              </span>
              <Button type="button" variant="outline" disabled={!!pending || !!conflict || !formTitle.trim()} onClick={() => void submit("toggle")}>
                {survey?.accepting ? "접수 마감" : "접수 재개"}
              </Button>
            </>}
            {survey && <Button asChild><a href={survey.answers_short_url || `/services/course-operations/${courseId}/chat-room-info/responses`}><Sheet />답안지 확인</a></Button>}
          </div>
          {survey && connected ? <>
            <SurveyLinkRow key={questionUrl} courseId={courseId} field="surveyFormShortLink" url={questionUrl}
              shortUrl={survey.form_short_url} disabled={!!pending || !!conflict}
              onIssued={url => setSurvey(current => current && { ...current, form_short_url: url })} />
            {draft.responseSheetUrl.endsWith(`/${courseId}/chat-room-info/responses`) &&
              <SurveyLinkRow key={draft.responseSheetUrl} courseId={courseId} field="surveyAnswersShortLink" url={draft.responseSheetUrl}
                shortUrl={survey.answers_short_url} disabled={!!pending || !!conflict}
                onIssued={url => setSurvey(current => current && { ...current, answers_short_url: url })} />}
          </> : questionUrl && <div className="space-y-2">
            <Label htmlFor="questionFormUrl">기존 설문 링크</Label>
            <div className="flex items-center gap-2">
              <Input id="questionFormUrl" readOnly value={questionUrl} />
              <LinkActions value={questionUrl} label="참가자용 설문 링크" />
            </div>
          </div>}
          {(survey?.previous_sheet || (!survey && draft.responseSheetUrl)) && <div className="flex items-center gap-2 text-sm">
            이전 응답시트 <LinkActions value={survey?.previous_sheet || draft.responseSheetUrl} label="이전 응답시트" />
          </div>}
          {survey?.previous_form && <div className="flex items-center gap-2 text-sm">
            이전 설문지 <LinkActions value={survey.previous_form} label="이전 설문지" />
          </div>}
          {survey && changed && <Button type="submit" disabled={!!pending || !!conflict || !formTitle.trim()}><Save />변경사항 저장</Button>}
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
        {connected && !survey?.accepting ? <p className="text-sm text-muted-foreground">설문 접수를 재개하면 안내문을 복사할 수 있습니다.</p>
          : !customNotice && !canCopyNotice && <p className="text-sm text-muted-foreground">자동 안내문을 복사하려면 웨비나 일정과 무료특강 신청 링크를 등록하고 설문을 시작해 주세요.</p>}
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
  </div>;
}
