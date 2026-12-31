"use client";
import {MarkdownUpload} from "@/components/warmup/markdown-upload";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { Editor } from "@/components/warmup/editor";
import { ReadingArticle } from "@/components/warmup/reading";
import { box, input, message } from "@/components/warmup/client";
import {
  localTime,
  type Course,
  type Draft,
  type Reading,
} from "@/lib/warmup/model";

type Data = {
  course: Pick<
    Course,
    "name" | "cohort" | "instructor_name" | "free_webinar_at"
  >;
  draft: Draft;
  revision: number;
  expires: string;
};

export function WarmupDraft({ id }: { id: string }) {
  const [data, setData] = useState<Data>();
  const [n, setDay] = useState(7);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [ended, setEnded] = useState(false);
  const [error, setError] = useState("");
  const [savedArticles, setSavedArticles] = useState(() => new Set<string>());
  const ticket = useRef("");
  useEffect(() => {
    if (location.hash) {
      ticket.current = location.hash.slice(1);
      history.replaceState(history.state, "", location.pathname);
    }
  }, []);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  async function call(method: string, body?: object) {
    const res = await fetch("/api/v1/warmup/" + encodeURIComponent(id), {
      method,
      cache: "no-store",
      headers: { "x-warmup": "1", "content-type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = await res.json();
    if (!res.ok) throw Error(json.error || "처리하지 못했습니다.");
    return json;
  }
  async function run(action: "open" | "save" | "end") {
    if (
      busy ||
      (dirty && action !== "save" && !confirm("저장하지 않은 초안을 버릴까요?"))
    )
      return;
    setBusy(true);
    setError("");
    try {
      if (action === "open") {
        if (ticket.current) {
          await call("POST", { ticket: ticket.current });
          ticket.current = "";
        }
        const latest: Data = await call("GET");
        setSavedArticles(
          new Set(
            latest.draft.days.flatMap(
              (d) => d.readings?.map((r) => r.id) ?? [],
            ),
          ),
        );
        setData(latest);
      } else if (action === "save" && data) {
        const saved = await call("PATCH", {
          revision: data.revision,
          draft: data.draft,
        });
        setSavedArticles(
          new Set(
            data.draft.days.flatMap((d) => d.readings?.map((r) => r.id) ?? []),
          ),
        );
        setData({ ...data, ...saved });
        toast("챌린지 초안을 저장했습니다.");
      } else if (action === "end") {
        await call("DELETE");
        toast("연동을 종료했습니다.");
        setData(undefined);
        setEnded(true);
      }
      setDirty(false);
    } catch (e) {
      if (action === "open") setError(message(e));
      else toast(message(e), { tone: "error" });
    } finally {
      setBusy(false);
    }
  }
  if (!data)
    return (
      <main className="mx-auto max-w-lg p-6">
        <div className={box + " grid gap-4"}>
          <h1 className="text-xl font-bold">7일 챌린지 AI 연동</h1>
          {ended ? (
            <p>연동이 종료되었습니다.</p>
          ) : (
            <>
              <p>
                이 캠페인의 초안만 열고 저장할 수 있습니다. 공개 중인 내용은
                변경되지 않습니다.
              </p>
              {error && <p role="alert">{error}</p>}
              <Button disabled={busy} onClick={() => run("open")}>
                인증하고 초안 열기
              </Button>
            </>
          )}
        </div>
      </main>
    );
  const { course, draft, expires } = data;
  const day = draft.days.find((d) => d.n === n)!;
  const articles = day.readings ?? [];
  function update(next: Draft) {
    setData((current) => current && { ...current, draft: next });
    setDirty(true);
  }
  function readings(next: Reading[]) {
    update({
      ...draft,
      days: draft.days.map((d) => (d.n === n ? { ...d, readings: next } : d)),
    });
  }
  function change(index: number, value: Reading) {
    readings(articles.map((r, i) => (i === index ? value : r)));
  }
  return (
    <main className="mx-auto max-w-5xl space-y-4 p-4 sm:p-8">
      <h1 className="text-2xl font-bold">{draft.title}</h1>
      <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b bg-background py-3">
        <span className="mr-auto text-sm">
          {dirty ? "저장 전" : "저장된 초안"}
        </span>
        <Button disabled={busy} variant="outline" onClick={() => run("open")}>
          다시 불러오기
        </Button>
        <Button disabled={busy} variant="outline" onClick={() => run("end")}>
          연동 종료
        </Button>
        <Button disabled={busy || !dirty} onClick={() => run("save")}>
          초안 저장
        </Button>
      </div>
      {error && <p role="alert">{error}</p>}
      <fieldset
        disabled={busy}
        className="grid min-w-0 items-start gap-4 text-sm lg:grid-cols-[1fr_2fr]"
      >
        <section className={box + " grid gap-4"}>
          <h2 className="text-lg font-semibold">{course.name}</h2>
          <MarkdownUpload draft={draft} update={update} agent instructor={course.instructor_name} eventAt={course.free_webinar_at}/>
          <p>
            {[
              course.instructor_name,
              course.cohort,
              course.free_webinar_at &&
                localTime(course.free_webinar_at).replace("T", " "),
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          <label>
            인트로 문구
            <textarea
              className={input}
              rows={6}
              maxLength={1500}
              value={draft.intro}
              onChange={(e) => update({ ...draft, intro: e.target.value })}
            />
          </label>
          <label>
            시작 버튼 문구
            <input
              className={input}
              maxLength={70}
              value={draft.cta}
              onChange={(e) => update({ ...draft, cta: e.target.value })}
            />
          </label>
          <p>인증 만료 {localTime(expires).replace("T", " ")} (한국 시간)</p>
        </section>
        <Editor
          key={n}
          course=""
          draft={draft}
          n={n}
          select={setDay}
          update={update}
        >
          <section className="grid gap-3 rounded-xl border p-3">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold">추천 읽을거리</h3>
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  readings([
                    ...articles,
                    {
                      id: crypto.randomUUID(),
                      title: "",
                      content: [
                        {
                          id: crypto.randomUUID(),
                          type: "paragraph",
                          content: "",
                        },
                      ],
                    },
                  ])
                }
              >
                글 추가
              </Button>
            </div>
            {articles.map((r, i) => {
              const b = r.content[0];
              if (r.content.length !== 1 || b.type !== "paragraph")
                return (
                  <details key={r.id}>
                    <summary>{r.title}</summary>
                    <ReadingArticle reading={r} />
                  </details>
                );
              return (
                <div className="grid gap-2" key={r.id}>
                  <label>
                    글 제목
                    <input
                      className={input}
                      maxLength={200}
                      value={r.title}
                      onChange={(e) =>
                        change(i, { ...r, title: e.target.value })
                      }
                    />
                  </label>
                  <label>
                    글 본문
                    <textarea
                      className={input}
                      rows={8}
                      maxLength={20000}
                      value={b.content}
                      onChange={(e) =>
                        change(i, {
                          ...r,
                          content: [{ ...b, content: e.target.value }],
                        })
                      }
                    />
                  </label>
                  <details>
                    <summary>글 미리보기</summary>
                    <ReadingArticle reading={r} />
                  </details>
                  {!savedArticles.has(r.id) && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() =>
                        readings(articles.filter((a) => a.id !== r.id))
                      }
                    >
                      글 제거
                    </Button>
                  )}
                </div>
              );
            })}
          </section>
        </Editor>
      </fieldset>
    </main>
  );
}
