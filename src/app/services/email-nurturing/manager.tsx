"use client";
import { lazy, Suspense, useEffect, useState, useMemo } from "react";
import { takeEmailDashboard } from "@/lib/email-nurturing/preload";
import { SummaryLoading } from "./summary-loading";
import { toast } from "@/components/ui/toast";
import type { Dashboard } from "@/lib/email-nurturing/dashboard";
import { Rows } from "./rows";
import { DeliveryStatus } from "./delivery-status";
import { SeriesTest } from "./delivery-test";
import { SendPerformance, type ComposeFor } from "./send-performance";
import {
  emailSummary,
  engagement,
  group,
} from "@/lib/email-nurturing/analytics";
import {
  type Content,
  kst,
  statusNames,
  dueAt,
} from "@/lib/email-nurturing/model";
import { MarkdownUpload } from "./markdown-upload";
import { contrast, defaultColors, emailColors, highlightStyle, hexPattern } from "@/lib/email-nurturing/letter-colors";
import { Settings2 } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import styles from "./panel.module.css";
const Composer = lazy(() => import("./composer").then(m => ({ default: m.Composer })));
const tabs = [
  "대시보드",
  "신청자",
  "수동발송",
  "자동 발송",
  "발송 이력",
];
const n = (x: number) => x.toLocaleString("ko-KR");
export type Act = (
  body: object,
  notice?: string,
) => Promise<Record<string, string> | null>;
async function api(url: string, body?: object) {
  const res = await fetch(
    url,
    body
      ? {
          method: "POST",
          body: body instanceof FormData ? body : JSON.stringify(body),
          headers:
            body instanceof FormData
              ? {}
              : { "Content-Type": "application/json" },
        }
      : { cache: "no-store" },
  );
  const result = await res.json();
  if (!res.ok) throw new Error(result.error || "요청에 실패했습니다.");
  return result;
}
export function Manager({
  viewer = "",
  courses,
  initialCourseId,
  initialAutomatic = false,
}: {
  initialAutomatic?: boolean;
  viewer?: string;
  initialCourseId?: string;
  courses: { id: string; label: string }[];
}) {
  const [id, choose] = useState(initialCourseId
    ? courses.find(c => c.id === initialCourseId)?.id ?? ""
    : courses[0]?.id ?? "");
  const [options, showOptions] = useState(false);
  const selector = (
    <label className="grid min-w-0 gap-2 text-sm font-medium">강의 연결
      <select aria-label="강의 연결" className="w-full min-w-0 rounded-md border bg-background p-2" value={id}
        onChange={e => {
          const next = e.target.value;
          if (id && !confirm("다른 강의로 전환하면 저장하지 않은 내용이 사라집니다. 전환할까요?")) return;
          choose(next);
          const url = new URL(window.location.href);
          url.searchParams.set("courseId", next);
          window.history.replaceState(null, "", url);
        }}>
        {!id && <option value="">강의 선택</option>}
        {courses.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
      </select>
    </label>
  );
  const header = (action?: React.ReactNode) => (
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-bold">이메일 육성</h1>
        <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">{courses.find(c => c.id === id)?.label}</span>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {action}
          <button type="button" className="inline-flex items-center gap-2" onClick={() => showOptions(true)}><Settings2 size={16}/>옵션</button>
        </div>
      </header>
  );
  return (
    <main className={styles.panel}>
      {id ? <Detail viewer={viewer} header={header} key={id} id={id} initialAutomatic={initialAutomatic} options={options} showOptions={showOptions} selector={selector} /> :
        <>{header()}<p>{initialCourseId ? "해당 강의는 이메일 육성을 시작할 수 없습니다." : "선택 가능한 강의가 없습니다."}</p>
        <Options open={options} change={showOptions} selector={selector}/></>}
    </main>
  );
}
type OptionProps = {open:boolean; change:(value:boolean)=>void; selector:React.ReactNode};
function Options({open, change, selector, children, busy}:OptionProps & {children?:React.ReactNode; busy?:boolean}) {
  return <Dialog open={open} onOpenChange={change}>
    <DialogContent aria-describedby={undefined} className="max-h-[90dvh] min-w-0 overflow-y-auto sm:max-w-xl">
      <DialogHeader><DialogTitle>이메일 육성 옵션</DialogTitle></DialogHeader>
      <fieldset disabled={busy} className="grid min-w-0 gap-4">
        {selector}
        {children}
      </fieldset>
    </DialogContent>
  </Dialog>;
}
function ColorField({label, value, change}: {label: string; value: string; change: (color: string) => void}) {
  const valid = hexPattern.test(value);
  return <div className="grid min-w-0 gap-1.5">
    <label className="font-medium" htmlFor={label}>{label}</label>
    <div className="flex items-center gap-2">
      <input type="color" id={label} value={valid ? value.toLowerCase() : "#000000"}
        className="h-9 w-10 shrink-0 cursor-pointer rounded-md border bg-background p-1"
        onChange={e => change(e.target.value)} />
      <input aria-label={label+" 코드"} className="h-9 w-full min-w-0 rounded-md border px-2 font-mono uppercase"
        value={value} maxLength={7} pattern="#[a-fA-F0-9]{6}" required aria-invalid={!valid}
        onChange={e => change(e.target.value.replace(/^([a-fA-F0-9])/, "#$1"))} />
    </div>
    {!valid && <span className="text-xs text-red-600">#과 여섯 자리 색상 코드를 입력하세요.</span>}
  </div>;
}
function LinkSettings({d,act,close}:{d:Dashboard;act:Act;close:()=>void}) {
  const {settings}=d;
  const [colors,setColors]=useState(()=>emailColors(settings));
  const palette=emailColors({...settings,...colors});
  const [chat,setChat]=useState(settings.chat);
  const [application,setApplication]=useState(settings.application);
  const [sync,setSync]=useState(!!settings.sync_by);
  const [saving,setSaving]=useState(false);
  return <form className="grid min-w-0 gap-4 text-sm" onSubmit={async e=>{
    e.preventDefault();
    if(saving)return;
    setSaving(true);
    const saved=await act({action:"settings",...palette,chat:chat.trim(),application:application.trim(),paused:settings.paused,
      ...(sync!==!!settings.sync_by?{sync}:{})},"옵션을 저장했습니다.");
    setSaving(false);
    if(saved)close();
  }}>
    <label className="grid gap-2">무료 단톡방<input className="min-w-0 rounded-md border p-2" type="url" value={chat} onChange={e=>setChat(e.target.value)}/></label>
    <label className="grid gap-2">신청 정보 확인 주소<input className="min-w-0 rounded-md border p-2" type="url" value={application} onChange={e=>setApplication(e.target.value)}/></label>
    <fieldset className="grid min-w-0 gap-3 rounded-xl border p-3">
      <div className="flex items-center justify-between gap-3">
        <strong>이메일 색상</strong>
        <button type="button" className="rounded border px-2 py-1 text-xs" onClick={()=>setColors(defaultColors)}>기본색 복원</button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <ColorField label="강조색" value={colors.highlight_color} change={highlight_color=>setColors({...colors,highlight_color})}/>
        <ColorField label="버튼색" value={colors.button_color} change={button_color=>setColors({...colors,button_color})}/>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-3 rounded-lg border bg-white p-3 text-center">
        <strong style={highlightStyle(palette.highlight_color)}>강조 문구</strong>
        <span className="rounded-lg px-4 py-2 font-semibold" style={{backgroundColor:palette.button_color,color:contrast(palette.button_color)}}>단톡방 입장</span>
      </div>
      <p className="text-xs text-muted-foreground">이 강의의 수동·자동 메일에 적용됩니다. 버튼별로 지정한 색은 유지됩니다.</p>
    </fieldset>
    <div>
      <label className="flex cursor-pointer items-center justify-between gap-3 font-medium">무료 신청자 명단 자동 갱신
        <input type="checkbox" role="switch" className="peer sr-only" checked={sync} onChange={e=>setSync(e.target.checked)}/>
        <span aria-hidden className="rounded-full bg-gray-200 px-3 py-1 text-xs text-gray-800 peer-checked:bg-blue-600 peer-checked:text-white peer-focus-visible:ring-2">{sync?"ON":"OFF"}</span>
      </label>
      {sync && <p className="mt-1 text-xs text-muted-foreground">자동 발송 중 시스템노바 명단을 갱신합니다. {settings.synced_at?"최근 확인 "+kst(settings.synced_at):""}</p>}
      {settings.sync_error && <p className="text-red-600">{settings.sync_error}</p>}
    </div>
    <button className="justify-self-end rounded-md bg-blue-600 px-4 py-2 text-white" disabled={saving}>{saving?"저장 중":"옵션 저장"}</button>
  </form>;
}
function Detail({ viewer, id, initialAutomatic, options, showOptions, selector, header }: { viewer:string; header:(action?:React.ReactNode)=>React.ReactNode; id: string; initialAutomatic: boolean; options:boolean; showOptions:OptionProps["change"]; selector:React.ReactNode }) {
  const url = "/api/email-nurturing/" + id;
  const [data, set] = useState<Dashboard>(),
    [error, fail] = useState(""),
    [busy, wait] = useState(false),
    [tab, open] = useState(initialAutomatic ? 3 : 0),
    [email, select] = useState("");
  const [recipients, setRecipients] = useState<string[]>();
  const [draft, setDraft] = useState<Content>();
  const compose: ComposeFor = (addresses, content) => {
    setDraft(content);
    setRecipients(addresses);
    open(2);
    window.scrollTo(0, 0);
  };
  const [importRevision, imported] = useState(0);
  const [refresh, reload] = useState(0);
  useEffect(() => {
    let ignore = false;
    const load = async () => (!refresh && await takeEmailDashboard(id, viewer)) || api(url);
    load()
      .then((d) => {
        if (!ignore) {
          set(d);
          fail("");
        }
      })
      .catch((e) => {
        if (!ignore) fail(e.message);
      });
    return () => {
      ignore = true;
    };
  }, [url, refresh, id, viewer]);
  const act: Act = async (body, notice) => {
    wait(true);
    try {
      const result = await api(url, body);
      if (notice) {
        toast(notice);
        if ("action" in body && body.action === "import-md" && result.templates) {
          const ids = new Set(result.templates.map((v: {id:string}) => v.id));
          set(current => current && ({ ...current, templates: [...result.templates, ...current.templates.filter(t => !ids.has(t.id))] }));
          imported(n => n + 1);
        } else if ("action" in body && body.action === "save" && result.template) {
          set(current => current && ({
            ...current,
            templates: [result.template, ...current.templates.filter(t => t.id !== result.id)],
          }));
        } else reload((x) => x + 1);
      }
      return result;
    } catch (e) {
      toast(e instanceof Error ? e.message : "처리하지 못했습니다.", {
        tone: "error",
      });
      return null;
    } finally {
      wait(false);
    }
  };
  const dialog = <Options open={options} change={showOptions} selector={selector} busy={busy}>
    {data && !error && <>
      <MarkdownUpload d={data} act={act}/>
      <SeriesTest act={act} templates={data.templates} ready={data.live} />
      <LinkSettings d={data} act={act} close={()=>showOptions(false)}/>
    </>}
  </Options>;
  if (error)
    return (
      <>{header()}{dialog}<p>
        {error} <button onClick={() => reload((x) => x + 1)}>다시 시도</button>
      </p></>
    );
  if (!data) return <>{header()}{dialog}<SummaryLoading /></>;
  return (
    <>
    {header(<button type="button" disabled={busy} onClick={() => void act({
      action: "settings", chat: data.settings.chat, application: data.settings.application, paused: !data.settings.paused,
    }, data.settings.paused ? "자동 발송을 재개했습니다." : "자동 발송을 일시정지했습니다.")}>
      {data.settings.paused ? "자동 발송 재개" : "자동 발송 일시정지"}
    </button>)}
    <fieldset disabled={busy} className="min-w-0 space-y-4">
      {dialog}
      <nav className="flex flex-wrap gap-2">
        {tabs.map((t, i) => (
          <button
            key={t}
            aria-pressed={tab === i}
            onClick={() => {
              select("");
              if (i !== tab) {
                setRecipients(undefined);
                setDraft(undefined);
              }
              open(i);
            }}
          >
            {t}
          </button>
        ))}

      </nav>
      {!data.live && (
        <p className="rounded-lg bg-amber-50 p-3 text-amber-900">
          {data.stopped ? "전체 이메일 발송이 중지되었습니다. 자동·예약·수동·테스트 발송과 재시도가 모두 중지됩니다." : data.configured
            ? "테스트 발송만 가능합니다."
            : "SES 설정 전입니다. 실제 이메일은 발송되지 않습니다."}
        </p>
      )}
      {tab === 0 && <Overview d={data} compose={compose} />}
      {tab === 1 && (
        <People
          compose={compose}
          d={data}
          act={act}
          history={(address) => {
            select(address);
            open(4);
          }}
        />
      )}
      {(tab === 2 || tab === 3) && (
        <Suspense fallback={<p>편집기를 불러오는 중입니다.</p>}><Composer
          key={tab === 3 ? "auto-" + importRevision : "manual"}
          draft={draft}
          recipients={tab === 2 ? recipients : undefined}
          changeRecipients={setRecipients}
          d={data}
          act={act}
          automatic={tab === 3}
        /></Suspense>
      )}
      {tab === 4 && <History d={data} initial={email} act={act} />}
    </fieldset>
    </>
  );
}
function Cards({ items }: { items: Record<string, string | number> }) {
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {Object.entries(items).map(([k, v]) => (
        <div className="rounded-lg border bg-background p-4" key={k}>
          <div className="text-muted-foreground">{k}</div>
          <strong className="text-lg tabular-nums">
            {typeof v === "number" ? n(v) : v}
          </strong>
        </div>
      ))}
    </div>
  );
}
function Overview({ d, compose }: { d: Dashboard; compose: ComposeFor }) {
  const { people, jobs, events, sales: s } = d;
  const stats = useMemo(() => emailSummary(jobs, events), [jobs, events]);
  const percent = (v:number|null) => v === null ? "—" : v.toLocaleString("ko-KR")+"%";
  const items = [
    ["전체 발송", stats.sent, "통", "text-blue-700 dark:text-blue-300"],
    ["전달 성공",stats.delivered,"통","text-emerald-700 dark:text-emerald-300",percent(stats.deliveryRate)],
    ["누적 반송",stats.bounced,"통","text-orange-700 dark:text-orange-300"],
    ["발송 실패",stats.failed,"건","text-red-700 dark:text-red-300"],
    ["예약 취소",stats.canceled,"건",""],
    ["발송 제외",stats.excluded,"건",""],
    ["발송 대기",stats.queued,"건",""],
    ["처리 중",stats.sending,"건",""],
    ["수신거부",stats.unsubscribed,"통",""],
    ["스팸 신고",stats.complained,"통",""],
    ["열람 추정",stats.opens,"회","",percent(stats.openRate)],
    ["클릭",stats.clicks,"회","",percent(stats.clickRate)],
  ] as const;
  const links = group(
    events.filter((e) => e.kind === "click"),
    (e) => e.link || "",
  );
  const money = (v: number) => (s.hasOrders ? n(v) + "원" : "주문 미확인");
  const metric = (key: keyof typeof s.counts) =>
    s.hasOrders ? n(s.counts[key]) + "건 · " + money(s[key]) : "주문 미확인";
  return (
    <>
      <section aria-label="이메일 발송 요약">
        {d.windowCounts && (
          <div className="mb-3 rounded-lg border p-3 text-sm">
            <strong>전체 강의 영구 반송률 · 재개 후 최근 24시간</strong>
            <p className="mt-1 tabular-nums">
              {d.windowCounts.sent ? percent(Math.round(10000 * d.windowCounts.hard / d.windowCounts.sent) / 100) : "집계 대상 없음"}
              {" · 영구 반송 "}{n(d.windowCounts.hard)}건 / 발송 {n(d.windowCounts.sent)}건
            </p>
            <p className="text-muted-foreground">발신 계정 중지 건은 제외합니다. 100건 미만은 영구 반송 3건부터, 100건 이상은 2.5%부터 전체 발송을 중지합니다.</p>
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2>이메일 발송 요약</h2>
          <span className="text-sm text-muted-foreground">SES 수락 후 결과 대기 {n(stats.accepted)}통</span>
        </div>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6">
          {items.map(([label,value,unit,color,rate]) => (
            <div key={label} className={"rounded-lg border p-3 "+(label==="전체 발송"?"border-blue-200 bg-blue-50 dark:bg-blue-950/50":"")}>
              <div className="text-sm text-muted-foreground">{label}</div>
              <div className="mt-1 flex flex-wrap items-baseline gap-x-2">
                <strong className={"text-xl tabular-nums "+color}>{n(value)}<span className="ml-0.5 text-sm">{unit}</span></strong>
                {rate && <span className="text-xs tabular-nums text-muted-foreground">{rate}</span>}
              </div>
            </div>
          ))}
        </div>
        <div className="mt-2 rounded-lg border p-3">
          <h3 className="text-sm font-semibold">반송 도메인 TOP 5</h3>
          {stats.bounceDomains.length ? (
            <ol className="mt-2 grid gap-2 md:grid-cols-3 xl:grid-cols-5">
              {stats.bounceDomains.map(([domain, count], index) => (
                <li key={domain} className="flex items-center gap-2 rounded-md bg-muted/50 px-3 py-2 text-sm">
                  <span className="text-muted-foreground">{index + 1}위</span>
                  <span className="min-w-0 flex-1 break-all">{domain}</span>
                  <strong className="shrink-0 tabular-nums text-orange-700 dark:text-orange-300">{n(count)}통</strong>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-sm text-muted-foreground">{stats.bounced ? "수신 도메인을 확인할 수 없습니다." : "반송된 이메일이 없습니다."}</p>
          )}
        </div>
        <p className="text-muted-foreground">전체 발송은 발송 시각이 기록된 메일 기준입니다. 열람·클릭 횟수는 반복을 포함하며, 비율은 전체 발송 중 한 번 이상 해당 이벤트가 발생한 메일 기준입니다.</p>
      </section>
      <Cards items={{
        "무료 신청자": people.length,
        "수신 동의": people.filter((p) => p.consent).length,
        "광고 발송 가능": people.filter((p) => p.eligible).length,
        "결제 고객": s.hasOrders ? s.buyers : "주문 미확인",
      }} />
      <SendPerformance d={d} compose={compose} />
      <section>
        <h2>ERP 결제 성과</h2>
        <Cards
          items={{
            "총 결제": money(s.gross),
            순결제: money(s.net),
            취소: money(s.cancel),
            환불: money(s.refund),
            "미매칭 주문": s.unmatched,
            "발송 이후 결제": metric("after"),
            "열람 추정 후 결제": metric("opened"),
            "클릭 후 결제": metric("clicked"),
            "미반응 결제": metric("silent"),
            "추적 링크 확인 결제": s.hasTrackingData
              ? metric("tracked")
              : "추적 ID 미확인",
          }}
        />
        <p>
          저장된 주문내역 기준입니다. 발송·열람·클릭 이후 항목은 중복될 수
          있으며 시간상 연관성만 보여줍니다. 추적 링크는 ERP에서 동일한 클릭
          ID가 확인된 경우만 집계합니다.
        </p>
      </section>
      <section>
        <h2>링크별 클릭</h2>
        {!links.size && "클릭 이력이 없습니다."}
        {[...links].map(([url, rows]) => (
          <div key={url} className="flex justify-between gap-4">
            <span className="break-all">{url}</span>
            <b>{n(rows.length)}회</b>
          </div>
        ))}
      </section>
    </>
  );
}
function People({
  compose,
  d,
  act,
  history,
}: {
  d: Dashboard;
  act: Act;
  history: (s: string) => void;
  compose: ComposeFor;
}) {
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const targets = d.people
    .filter((p) => p.eligible && checked.has(p.email))
    .map((p) => p.email);
  const [q, query] = useState(""),
    [source, setSource] = useState(""),
    [version, setVersion] = useState(""),
    [emails, list] = useState("");
  const rows = d.people.filter((p) =>
    (p.username + " " + p.email).toLowerCase().includes(q.toLowerCase()),
  );
  const steps = useMemo(
    () =>
      new Set(
        d.campaigns
          .filter((c) => !c.step.startsWith("manual:"))
          .map((c) => c.id),
      ),
    [d],
  );
  const auto = useMemo(
    () =>
      group(
        d.jobs.filter((j) => steps.has(j.campaign_id)),
        (j) => j.email,
      ),
    [steps, d],
  );
  return (
    <section>
      <details>
        <summary>신청 시 광고 수신 동의 일괄 등록</summary>
        <div className="grid gap-2 py-3">
          <input
            placeholder="동의 수집 경로"
            value={source}
            onChange={(e) => setSource(e.target.value)}
          />
          <input
            placeholder="동의 문구 버전"
            value={version}
            onChange={(e) => setVersion(e.target.value)}
          />
          <textarea
            placeholder="이메일을 한 줄에 하나씩 입력하세요. 비우면 전체 명단에 적용됩니다."
            value={emails}
            onChange={(e) => list(e.target.value)}
          />
          <button
            disabled={!source.trim() || !version.trim() || !d.revision}
            onClick={() => {
              if (
                confirm(
                  (emails.trim() ? "입력한 주소" : "전체 명단") +
                    "의 신청 시점에 광고 이메일 수신 동의를 받은 증빙을 확인했습니까?",
                )
              )
                void act(
                  {
                    action: "consent",
                    source,
                    version,
                    revision: d.revision,
                    emails: emails.trim()
                      ? emails.trim().split(/\s+/)
                      : undefined,
                  },
                  "수신 동의를 기록했습니다.",
                );
            }}
          >
            신청일시 기준 동의 등록
          </button>
        </div>
      </details>
      <input
        placeholder="이름 또는 이메일"
        value={q}
        onChange={(e) => query(e.target.value)}
      />
      <div className="flex flex-wrap gap-2">
        <button
          onClick={() =>
            setChecked(
              new Set(rows.filter((p) => p.eligible).map((p) => p.email)),
            )
          }
        >
          검색 결과 중 발송 가능자 선택
        </button>
        <button onClick={() => setChecked(new Set())}>선택 해제</button>
        <button
          aria-pressed
          disabled={!targets.length}
          onClick={() => compose(targets)}
        >
          선택한 {n(targets.length)}명에게 메일 작성
        </button>
      </div>
      <Rows
        rows={rows.length}
        heads={[
          "선택",
          "이름",
          "이메일",
          "신청 강의",
          "신청 일시",
          "수신 동의",
          "광고 발송",
          "자동 진행",
        ]}
        render={(i) => {
          const p = rows[i],
            jobs = auto.get(p.email) || [];
          return (
            <>
              <td>
                <input
                  type="checkbox"
                  aria-label={(p.username || p.email) + " 선택"}
                  disabled={!p.eligible}
                  checked={p.eligible && checked.has(p.email)}
                  onChange={() => {
                    const next = new Set(checked);
                    if (next.has(p.email)) next.delete(p.email);
                    else next.add(p.email);
                    setChecked(next);
                  }}
                />
              </td>
              <td>
                <button disabled={!p.email} onClick={() => history(p.email)}>
                  {p.username || "이력"}
                </button>
              </td>
              <td>{p.email}</td>
              <td>{d.course.name}</td>
              <td>{kst(p.appliedAt)}</td>
              <td>{p.consent ? "동의" : "미확인"}</td>
              <td>{p.reason || "가능"}</td>
              <td>
                {d.settings.paused
                  ? "일시정지"
                  : n(jobs.filter((j) => j.sent_at).length) +
                    "건 발송 · " +
                    n(jobs.filter((j) => j.status === "queued").length) +
                    "건 대기"}
              </td>
            </>
          );
        }}
      />
    </section>
  );
}
function MessageCopy({
  courseId,
  jobId,
  title,
}: {
  courseId: string;
  jobId: string;
  title: string;
}) {
  const [message, setMessage] = useState<string>();
  return (
    <details
      onToggle={async (e) => {
        if (!e.currentTarget.open || message !== undefined) return;
        try {
          const row = await api(
            "/api/email-nurturing/" + courseId + "?job=" + jobId,
          );
          setMessage(row.sent_body || "저장된 본문이 없습니다.");
        } catch {
          toast("발송 본문을 불러오지 못했습니다.", { tone: "error" });
        }
      }}
    >
      <summary>{title}</summary>
      <div className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap break-all rounded-md bg-muted p-3">
        {message ?? "불러오는 중…"}
      </div>
    </details>
  );
}
function History({
  d,
  initial,
  act,
}: {
  d: Dashboard;
  initial: string;
  act: Act;
}) {
  const [day, date] = useState(""),
    [id, choose] = useState(""),
    [q, search] = useState(initial);
  const reactions = useMemo(() => group(d.events, (e) => e.job_id), [d]);
  const campaigns = new Map(d.campaigns.map((c) => [c.id, c]));
  const contents = useMemo(
    () =>
      new Map(
        d.jobs.map((j) => [
          j.template_id + "|" + j.content_title,
          j.content_title,
        ]),
      ),
    [d.jobs],
  );
  const rows = d.jobs
    .filter(
      (j) =>
        (!day || kst(j.sent_at || j.due).startsWith(day)) &&
        (!id || j.template_id + "|" + j.content_title === id) &&
        (initial && q === initial
          ? j.email === initial
          : j.email.includes(q.toLowerCase())),
    )
    .sort(
      (a, b) => Date.parse(b.sent_at || b.due) - Date.parse(a.sent_at || a.due),
    );
  const reacted = (kind: string) =>
    rows.filter(
      (j) => j.sent_at && reactions.get(j.id)?.some((e) => e.kind === kind),
    ).length;
  return (
    <section>
      {initial && initial === q && (
        <h2>
          {d.people.find((p) => p.email === initial)?.username || initial} ·
          발송 {n(rows.filter((j) => j.sent_at).length)}건 · 열람{" "}
          {n(reacted("open"))}건 · 클릭 {n(reacted("click"))}건
        </h2>
      )}
      <div className="flex flex-wrap gap-2">
        <input
          aria-label="날짜"
          type="date"
          value={day}
          onChange={(e) => date(e.target.value)}
        />
        <input
          placeholder="이메일"
          value={q}
          onChange={(e) => search(e.target.value)}
        />
        <select value={id} onChange={(e) => choose(e.target.value)}>
          <option value="">전체 콘텐츠</option>
          {[...contents].map(([key, title]) => (
            <option key={key} value={key}>
              {title}
            </option>
          ))}
        </select>
      </div>
      <details>
        <summary>캠페인별 예약 및 클릭률</summary>
        {d.campaigns.map((c) => {
          const stats = engagement(
            d.jobs.filter((j) => j.campaign_id === c.id),
            d.events,
          );
          return (
            <div key={c.id} className="flex flex-wrap items-center gap-3 py-2">
              {c.content.subject} ·{" "}
              {c.step === "welcome_nurture" ? `웰컴 · 신청 후 ${c.delay_minutes?.toLocaleString("ko-KR")}분` : c.days !== null
                ? kst(dueAt(d.course.free_webinar_at, c.days, c.at_time!))
                : kst(c.due) || "신청 즉시"}{" "}
              · {stats.click.rate}%{" "}
              {c.enabled ? (
                <button
                  onClick={() =>
                    void act(
                      { action: "disable", id: c.id },
                      "발송을 중지했습니다.",
                    )
                  }
                >
                  중지
                </button>
              ) : (
                "중지됨"
              )}
            </div>
          );
        })}
      </details>
      <Rows
        rows={rows.length}
        heads={[
          "이메일",
          "방식",
          "제목",
          "예약 / 실제 발송",
          "상태",
          "열람 추정",
          "클릭",
          "이벤트",
        ]}
        render={(i) => {
          const j = rows[i],
            c = campaigns.get(j.campaign_id);
          return (
            <>
              <td>{j.email}</td>
              <td>{c?.step.startsWith("manual:") ? "수동" : "자동"}</td>
              <td>
                {j.sent_subject ? (
                  <MessageCopy
                    key={j.id}
                    courseId={d.course.id}
                    jobId={j.id}
                    title={j.sent_subject}
                  />
                ) : (
                  j.content_title
                )}
              </td>
              <td>
                {kst(j.due)}
                <br />
                {kst(j.sent_at)}
              </td>
              <td>
                <DeliveryStatus status={j.status} error={j.error} sent_at={j.sent_at} />
              </td>
              {["open", "click"].map((kind) => (
                <td key={kind}>
                  {j.sent_at
                    ? n(
                        reactions.get(j.id)?.filter((e) => e.kind === kind)
                          .length ?? 0,
                      ) + "회"
                    : "—"}
                </td>
              ))}
              <td>
                <details>
                  <summary>{n(reactions.get(j.id)?.length || 0)}건</summary>
                  {j.ses_id}
                  {reactions.get(j.id)?.map((e) => (
                    <div key={e.id}>
                      {kst(e.occurred_at)} {statusNames[e.kind]} {e.link}
                    </div>
                  ))}
                </details>
              </td>
            </>
          );
        }}
      />
    </section>
  );
}
