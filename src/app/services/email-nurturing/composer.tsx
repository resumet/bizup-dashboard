"use client";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { GroupedNumberInput } from "@/components/ui/grouped-number-input";
import { toast } from "@/components/ui/toast";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { emailVideo, mp4Url, youtubeStartSeconds } from "@/lib/email-nurturing/video";
import type { Dashboard } from "@/lib/email-nurturing/dashboard";
import {
  variables,
  kst,
  webinarDisplay,
  labels,
  stages,
  dayTime,
  onApplication,
  isDefaultReceipt,
  receiptIssue,
  defaultWelcomeDelay,
  maxWelcomeDelay,
  stageName,
  dueAt,
  welcome,
  type Content,
} from "@/lib/email-nurturing/model";
import type { Act } from "./manager";
import type {SavedLetter} from "@/lib/email-nurturing/full-letter";
const LetterEditor = lazy(()=>import("./letter-editor"));
function scheduleBox(title = "{{course_name}}", place = "온라인 무료 라이브") {
  const heading = ("〈" + title.trim() + "〉").split("\n").map(line => "**" + line.trim() + "**").join("\n");
  return ["[일정]", heading, "", "📅 {{webinar_date}} {{webinar_time}}", "📍 " + place.trim(), "[버튼:무료강의 단톡방에서 만나기]({{group_chat_link}})", "[/상자]"].join("\n");
}
function benefitsBox(first = "내용을 입력하세요.", second = "내용을 입력하세요.") {
  return ["[혜택]", "**🎁 이번 라이브 참여 혜택**", "**① 신청 혜택:** " + first.trim(), "**② 끝까지 참여 혜택:** " + second.trim(), "[/상자]"].join("\n");
}
const empty = { subject: "", preview: "", body: "" };
import styles from "./panel.module.css";
import { Rows } from "./rows";
import { DeliveryTest } from "./delivery-test";

type Video = NonNullable<ReturnType<typeof emailVideo>>;
function VideoPlayer({ video }: { video: Video }) {
  if (video.mp4) return <video controls playsInline preload="metadata" className="aspect-video w-full rounded-md bg-black" src={video.mp4} poster={video.thumbnail || undefined} />;
  const start = youtubeStartSeconds(video.href);
  return <iframe
    className="aspect-video w-full rounded-md"
    src={`https://www.youtube-nocookie.com/embed/${video.videoId}${start ? "?start=" + start : ""}`}
    title="유튜브 영상 재생"
    referrerPolicy="strict-origin-when-cross-origin"
    allow="encrypted-media; picture-in-picture; fullscreen"
    allowFullScreen
  />;
}

type Props = {
  draft?: Content;
  recipients?: string[];
  changeRecipients: (emails?: string[]) => void;
  d: Dashboard;
  act: Act;
  automatic: boolean;
};
export function Composer({
  d,
  act,
  automatic,
  draft,
  recipients,
  changeRecipients,
}: Props) {
  const [chat, setChat] = useState(d.settings.chat),
    [application, setApp] = useState(d.settings.application);
  // The API returns templates newest first. Explicit recipient workflows start a new message.
  const latest = automatic
    ? d.templates.find(t => stages.some(step => step === t.draft_schedule?.step))
    : draft || recipients ? undefined : d.templates.find(t => !t.draft_schedule);
  const [stage, setStage] = useState<string>(automatic ? latest?.draft_schedule?.step ?? "welcome" : "manual");
  const nurture = stage === "welcome_nurture";
  const receipt = stage === "welcome";
  const [delay, setDelay] = useState(String(latest?.draft_schedule?.delayMinutes ?? defaultWelcomeDelay));
  const validDelay = !nurture || (delay !== "" && Number.isInteger(Number(delay)) &&
    Number(delay) >= 0 && Number(delay) <= maxWelcomeDelay);
  const [days, setDays] = useState(String(latest?.draft_schedule?.days ?? 0)),
    [time, setTime] = useState(dayTime(stage) ?? latest?.draft_schedule?.time.slice(0, 5) ?? "10:00"),
    [due, schedule] = useState("");
  const initial = latest ?? (automatic ? d.campaigns.find(c => c.step === stage) : undefined);
  const [id, setId] = useState(
      initial
        ? "template_id" in initial
          ? initial.template_id
          : initial.id
        : "",
    ),
    [content, setContent] = useState<Content>(
      initial?.content ?? (automatic ? welcome : (draft ?? empty)),
    );
  const [preview, show] = useState<Record<string, string> | null>(null),
    [mode, setMode] = useState("PC");
  const [tested, confirmTest] = useState(false);
  const request = useRef("");
  const body = useRef<HTMLTextAreaElement>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [fileUrl, setFileUrl] = useState("");
  const [playing, setPlaying] = useState<Video | null>(null);
  const videoLine = [videoUrl?.trim(), fileUrl.trim()].filter(Boolean).join(" ");
  const video = (!videoUrl?.trim() || emailVideo(videoUrl)?.videoId) && (!fileUrl.trim() || mp4Url(fileUrl.trim())) ? emailVideo(videoLine) : null;
  const videos = content.body.split("\n").map(emailVideo).filter(v => v !== null);
  const assumed = d.people.filter(
    (p) => p.eligible || p.reason === "동의 미확인",
  ).length;
  const [query, search] = useState("");
  const [onlySelected, showSelected] = useState(!!recipients);
  const selection = recipients ? new Set(recipients) : null;
  const possible = d.people.filter((p) => p.eligible);
  const targets = possible.filter((p) => !selection || selection.has(p.email));
  const eligible = targets.length;
  const visible = d.people.filter(
    (p) =>
      (!onlySelected || !selection || (p.eligible && selection.has(p.email))) &&
      ((p.username || "") + " " + p.email)
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  function updateSelection(next?: string[]) {
    request.current = "";
    changeRecipients(next);
  }
  const linksChanged =
    chat !== d.settings.chat || application !== d.settings.application;
  const legacy = d.templates.find(t => t.draft_schedule?.step === "welcome" && !isDefaultReceipt(t.content))
    ?? d.campaigns.find(c => c.step === "welcome" && !isDefaultReceipt(c.content));
  const saved = d.templates.find((t) => t.id === id);
  const dirty =
    !saved || (nurture && (!validDelay || saved.draft_schedule?.delayMinutes !== Number(delay))) ||
    (["subject", "preview", "body"] as const).some(
      (k) => saved.content[k] !== content[k],
    );
  const issue = receipt ? receiptIssue(content) : "";
  const [previewStatus, setPreviewStatus] = useState("");
  useEffect(() => {
    if (issue || preview || !content.subject.trim() || !content.body.trim()) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => void fetch("/api/email-nurturing/" + d.course.id, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "preview", content, step: stage }),
      signal: controller.signal,
    }).then(async response => {
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "미리보기를 불러오지 못했습니다.");
      if (!controller.signal.aborted) show(result);
    }).catch(error => {
      if (!controller.signal.aborted) setPreviewStatus(error.message);
    }), dirty ? 450 : 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [dirty, preview, content, d.course.id, stage, issue]);
  function reset(value: Content, next = "") {
    setId(next);
    setContent(value);
    show(null);
    setPreviewStatus("");
    confirmTest(false);
    request.current = "";
  }
  function load(value: string) {
    const t = d.templates.find((x) => x.id === value);
    // Reusing another stage's content must not move its draft to this stage.
    const target = automatic && t && t.draft_schedule?.step !== stage
      ? d.templates.find(item => item.draft_schedule?.step === stage)
      : !automatic && t?.draft_schedule ? undefined : t;
    reset(t?.content ?? (stage === "welcome" ? welcome : empty), target?.id);
  }
  const [manualKey, setManualKey] = useState(automatic ? "" : id);
  const [manualDrafts, setManualDrafts] = useState<Record<string, Content>>({});
  function selectManual(key: string) {
    if (key === manualKey) return;
    const next = {...manualDrafts};
    if (dirty && (id || content.subject || content.preview || content.body)) next[manualKey] = content;
    else delete next[manualKey];
    setManualDrafts(next);
    setManualKey(key);
    const template = d.templates.find(t => t.id === key);
    reset(next[key] ?? template?.content ?? empty, template?.draft_schedule ? "" : key);
  }
  const [edits, setEdits] = useState<Record<string, {content: Content; days: string; time: string; delay: string; id: string}>>({});
  const active = d.campaigns.find(c => c.step === stage && c.enabled);
  const stageLabel = labels[stages.findIndex(s => s === stage)];
  const changed = saved ? dirty || saved.draft_schedule?.days !== Number(days) ||
    saved.draft_schedule?.time.slice(0, 5) !== time : Boolean(content.subject || content.body || content.preview ||
      time !== (dayTime(stage) ?? "10:00") || Number(days) !== Number(onApplication(stage) ? 0 : stage) || (nurture && delay !== String(defaultWelcomeDelay)));
  function selectStage(value: string) {
    if (value === stage) return;
    const cached = edits[value];
    const next = {...edits};
    if (changed) next[stage] = {content, days, time, delay, id};
    else delete next[stage];
    delete next[value];
    setEdits(next);
    setStage(value);
    if (cached) {
      setDelay(cached.delay);
      setDays(cached.days);
      setTime(cached.time);
      reset(cached.content, cached.id);
      return;
    }
    const draft = d.templates.find((t) => t.draft_schedule?.step === value);
    const fixed = dayTime(value);
    const c = d.campaigns.find((x) => x.step === value);
    setDelay(String(draft?.draft_schedule?.delayMinutes ?? c?.delay_minutes ?? defaultWelcomeDelay));
    if (draft?.draft_schedule) {
      setDays(fixed ? "0" : String(draft.draft_schedule.days));
      setTime(fixed ?? draft.draft_schedule.time.slice(0, 5));
      reset(draft.content, draft.id);
      return;
    }
    setDays(fixed ? "0" : String(c?.days ?? (onApplication(value) ? 0 : Number(value))));
    setTime(fixed || c?.at_time?.slice(0, 5) || "10:00");
    reset(
      c?.content ?? (value === "welcome" ? welcome : empty),
      c?.template_id,
    );
  }
  function insert(text: string, selection?: { start: number; end: number }) {
    const area = body.current;
    const start = selection?.start ?? area?.selectionStart ?? content.body.length;
    const end = selection?.end ?? area?.selectionEnd ?? start;
    if (content.body.length - (end - start) + text.length > 30000) {
      toast("본문은 30,000자까지 입력할 수 있습니다.", { tone: "error" });
      return false;
    }
    reset(
      {
        ...content,
        body:
          content.body.slice(0, start) +
          text +
          content.body.slice(end),
      },
      id,
    );
    requestAnimationFrame(() => {
      area?.focus();
      area?.setSelectionRange(start + text.length, start + text.length);
    });
    return true;
  }
  const [fullLetters,setFullLetters]=useState<SavedLetter[]|null>(null);
  const buttons=Array.from(content.body.matchAll(/(?<!!)\[버튼(#[a-f\d]{6})?:([^\]\n]+)\]\(/gi));
  const [section, setSection] = useState("");
  const [letterId, setLetterId] = useState("");
  const [sharing, setSharing] = useState(false);
  const letters = d.templates.filter(t => t.id !== id && t.content.subject.trim() && t.content.body.trim());
  const letter = letters.find(t=>t.id === letterId);
  async function addSection(form: FormData) {
    const read = (key:string) => String(form.get(key) || "").trim();
    let text = "";
    if (section === "성과표") {
      const rows=read("rows").split("\n").filter(row=>row.trim()).map(row=>row.split(/[|\t]/).map(cell=>cell.trim()));
      if(rows.length<2 || rows.some(row=>row.length!==3))return toast("제목 행과 내용 행을 각 세 칸으로 입력하세요.",{tone:"error"});
      text=["[표 "+read("head")+" "+read("accent")+" "+read("last")+"]",...rows.map(row=>row.join(" | ")),"[/상자]"].join("\n");
    } else if (section === "비포·애프터") {
      if (!read("before") || !read("after")) return toast("변경 전과 변경 후를 입력하세요.",{tone:"error"});
      text = ["[비교]",read("before"),"[이후]",read("after"),"[/상자]"].join("\n");
    } else if (section === "질문 카드") {
      const questions = read("questions").split("\n").map(q=>q.trim()).filter(Boolean);
      if (!questions.length) return toast("질문을 입력하세요.",{tone:"error"});
      const title = read("title") || "💌 이번 레터에서 다룬 고민 " + questions.length.toLocaleString("ko-KR") + "가지";
      text = ["## "+title,"[질문]",...questions,"[/상자]"].join("\n");
    } else {
      if (!letter || !letter.updated_at) return toast("저장된 레터를 선택하세요.",{tone:"error"});
      const label = read("label");
      if (!label || label.includes("]")) return toast("버튼 문구를 확인하세요.",{tone:"error"});
      setSharing(true);
      try {
        const result = await act({action:"share-letter",id:letter.id,version:letter.updated_at,confirmed:true});
        if (!result?.url) return;
        text = "[버튼:"+label+"]("+result.url+")";
        toast("다시 읽기 링크를 만들었습니다.");
      } finally { setSharing(false); }
    }
    if (insertBlock(text)) setSection("");
  }
  const [liveOpen, setLiveOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [addingGuide, setAddingGuide] = useState(false);
  function insertBlock(text: string, start = body.current?.selectionStart ?? content.body.length, end = body.current?.selectionEnd ?? start) {
    const before = content.body.slice(0, start);
    const after = content.body.slice(end);
    return insert((before && !before.endsWith("\n") ? "\n" : "") + text + (after.startsWith("\n") ? "" : "\n"), {start,end});
  }
  async function addGuide(data: FormData) {
    const title = String(data.get("title")).trim();
    const url = String(data.get("url")).trim();
    const label = String(data.get("label")).trim();
    const image = data.get("image");
    if (!title || !label || /[\]\n]/.test(label) || !/^https:\/\/[^\s)]+$/.test(url)) {
      toast("제목, 버튼 문구와 HTTPS 주소를 확인하세요.", {tone:"error"});
      return;
    }
    const area = body.current;
    if (!area) return;
    const start = area.selectionEnd;
    setAddingGuide(true);
    try {
      const lines = ["## " + title];
      if (image instanceof File && image.size) {
        if (!["image/png","image/jpeg","image/webp"].includes(image.type) || image.size > 3 * 1024 * 1024) {
          toast("이미지는 3MB 이하 PNG, JPEG, WebP만 사용할 수 있습니다.", {tone:"error"});
          return;
        }
        const upload = new FormData();
        upload.append("image",image);
        const result = await act(upload);
        if (!result || area !== body.current) return;
        lines.push("![자료집 표지](" + result.url + ")");
      }
      const pageUrl = url.split("#")[0];
      lines.push(
        "- 첫 견적, 얼마를 불러야 할지 모르겠다면?",
        "  [19쪽](" + pageUrl + "#page=19) | 비슷한 일을 하는 분들의 단가를 알아보는 법",
        "- 보여드릴 포트폴리오가 없다면?",
        "  [29쪽](" + pageUrl + "#page=29) | 다른 브랜드의 작업물을 예로 들어 제안하는 법",
        "- 견적을 보냈는데 답이 없다면?",
        "  [35쪽](" + pageUrl + "#page=35) | 다시 연락할 때 쓰는 문장",
        "[버튼:" + label + "](" + url + ")",
      );
      if (insertBlock(lines.join("\n"), start, start)) setGuideOpen(false);
    } finally {
      setAddingGuide(false);
    }
  }
  async function insertImages(files: File[]) {
    const area = body.current;
    if (!area || !files.length) return;
    if (files.some(file => !["image/png", "image/jpeg", "image/webp"].includes(file.type) || !file.size || file.size > 3 * 1024 * 1024)) {
      toast("이미지는 한 장당 3MB 이하 PNG, JPEG, WebP만 사용할 수 있습니다.", { tone: "error" });
      return;
    }
    const selection = { start: area.selectionStart, end: area.selectionEnd };
    const images: string[] = [];
    for (const file of files) {
      const form = new FormData();
      form.append("image", file);
      const result = await act(form);
      if (!result || body.current !== area) return;
      images.push("![이미지](" + result.url + ")");
    }
    if (insertBlock(images.join("\n"), selection.start, selection.end)) toast("이미지를 추가했습니다.");
  }
  async function save(clone = false) {
    const result = await act(
      {
        action: "save",
        content,
        id: clone ? undefined : id || undefined,
        version: clone ? undefined : saved?.updated_at,
        schedule: automatic
          ? { step: stage, days: Number(days), time: time + ":00", ...(nurture && { delayMinutes: Number(delay) }) }
          : undefined,
      },
      "저장했습니다.",
    );
    if (result) {
      setId(result.id);
      if (!automatic) {
        setManualKey(result.id);
        setManualDrafts(previous => {
          const next = {...previous};
          delete next[manualKey];
          return next;
        });
      }
      setPreviewStatus("");
      confirmTest(false);
      request.current = "";
    }
  }
  async function approve() {
    if (
      !confirm(
        (automatic
          ? receipt
            ? "광고 수신 미동의자에게도 발송됩니다. 광고성 내용이 없는지 확인하셨나요?\n신청 완료 안내 자동 발송을 설정"
            : nurture
            ? `신청 후 ${Number(delay).toLocaleString("ko-KR")}분에 광고 수신에 동의한 신규 신청자에게만 웰컴 이메일을 보내도록${active ? " 기존 대기 예약을 취소하고" : ""} 설정`
            : labels[stages.findIndex((s) => s === stage)] + " 자동 발송을 설정"
          : "발송 가능 " +
            eligible.toLocaleString("ko-KR") +
            "명에게 광고 이메일을 " +
            (due ? "예약" : "즉시 발송")) + "하시겠습니까?",
      )
    )
      return;
    if (!request.current) request.current = crypto.randomUUID();
    const result = await act(
      {
        action: "approve",
        version: saved?.updated_at,
        id,
        step: stage,
        days: onApplication(stage) ? 0 : Number(days),
        delayMinutes: nurture ? Number(delay) : undefined,
        time: time + ":00",
        due: due ? new Date(due + ":00+09:00").toISOString() : undefined,
        requestId: request.current,
        recipients: automatic ? undefined : targets.map((p) => p.email),
        revision: d.revision,
        confirmed: true,
        receiptConfirmed: receipt || undefined,
      },
      automatic ? "자동 발송을 설정했습니다." : "발송 요청을 등록했습니다.",
    );
    if (result) reset(content, id);
  }
  const settings = (paused: boolean) =>
    act(
      { action: "settings", chat, application, paused },
      "설정을 저장했습니다.",
    );
  return (
    <>
      <section className={styles.shared}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <b>웨비나 {Object.values(webinarDisplay(d.course.free_webinar_at)).join(" ").trim() || "미정"} (한국 시간)</b>
          <a
            href={"/services/course-operations/" + d.course.id}
            target="_blank"
            rel="noreferrer"
          >
            강의 일정 수정 ↗
          </a>
        </div>
        <div className={styles.links}>
          <label className="min-w-0 flex-1">
            무료 단톡방
            <input value={chat} onChange={(e) => setChat(e.target.value)} />
          </label>
          <label className="min-w-0 flex-1">
            신청 정보 확인 주소
            <input
              value={application}
              onChange={(e) => setApp(e.target.value)}
            />
          </label>
          <button onClick={() => void settings(d.settings.paused)}>
            링크 저장
          </button>
        </div>
        {automatic && (
          <>
            <div className={styles.sync}>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={!!d.settings.sync_by}
                  onChange={(e) => {
                    const sync = e.target.checked;
                    if (
                      sync &&
                      !confirm(
                        "자동 발송 중 시스템노바에서 무료 신청자를 주기적으로 가져와 이 강의의 무료수강생 명단을 갱신할까요?",
                      )
                    )
                      return;
                    void act(
                      {
                        action: "settings",
                        chat: d.settings.chat,
                        application: d.settings.application,
                        paused: d.settings.paused,
                        sync,
                      },
                      "명단 갱신 설정을 저장했습니다.",
                    );
                  }}
                />
                무료 신청자 명단 자동 갱신
              </label>
              {d.settings.sync_by && (
                <span>
                  {d.settings.synced_at
                    ? "최근 확인 " + kst(d.settings.synced_at)
                    : "첫 갱신 대기"}
                </span>
              )}
              {d.settings.sync_error && (
                <span className="text-red-600">{d.settings.sync_error}</span>
              )}
              <button onClick={() => void settings(!d.settings.paused)}>
                {d.settings.paused ? "자동 발송 재개" : "자동 발송 일시정지"}
              </button>
            </div>
          </>
        )}
      </section>
      <div className={styles.workspace}>
        {!automatic && (
          <nav className={styles.stages} aria-label="수동발송 콘텐츠">
            <button type="button" aria-pressed={!manualKey} aria-controls="email-stage-settings"
              onClick={() => selectManual("")}>
              <strong>새 메일 작성</strong>
              <span>{manualDrafts[""] || (!manualKey && (content.subject || content.body || content.preview)) ? "작성 중" : "빈 메일에서 시작"}</span>
            </button>
            {d.templates.map(template => {
              const selected = manualKey === template.id;
              const local = selected ? content : manualDrafts[template.id];
              const schedule = template.draft_schedule;
              return (
                <button key={template.id} type="button" aria-pressed={selected} aria-controls="email-stage-settings"
                  onClick={() => selectManual(template.id)}>
                  <strong className="line-clamp-2">{(local ?? template.content).subject || "제목 없음"}</strong>
                  <span>{schedule ? stageName(schedule.step, schedule.days) + " · 복사해서 사용" : "수동발송"}
                    {((selected && dirty) || manualDrafts[template.id]) && " · 작성 중"}
                  </span>
                </button>
              );
            })}
          </nav>
        )}
        {automatic && (
          <nav className={styles.stages} aria-label="자동 발송 일정">
            {stages.map((step, i) => {
              const campaign = d.campaigns.find(c => c.step === step);
              const draft = d.templates.find(t => t.draft_schedule?.step === step)?.draft_schedule;
              const selected = stage === step;
              const offset = selected ? days : edits[step]?.days ?? draft?.days ?? campaign?.days;
              const label = stageName(step, offset === "" || offset == null ? undefined : Number(offset));
              const editing = selected ? changed : !!edits[step];
              return (
                <button key={step} type="button" aria-pressed={selected} aria-controls="email-stage-settings"
                  onClick={() => selectStage(step)}>
                  <span className="flex flex-wrap items-center justify-between gap-1">
                    <strong>{label}</strong>
                    <small data-active={!!campaign?.enabled}>{campaign?.enabled ? "활성" : editing ? "작성 중" : draft ? "초안" : "꺼짐"}</small>
                  </span>
                  <span>{labels[i]}</span>
                </button>
              );
            })}
          </nav>
        )}
        <section id="email-stage-settings">
          {!automatic && (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <h2>발송 대상</h2>
                <button
                  aria-pressed={!selection}
                  onClick={() => {
                    updateSelection();
                    showSelected(false);
                  }}
                >
                  발송 가능 전체 {possible.length.toLocaleString("ko-KR")}명
                </button>
                <button
                  aria-pressed={!!selection}
                  onClick={() => {
                    if (!selection) updateSelection([]);
                    showSelected(false);
                  }}
                >
                  직접 선택{" "}
                  {selection ? eligible.toLocaleString("ko-KR") + "명" : ""}
                </button>
              </div>
              <p>신청자 {d.people.length.toLocaleString("ko-KR")}명 · 발송 가능 {possible.length.toLocaleString("ko-KR")}명 · 제외 {(d.people.length-possible.length).toLocaleString("ko-KR")}명</p>
              {!d.people.length ? <p>저장된 신청자가 없습니다. 무료 신청자 명단을 먼저 갱신하세요.</p>
                : !possible.length && <p>발송 가능한 주소가 없습니다. 신청자 탭에서 제외 사유를 확인하고 광고 이메일 수신 동의 증빙이 있는 경우에만 동의를 등록하세요.</p>}
              {(selection || !possible.length) && d.people.length > 0 && (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      aria-label="수신자 검색"
                      placeholder="신청자 이름 또는 이메일 검색"
                      value={query}
                      onChange={(e) => search(e.target.value)}
                    />
                    <label>
                      <input
                        type="checkbox"
                        checked={onlySelected}
                        disabled={!selection}
                        onChange={(e) => showSelected(e.target.checked)}
                      />{" "}
                      선택한 사람만 보기
                    </label>
                    <button
                      disabled={!selection || !visible.some(p=>p.eligible)}
                      onClick={() => selection &&
                        updateSelection([
                          ...new Set([
                            ...selection,
                            ...visible.filter(p=>p.eligible).map((p) => p.email),
                          ]),
                        ])
                      }
                    >
                      검색 결과 추가
                    </button>
                    <button disabled={!selection}
                      onClick={() => {
                        updateSelection([]);
                        showSelected(false);
                      }}
                    >
                      선택 해제
                    </button>
                  </div>
                  <div className="max-h-64 overflow-auto">
                    {!visible.length ? <p>{onlySelected ? "선택한 사람만 보기 설정과 검색어를 확인하세요." : "신청자 명단에 일치하는 사람이 없습니다. 명단 밖 주소는 미리보기 아래 ‘수신거부 테스트’에서 입력하세요."}</p> : <Rows
                      heads={["선택", "이름", "이메일", "발송 상태"]}
                      rows={visible.length}
                      render={(i) => {
                        const p = visible[i];
                        return (
                          <>
                            <td>
                              <input
                                type="checkbox"
                                aria-label={(p.username || p.email) + " 수신"}
                                disabled={!selection || !p.eligible}
                                checked={p.eligible && !!selection?.has(p.email)}
                                onChange={() => {
                                  const next = new Set(selection);
                                  if (next.has(p.email)) next.delete(p.email);
                                  else next.add(p.email);
                                  updateSelection([...next]);
                                }}
                              />
                            </td>
                            <td>{p.username}</td>
                            <td>{p.email}</td>
                            <td>{p.eligible ? "발송 가능" : p.reason}</td>
                          </>
                        );
                      }}
                    />}
                  </div>
                </>
              )}
            </>
          )}
          {automatic ? <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2>{stageLabel}</h2>
              {active && <button onClick={() => void act({action:"disable", id:active.id}, "단계를 중지했습니다.")}>이 단계 끄기</button>}
            </div>
            {active && <p>활성 일정 · {stage === "welcome" ? "신규 신청 시" : nurture ? `신청 후 ${active.delay_minutes?.toLocaleString("ko-KR")}분` : kst(dueAt(d.course.free_webinar_at, active.days!, active.at_time!)) || "일정 미정"}</p>}
            {stage === "welcome" && <p>무료특강 신청 직후 발송</p>}
            {dayTime(stage) && <p>{kst(dueAt(d.course.free_webinar_at, 0, time)) || "웨비나 일정 미정"} (한국 시간)</p>}
            {nurture && (
              <>
                <label className="flex flex-wrap items-center gap-2">
                  신청 완료 후
                  <GroupedNumberInput aria-label="웰컴 발송 지연 시간" className="w-20 text-center"
                    min={0} max={maxWelcomeDelay} value={delay}
                    onValueChange={value => { setDelay(value); confirmTest(false); }} />
                  분 뒤 발송
                </label>
                {!validDelay && <p role="alert">0~1,440분 사이의 정수를 입력하세요.</p>}
                <p>활성화 이후 신청한 광고 수신 동의자에게만 발송합니다. 웨비나 시작 이후에는 발송하지 않습니다.</p>
                {legacy && <button type="button" onClick={() => {
                  if ((content.subject || content.preview || content.body) && !confirm("현재 편집 내용 대신 기존 신청 안내를 새 초안으로 불러올까요?")) return;
                  reset(legacy.content);
                  toast("기존 내용을 불러왔습니다. 확인 후 임시 저장하세요.", { tone: "info" });
                }}>기존 신청 안내를 웰컴 초안으로 복사</button>}
              </>
            )}
            {!onApplication(stage) && !dayTime(stage) && (
              <div className="flex flex-wrap items-center gap-2">
                웨비나{" "}
                <GroupedNumberInput
                  aria-label="며칠 전"
                  className="w-16 text-center"
                  value={days}
                  onValueChange={setDays}
                  min={1}
                  max={365}
                />
                일 전{" "}
                <input
                  type="time"
                  aria-label="발송 시각"
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                />
                {days && time && Number(days) <= 365 && (
                  <span className="text-sm text-muted-foreground">
                    {kst(dueAt(d.course.free_webinar_at, Number(days), time))}
                  </span>
                )}
              </div>
            )}
          </> : <h2>이메일 콘텐츠</h2>}
          {automatic && stage !== "welcome" && <select
            aria-label="저장한 콘텐츠"
            value={id}
            onChange={(e) => load(e.target.value)}
          >
            <option value="">새 콘텐츠</option>
            {d.templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.content.subject || "제목 없음"}
              </option>
            ))}
          </select>}
          {receipt && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <p>광고 수신 미동의자에게도 발송됩니다. 신청 내역과 참여 방법만 작성하세요.</p>
              <button type="button" disabled={isDefaultReceipt(content)}
                onClick={() => { if (confirm("현재 편집 내용을 기본 안내문으로 바꾸시겠습니까? 임시 저장 전까지 저장본은 유지됩니다.")) reset(welcome, id); }}>
                기본 안내문 복원
              </button>
            </div>
          )}
          <label>
            제목
            <input
              maxLength={200}
              value={content.subject}
              onChange={(e) =>
                reset({ ...content, subject: e.target.value }, id)
              }
            />
          </label>
          <label>
            미리보기 문구
            <input
              maxLength={300}
              value={content.preview}
              onChange={(e) =>
                reset({ ...content, preview: e.target.value }, id)
              }
            />
          </label>
          <div className="flex flex-wrap gap-1">
            {variables.filter(v => !receipt || v !== "unsubscribe_link").map((v) => (
              <button key={v} onClick={() => insert("{{" + v + "}}")}>
                {v}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-1">
            <button
              onClick={() =>
                insert(
                  "**" +
                    (content.body.slice(
                      body.current?.selectionStart,
                      body.current?.selectionEnd,
                    ) || "강조") +
                    "**",
                )
              }
            >
              굵게 + 형광펜
            </button>
            <button type="button" onClick={() => insertBlock("## " + (body.current?.value.substring(body.current.selectionStart, body.current.selectionEnd) || "소제목"))}>소제목</button>
            <button type="button" onClick={() => insertBlock("- 질문을 입력하세요\n  설명을 입력하세요")}>질문과 설명</button>
            <button type="button" onClick={() => insertBlock("[버튼:카카오톡 단톡방 입장]({{group_chat_link}})")}>단톡방 버튼</button>
            {receipt ? (
              <button type="button" onClick={() => insert("[신청 정보 확인]({{application_link}})")}>신청 정보 링크</button>
            ) : <>
            <button type="button" onClick={() => {
              const field = body.current;
              const selection = field?.value.substring(field.selectionStart,field.selectionEnd).trim();
              insertBlock((selection || "첫 번째 항목\n두 번째 항목\n세 번째 항목").split("\n").map(row => "✅ " + row.replace(/^(?:✅|[-•*])\s*/, "")).join("\n"));
            }}>체크리스트</button>
            <button type="button" onClick={async()=>{
              const response=await act({action:"letters"});
              if(response && Array.isArray(response.letters)) setFullLetters(response.letters);
            }}>레터 전체 읽기</button>
            {fullLetters && <Suspense fallback={<span>편집기 여는 중…</span>}><LetterEditor initial={fullLetters} act={act}
              signup={d.course.landing_page_link || d.settings.application || ""} close={()=>setFullLetters(null)}
              insert={url=>insertBlock("[버튼:레터 전체 읽기 →]("+url+")")}/></Suspense>}
            {["이전 레터 다시 읽기","비포·애프터","질문 카드","성과표"].map(item=>
              <button type="button" key={item} onClick={()=>{setLetterId("");setSection(item);}}>{item}</button>)}
            <Dialog open={!!section} onOpenChange={open=>{if(!open && !sharing)setSection("");}}>
              <DialogContent aria-describedby={undefined} className="max-h-[90dvh] overflow-y-auto">
                <DialogHeader><DialogTitle>{section}</DialogTitle></DialogHeader>
                <form className="grid min-w-0 gap-4 text-sm [&_label]:grid [&_label]:gap-2 [&_label]:min-w-0 [&_input]:rounded-md [&_input]:border [&_input]:p-2 [&_textarea]:rounded-md [&_textarea]:border [&_textarea]:p-2"
                  onSubmit={e=>{e.preventDefault();void addSection(new FormData(e.currentTarget));}}>
                  {section === "성과표" ? <>
                    <label>표 내용<textarea required name="rows" rows={6} defaultValue={"배운 것 | 실제로 실행한 것 | 달라진 결과\n포지셔닝 | 서비스 이름 변경 | 첫 문의 접수\n단가 설정 | 최소 단가 적용 | 수익 개선"}/></label>
                    <p>한 줄에 한 행씩 입력하세요. 세 칸을 | 기호로 구분하거나 엑셀에서 복사해 붙여넣으세요.</p>
                    <div className="flex gap-4">
                      <label>머리글 배경<input type="color" name="head" defaultValue="#1d2455"/></label>
                      <label>결과 제목<input type="color" name="accent" defaultValue="#d6f25b"/></label>
                      <label>결과 배경<input type="color" name="last" defaultValue="#f3f5ff"/></label>
                    </div>
                  </> : section === "비포·애프터" ? <>
                    <label className="rounded-xl bg-[#f8f9fb] p-4 text-slate-700">BEFORE<textarea name="before" required rows={3} placeholder="영상편집 해드립니다" /></label>
                    <label className="rounded-xl bg-[#f3f5ff] p-4 font-bold text-slate-900">AFTER<textarea name="after" required rows={3} placeholder="인스타 감성 한스푼, 매출을 부르는 홍보 영상 이미지" /></label>
                  </> : section === "질문 카드" ? <>
                    <label>카드 제목<input name="title" placeholder="비워 두면 질문 수에 맞춰 제목이 들어갑니다." /></label>
                    <label>질문 목록<textarea required name="questions" rows={6} placeholder="질문을 한 줄에 하나씩 입력하세요. Q1부터 자동으로 번호가 붙습니다." /></label>
                  </> : <>
                    <label>같은 강의의 저장된 레터<select required className="w-full rounded-md border p-2" value={letterId} onChange={e=>setLetterId(e.target.value)}>
                      <option value="">{letters.length?"레터 선택":"선택할 다른 레터가 없습니다"}</option>
                      {letters.map(t=><option key={t.id} value={t.id}>{t.content.subject} {t.updated_at && " · "+kst(t.updated_at)}</option>)}
                    </select></label>
                    {letter && <div className="max-h-44 overflow-auto whitespace-pre-wrap break-all rounded-md bg-muted p-3">{letter.content.body}</div>}
                    <label>버튼 문구<input name="label" required defaultValue="이전 레터 다시 읽기 →" /></label>
                    <p>링크를 가진 누구나 현재 저장본을 읽을 수 있습니다. 이름 변수는 ‘수강생’으로 바뀝니다. 직접 입력한 개인정보와 링크를 확인하세요.</p>
                  </>}
                  <button type="submit" disabled={sharing || (section==="이전 레터 다시 읽기" && !letter)} className="rounded-lg bg-primary py-3 font-bold text-primary-foreground disabled:opacity-50">{section==="이전 레터 다시 읽기"?"공개 링크 생성 및 버튼 삽입":"본문에 추가"}</button>
                </form>
              </DialogContent>
            </Dialog>
            <button type="button" onClick={() => setLiveOpen(true)}>일정 + 혜택</button>
            <Dialog open={liveOpen} onOpenChange={setLiveOpen}>
              <DialogContent aria-describedby={undefined}>
                <DialogHeader><DialogTitle>일정과 참여 혜택</DialogTitle></DialogHeader>
                <form className="grid gap-4 text-sm [&_label]:grid [&_label]:gap-1 [&_input]:min-w-0 [&_input]:rounded-md [&_input]:border [&_input]:bg-white [&_input]:p-2" onSubmit={event => {
                  event.preventDefault();
                  const data = new FormData(event.currentTarget);
                  const field = (key:string) => String(data.get(key) || "").trim();
                  if (!field("first") || !field("second")) return toast("두 가지 혜택을 입력하세요.", {tone:"error"});
                  const schedule = scheduleBox(field("heading") || undefined, field("place") || undefined);
                  if (insertBlock(schedule + "\n" + benefitsBox(field("first"),field("second")))) setLiveOpen(false);
                }}>
                  <div className="grid gap-2 rounded-2xl bg-[#f4f6f9] p-4 text-center text-slate-900">
                    <textarea name="heading" aria-label="강의 일정 제목" rows={2} placeholder={d.course.name} className="w-full rounded-md border bg-white p-2 text-center font-bold" />
                    <p className="text-xs text-slate-600">비워 두면 강의명이 자동으로 들어갑니다.</p>
                    <p>📅 {Object.values(webinarDisplay(d.course.free_webinar_at)).join(" ").trim() || "일정 미정"}</p>
                    <input name="place" aria-label="진행 장소" defaultValue="온라인 무료 라이브" className="text-center" />
                  </div>
                  <div className="grid gap-3 rounded-2xl bg-[#eef3ff] p-4 text-slate-900">
                    <strong>🎁 이번 라이브 참여 혜택</strong>
                    <label>① 신청 혜택<input required name="first" placeholder="예) 실행 체크리스트 (1/6 메일 발송)" /></label>
                    <label>② 끝까지 참여 혜택<input required name="second" placeholder="예) 포트폴리오 PPT 템플릿 + 특강 요약 자료집 PDF" /></label>
                  </div>
                  <button type="submit" className="rounded-lg bg-primary py-3 font-bold text-primary-foreground">두 상자 본문에 넣기</button>
                </form>
              </DialogContent>
            </Dialog>
            <button type="button" onClick={() => insertBlock(scheduleBox())}>강의 일정 상자</button>
            <button type="button" onClick={() => insertBlock(benefitsBox())}>참여 혜택 상자</button>
            <button type="button" onClick={() => setGuideOpen(true)}>자료집 양식</button>
            <Dialog open={guideOpen} onOpenChange={open => { if (!addingGuide) setGuideOpen(open); }}>
              <DialogContent aria-describedby={undefined}>
                <DialogHeader><DialogTitle>자료집 양식</DialogTitle></DialogHeader>
                <form className="grid gap-4 text-sm [&_label]:grid [&_label]:gap-1 [&_input]:rounded-md [&_input]:border [&_input]:p-2"
                  onSubmit={event => { event.preventDefault(); void addGuide(new FormData(event.currentTarget)); }}>
                  <label>자료집 제목<input name="title" required defaultValue="📖 프리랜서 실전 수익화 노하우 자료집" /></label>
                  <label>표지 이미지 (선택)<input type="file" name="image" accept="image/png,image/jpeg,image/webp" /></label>
                  <label>자료집 링크<input name="url" type="url" required placeholder="https://" /></label>
                  <label>버튼 문구<input name="label" required defaultValue="자료집 이어서 보기 →" /></label>
                  <p className="text-muted-foreground">예시 질문 3개와 쪽별 링크가 들어갑니다. 본문에서 문구와 링크를 수정하세요.</p>
                  <button disabled={addingGuide} className="rounded-lg bg-[#d6f25b] py-3 font-bold text-slate-900">{addingGuide ? "추가 중…" : "본문에 양식 넣기"}</button>
                </form>
              </DialogContent>
            </Dialog>
            {["링크", "버튼"].map((k) => (
              <button
                key={k}
                onClick={() => {
                  const title = prompt(k + " 문구"),
                    url = title && prompt("HTTPS 주소 또는 링크 변수");
                  if (url)
                    (k === "버튼" ? insertBlock : insert)(
                      "[" +
                        (k === "버튼" ? "버튼:" : "") +
                        title +
                        "](" +
                        url +
                        ")",
                    );
                }}
              >
                {k}
              </button>
            ))}
            <button type="button" onClick={() => {
              const field = body.current;
              const selected = field ? content.body.slice(field.selectionStart, field.selectionEnd) : "";
              const current = emailVideo(selected);
              setVideoUrl(current?.videoId ? current.href : "");
              setFileUrl(current?.mp4 ?? "");
            }}>유튜브 영상 · MP4</button>
            <Dialog open={videoUrl !== null} onOpenChange={open => { if (!open) setVideoUrl(null); }}>
              <DialogContent aria-describedby={undefined}>
                <DialogHeader><DialogTitle>영상 삽입</DialogTitle></DialogHeader>
                <label className="grid gap-2 text-sm">유튜브 주소
                  <input type="url" className="w-full rounded-md border px-3 py-2" placeholder="https://youtu.be/…" value={videoUrl ?? ""} onChange={e => setVideoUrl(e.target.value)} />
                </label>
                <label className="grid gap-2 text-sm">메일 내 재생용 MP4 주소
                  <input type="url" className="w-full rounded-md border px-3 py-2" placeholder="https://example.com/video.mp4" value={fileUrl} onChange={e => setFileUrl(e.target.value)} />
                </label>
                <p className="text-sm text-muted-foreground">로그인 없이 열리는 MP4 주소를 넣으면 지원하는 메일 앱에서 바로 재생됩니다. 유튜브 주소만 넣으면 썸네일과 링크가 표시됩니다.</p>
                {(videoUrl || fileUrl) && !video && <p role="alert" className="text-sm text-red-600">유튜브 영상 또는 MP4 파일의 HTTPS 주소를 확인해 주세요.</p>}
                {video && <VideoPlayer video={video} />}
                <button type="button" className="rounded-md bg-primary px-4 py-2 text-primary-foreground disabled:opacity-50" disabled={!video} onClick={() => {
                  if (!video) return;
                  const start = body.current?.selectionStart ?? content.body.length;
                  const end = body.current?.selectionEnd ?? start;
                  const before = content.body.slice(0, start);
                  const after = content.body.slice(end);
                  const text = (before && !before.endsWith("\n") ? "\n" : "") + videoLine + (after.startsWith("\n") ? "" : "\n");
                  if (insert(text)) setVideoUrl(null);
                }}>본문에 넣기</button>
              </DialogContent>
            </Dialog>
            <label className="cursor-pointer rounded-md border px-3 py-2">
              이미지
              <input
                className="hidden"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                multiple
                onChange={(e) => {
                  const files = Array.from(e.target.files ?? []);
                  e.target.value = "";
                  void insertImages(files);
                }}
              />
            </label>
            </>}
          </div>
          <textarea
            ref={body}
            rows={13}
            aria-label="이메일 본문"
            placeholder={receipt ? "신청 내역과 참여 방법을 입력하세요." : "이메일 본문 · 이미지 붙여넣기(Ctrl+V)"}
            onPaste={event => {
              const images = Array.from(event.clipboardData.files).filter(file => file.type.startsWith("image/"));
              if (!images.length) return;
              event.preventDefault();
              if (receipt) return toast("이미지는 웰컴 이메일에 넣어 주세요.", { tone: "info" });
              void insertImages(images);
            }}
            maxLength={30000}
            value={content.body}
            onChange={(e) => reset({ ...content, body: e.target.value }, id)}
          />
          {buttons.length>0 && <div className="flex flex-wrap items-center gap-2"><span className="text-sm">버튼 색상</span>
            {buttons.map(match=><label key={match.index} className="flex max-w-full items-center gap-2 rounded-lg border px-2 py-1 text-sm">
              <input aria-label={match[2]+" 버튼 색상"} type="color" className="h-8 w-10 cursor-pointer" value={match[1]||"#d6f25b"}
                onChange={e=>{
                  const start=match.index!+3;
                  reset({...content,body:content.body.slice(0,start)+e.target.value+content.body.slice(start+(match[1]?.length||0))},id);
                }}/>
              <span className="truncate">{match[2]}</span>
            </label>)}
          </div>}
          {!receipt && <>
          <p className="text-sm text-muted-foreground">메일 안에서 재생하려면 MP4 주소를 한 줄에 붙여넣거나 영상 삽입에서 유튜브 주소와 함께 입력하세요.</p>
          {videos.length > 0 && <div className="flex flex-wrap gap-2">
            {videos.map((item, index) => (
              <button type="button" key={index} onClick={() => setPlaying(item)}>
                ▶ 영상 {(index + 1).toLocaleString("ko-KR")} 미리보기
              </button>
            ))}
          </div>}
          <Dialog open={!!playing} onOpenChange={open => { if (!open) setPlaying(null); }}>
            <DialogContent aria-describedby={undefined}>
              <DialogHeader><DialogTitle>영상 미리보기</DialogTitle></DialogHeader>
              {playing && <VideoPlayer video={playing} />}
            </DialogContent>
          </Dialog>
          </>}
          {issue && <p role="alert" className="text-sm text-red-600">{issue}</p>}
          <div className="flex flex-wrap gap-2">
            <button disabled={!validDelay || !!issue} onClick={() => save()}>임시 저장</button>
            <button disabled={!id || !validDelay || stage === "welcome"} onClick={() => save(true)}>
              복제
            </button>
            <button
              aria-pressed
              disabled={!!issue}
              onClick={async () =>
                show(await act({ action: "preview", content, step: stage }))
              }
            >
              미리보기
            </button>
          </div>
        </section>
        <section className={styles.preview}>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="mr-auto">미리보기</h2>
            {["PC", "모바일", "HTML"].map((k) => (
              <button
                key={k}
                aria-pressed={k === mode}
                onClick={() => setMode(k)}
              >
                {k}
              </button>
            ))}
          </div>
          {preview ? (
            <>
              <strong>{preview.subject}</strong>
              {preview.preview && <p className="break-words">{preview.preview}</p>}
              {mode === "HTML" ? (
                <pre className="max-h-96 overflow-auto whitespace-pre-wrap break-all">
                  {preview.html}
                </pre>
              ) : (
                <iframe
                  sandbox=""
                  title="이메일 미리보기"
                  srcDoc={preview.html}
                  className="mx-auto h-[65vh] min-h-96 w-full rounded-lg border bg-white"
                  style={{ maxWidth: mode === "모바일" ? 360 : 640 }}
                />
              )}
            </>
          ) : (
            <p>{issue ? "안내 문구를 수정하면 미리보기가 표시됩니다." : previewStatus || (content.subject.trim() && content.body.trim()
              ? "미리보기를 불러오는 중…" : "제목과 본문을 입력하면 미리보기가 표시됩니다.")}</p>
          )}
          {nurture ? <p>신규 신청자별로 동의 및 차단 상태를 확인합니다.</p> : <p>
            {stage === "welcome" ? "정보성 안내 가능" : automatic ? "광고 발송 가능" : "선택한 발송 대상"}{" "}
            {(stage === "welcome" ? assumed : eligible).toLocaleString("ko-KR")}명 · 제외{" "}
            {(d.people.length - (stage === "welcome" ? assumed : eligible)).toLocaleString("ko-KR")}명
          </p>}
          {!d.live && !onApplication(stage) && (
            <p>
              전원 동의 가정 시 예상 대상 {assumed.toLocaleString("ko-KR")}명 ·
              모의 계산
            </p>
          )}
          {linksChanged && (
            <p>변경한 링크를 저장한 뒤 미리보기를 다시 확인하세요.</p>
          )}
          <button
            disabled={!d.configured || !preview || dirty || linksChanged || !!issue}
            onClick={async () =>
              confirmTest(
                !!(await act(
                  { action: "test", id, version: saved?.updated_at },
                  "테스트 이메일을 발송했습니다.",
                )),
              )
            }
          >
            테스트 발송 · {d.testEmail}
          </button>
          <DeliveryTest act={act} id={id} version={saved?.updated_at} templates={d.templates} seriesReady={d.live && !linksChanged}
            ready={!!(d.live && preview && !dirty && !linksChanged && !issue)} />
          {!automatic && (
            <label>
              예약 일시 (비우면 즉시 발송)
              <input
                type="datetime-local"
                value={due}
                onChange={(e) => {
                  request.current = "";
                  schedule(e.target.value);
                }}
              />
            </label>
          )}
          <button
            aria-pressed
            disabled={
              !!issue ||
              !tested ||
              !d.live ||
              dirty ||
              linksChanged ||
              (!automatic && (!eligible || !d.revision))
            }
            onClick={approve}
          >
            {automatic
              ? "단계 저장 및 활성화"
              : due
                ? "예약 발송"
                : "즉시 발송"}
          </button>
        </section>
      </div>
    </>
  );
}
