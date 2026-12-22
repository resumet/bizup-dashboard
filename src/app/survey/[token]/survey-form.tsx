"use client";

import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { getChatRoomFormQuestions } from "@/lib/course-operations/chat-room-form-script";
import { submissionSchema } from "@/lib/course-operations/chat-survey";

export function SurveyForm({ token, courseName, introduction }: { token: string; courseName: string; introduction: string | null }) {
  const questions = getChatRoomFormQuestions(courseName);
  const id = useRef("");
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending) return;
    const form = new FormData(event.currentTarget);
    id.current ||= crypto.randomUUID();
    const parsed = submissionSchema.safeParse({ submissionId: id.current, answers: {
      name: form.get("name"), job: form.get("job"), ages: form.getAll("ages"),
      sideJob: form.get("sideJob"), question: form.get("question"), consent: form.has("consent"),
    } });
    if (!parsed.success) {
      setError(form.has("ages") ? "필수 문항에 공백만 입력할 수 없습니다." : "연령대를 선택해 주세요.");
      return;
    }
    setSending(true); setError("");
    try {
      const res = await fetch("/api/survey/" + token, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(parsed.data) });
      const body = await res.json();
      if (!res.ok || !body.submitted) throw new Error(body.message || "제출하지 못했습니다.");
      toast("사전질문을 제출했습니다."); setDone(true);
    } catch (err) {
      const message = err instanceof Error && !(err instanceof TypeError) ? err.message : "연결 상태를 확인하고 다시 시도해 주세요.";
      setError(message); toast(message, { tone: "error" });
    } finally { setSending(false); }
  }
  if (done) return <section role="status" className="rounded-xl border bg-white p-6"><h2 className="font-semibold">응답이 접수되었습니다.</h2><p className="mt-2">참여해 주셔서 감사합니다. 특강에서 뵙겠습니다.</p></section>;
  return <form onSubmit={submit} className="space-y-5">
    {introduction && <p className="whitespace-pre-wrap wrap-anywhere text-sm leading-6">{introduction}</p>}
    <fieldset disabled={sending} className="space-y-6 rounded-xl border bg-white p-5 sm:p-7">
      {questions.map((q, i) => {
        const key = ["name","job","ages","sideJob","question","consent"][i];
        const label = <>{q.title} {q.required ? <span className="text-red-600" aria-label="필수">*</span> : "(선택)"}</>;
        const help = q.helpText && <p className="whitespace-pre-line text-sm leading-6 text-muted-foreground">{q.helpText}</p>;
        if (q.choices) return <fieldset key={key} className="space-y-3">
          <legend className="mb-2 font-medium">{label}</legend>{help}
          <div className="flex flex-wrap gap-3">{q.choices.map(choice => <label key={choice} className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm has-checked:border-blue-500 has-checked:bg-blue-50">
            <input type="checkbox" name={key} value={choice} required={key === "consent"} />{choice}
          </label>)}</div>
        </fieldset>;
        return <div key={key} className="space-y-2">
          <label className="font-medium" htmlFor={key}>{label}</label>{help}
          {key === "question" ? <Textarea id={key} name={key} required maxLength={3000} className="min-h-32" /> :
            <Input id={key} name={key} required={q.required} maxLength={key === "name" ? 80 : key === "job" ? 200 : 500} />}
        </div>;
      })}
    </fieldset>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <Button type="submit" size="lg" className="w-full" disabled={sending}>{sending ? "제출 중…" : "사전질문 제출하기"}</Button>
  </form>;
}
