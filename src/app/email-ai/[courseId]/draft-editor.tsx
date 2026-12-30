"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import {
  kst,
  type Content,
  dayTime,
  onApplication,
  receiptIssue,
  variables,
} from "@/lib/email-nurturing/model";

type Stage = {
  step: string;
  label: string;
  purpose: string;
  days: number;
  time?: string;
  delayMinutes?: number;
  version: string | null;
  content: Content | null;
  enabled: boolean;
};
type Data = {
  course: {
    name: string;
    instructor: string;
    cohort: string;
    webinar: string | null;
  };
  links: Record<string, string>;
  expires: string;
  stages: Stage[];
};
const empty = { subject: "", preview: "", body: "" };
const endpoint = "/api/v1/email-nurturing";

export function DraftEditor({ courseId }: { courseId: string }) {
  const ticket = useRef("");
  const [data, setData] = useState<Data>();
  const [changes, setChanges] = useState<Record<string, Stage>>({});
  const [busy, setBusy] = useState(false);
  const [ended, setEnded] = useState(false);
  const [error, setError] = useState("");
  async function api(method: string, body?: object) {
    const res = await fetch(endpoint, {
      method,
      cache: "no-store",
      credentials: "same-origin",
      headers: {
        "X-Bizup-Course": courseId,
        "Content-Type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const result = await res.json();
    if (!res.ok)
      throw new Error(
        (result.step ? result.step + " · " : "") +
          (result.error || "요청에 실패했습니다."),
      );
    return result;
  }
  function takeTicket() {
    if (location.hash) {
      ticket.current = location.hash.slice(1);
      history.replaceState(history.state, "", location.pathname);
    }
  }
  useEffect(takeTicket, []);
  async function connect() {
    takeTicket();
    setBusy(true);
    setError("");
    try {
      if (ticket.current) {
        await api("POST", { ticket: ticket.current });
        ticket.current = "";
      }
      setData(await api("GET"));
    } catch (e) {
      setError(e instanceof Error ? e.message : "인증할 수 없습니다.");
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    setBusy(true);
    try {
      await api("PATCH", {
        drafts: Object.values(changes).map(
          ({ step, days, time, content, version }) => ({
            step,
            days,
            time,
            content,
            version,
          }),
        ),
      });
      setChanges({});
      toast("초안을 저장했습니다.");
      try {
        setData(await api("GET"));
      } catch {
        setData(undefined);
        setError(
          "저장 후 다시 불러오지 못했습니다. 같은 브라우저에서 다시 열어 주세요.",
        );
      }
    } catch (e) {
      toast(e instanceof Error ? e.message : "저장할 수 없습니다.", {
        tone: "error",
      });
    } finally {
      setBusy(false);
    }
  }
  async function end() {
    if (
      Object.keys(changes).length &&
      !confirm("저장하지 않은 변경사항을 버리고 연동을 종료할까요?")
    )
      return;
    setBusy(true);
    try {
      await api("DELETE");
      toast("연동을 종료했습니다.");
      setData(undefined);
      setChanges({});
      setEnded(true);
    } catch {
      toast("연동을 종료하지 못했습니다.", { tone: "error" });
    } finally {
      setBusy(false);
    }
  }
  if (!data)
    return (
      <main className="mx-auto mt-20 max-w-md space-y-5 rounded-xl border bg-card p-6">
        <h1 className="text-xl font-semibold">비즈업클래스 이메일 초안</h1>
        {ended ? (
          <p>연동이 종료되었습니다.</p>
        ) : (
          <>
            <p className="text-sm">
              인증하면 이 브라우저에서만 해당 강의의 초안을 조회하고 저장할 수
              있습니다. 실제 발송 권한은 포함되지 않습니다.
            </p>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
        <Button disabled={busy} onClick={connect}>
              {busy ? "확인 중…" : "인증하고 초안 열기"}
            </Button>
          </>
        )}
      </main>
    );
  return (
    <main className="mx-auto max-w-3xl space-y-5 px-4 py-8">
      <header className="space-y-2">
        <h1 className="text-xl font-semibold">{data.course.name}</h1>
        <p>
          {data.course.instructor} · {data.course.cohort} · 웨비나{" "}
          {kst(data.course.webinar) || "미정"} (한국 시간)
        </p>
        <p className="text-sm">
          제목과 본문을 입력하세요. 관리자 승인 전까지 기존 발송 설정은
          유지됩니다.
        </p>
        <p className="text-sm break-words text-muted-foreground">
          사용 가능한 변수{" "}
          {variables
            .filter((v) => !(v in data.links) || data.links[v])
            .map((v) => "{{" + v + "}}")
            .join(" ")}
        </p>
      </header>
      <fieldset disabled={busy} className="min-w-0 space-y-4">
        {data.stages.map((original) => {
          const s = changes[original.step] ?? original;
          const content = s.content ?? empty;
          const heading = s.step === "welcome" ? s.purpose : s.label;
          const issue = s.step === "welcome" && changes[s.step] && receiptIssue(content);
          const patch = (values: Partial<Stage>) =>
            setChanges((prev) => ({ ...prev, [s.step]: { ...s, ...values } }));
          return (
            <section
              key={s.step}
              className="space-y-3 rounded-xl border bg-card p-5"
            >
              <h2 className="font-semibold">
                {heading} {s.time && !dayTime(s.step) ? s.time : ""}{" "}
                {changes[s.step] ? "· 수정 중" : s.version ? "· 저장됨" : ""}
              </h2>
              {s.step === "welcome" ? (
                <p className="text-sm text-muted-foreground">
                  신청 즉시 광고 수신 미동의자에게도 발송됩니다. 신청 내역과 참여 방법만 작성하세요.
                  {" 링크는 {{group_chat_link}}, {{application_link}}만 사용할 수 있습니다."}
                </p>
              ) : <p className="text-sm text-muted-foreground">{s.purpose}</p>}
              {s.step === "welcome_nurture" ? (
                <p className="text-sm">신청 후 {s.delayMinutes?.toLocaleString("ko-KR")}분 · 지연 시간은 관리자 화면에서 변경합니다.</p>
              ) : !onApplication(s.step) && !dayTime(s.step) && (
                <label className="flex items-center gap-2 text-sm">
                  발송 시각
                  <Input
                    aria-label={heading + " 발송 시각"}
                    className="w-36"
                    type="time"
                    value={s.time}
                    onChange={(e) => patch({ time: e.target.value })}
                  />
                </label>
              )}
              {s.step === "welcome_nurture" && (
                <p className="text-sm text-muted-foreground">
                  사진은 ![설명](https://...) 형식으로, 유튜브 또는 MP4 주소는 한 줄에 하나씩 입력하세요.
                  {" [버튼:단톡방 입장]({{group_chat_link}})"}
                </p>
              )}
              {(["subject", "preview", "body"] as const).map((key) => {
                const label = {
                  subject: "제목",
                  preview: "미리보기 문구",
                  body: "본문",
                }[key];
                const props = {
                  "aria-label": heading + " " + label,
                  value: content[key],
                  maxLength: { subject: 200, preview: 300, body: 30000 }[
                    key
                  ],
                  onChange: (
                    e: React.ChangeEvent<
                      HTMLInputElement | HTMLTextAreaElement
                    >,
                  ) =>
                    patch({
                      content: { ...content, [key]: e.target.value },
                    }),
                };
                return (
                  <label key={key} className="grid gap-1 text-sm">
                    {label}
                    {key === "body" ? (
                      <textarea
                        {...props}
                        rows={7}
                        className="rounded-md border p-3"
                      />
                    ) : (
                      <Input {...props} />
                    )}
                  </label>
                );
              })}
              {issue && (
                <p role="alert" className="text-sm text-red-600">{issue}</p>
              )}
            </section>
          );
        })}
        <footer className="sticky bottom-0 flex flex-wrap items-center gap-2 border-t bg-background py-3">
          <span className="mr-auto text-sm">
            만료 {kst(data.expires)} (한국 시간)
          </span>
          <Button variant="outline" onClick={end}>
            연동 종료
          </Button>
          <Button disabled={!Object.keys(changes).length} onClick={save}>
            초안 저장
          </Button>
        </footer>
      </fieldset>
    </main>
  );
}
