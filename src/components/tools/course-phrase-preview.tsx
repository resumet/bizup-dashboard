"use client";

import { useState } from "react";
import { Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { generateCoursePhrase, phraseFields, type PhraseBinding, type PhraseCourse, type PhraseField } from "@/lib/course-phrases/model";
import { formatDashboardCohort } from "@/lib/dashboard/course-metadata";

const selectStyle = "h-10 min-w-0 rounded-md border bg-background px-3 text-sm";
const headingStyle = "text-base font-semibold";

export function CoursePhrasePreview({ body, courses }: { body: string; courses: PhraseCourse[] }) {
  const [courseId, setCourseId] = useState("");
  const [bindings, setBindings] = useState(new Map<string, PhraseBinding>());
  const course = courses.find(item => item.id === courseId);
  const { text, parts, rows, complete } = generateCoursePhrase(body, course, bindings);

  function bind(name: string, value: PhraseBinding) {
    setBindings(previous => new Map(previous).set(name, value));
  }

  function selectCourse(id: string) {
    setCourseId(id);
    setBindings(previous => new Map([...previous].filter(([, binding]) => "field" in binding)));
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      toast("문구를 복사했습니다.");
    } catch {
      toast("미리보기에서 문구를 선택해 복사해 주세요.", { tone: "error" });
    }
  }

  return <div className="grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
    <div className="grid min-w-0 gap-5">
      <Card>
        <CardHeader><h2 className={headingStyle}>저장된 문구</h2></CardHeader>
        <CardContent><p className="whitespace-pre-wrap wrap-anywhere leading-6">
          {parts.map(part => typeof part === "string" ? part : (
            <mark key={part.offset} className="rounded-sm bg-yellow-200 text-yellow-950">{part.token}</mark>
          ))}
        </p></CardContent>
      </Card>
      <Card>
        <CardHeader><label className={headingStyle} htmlFor="phrase-course">연결할 강의</label></CardHeader>
        <CardContent>
          <select id="phrase-course" className={`${selectStyle} w-full`} value={courseId} onChange={event => selectCourse(event.target.value)}>
            <option value="">{courses.length ? "강의를 선택하세요" : "선택할 강의가 없습니다"}</option>
            {courses.map(item => <option key={item.id} value={item.id}>
              {[item.name, item.instructor_name, item.cohort && formatDashboardCohort(item.cohort)].filter(Boolean).join(" · ")}
            </option>)}
          </select>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><h2 className={headingStyle}>변수 연결</h2></CardHeader>
        <CardContent>{rows.length ? <ul className="grid gap-2">
          {rows.map(({ name, field, value }) => <li key={name} className="grid min-w-0 items-center gap-2 rounded-lg border bg-muted/30 p-3 sm:grid-cols-[minmax(0,0.65fr)_minmax(0,1fr)_auto]">
            <label className="wrap-anywhere font-semibold text-violet-700" htmlFor={`phrase-value-${name}`}>{`#{${name}}`}</label>
            <Input id={`phrase-value-${name}`} className="min-w-0 bg-background" value={value}
              placeholder={field && course ? "강의에 값이 없습니다" : "값 직접 입력"}
              onChange={event => bind(name, { manual: event.target.value })} />
            <select className={selectStyle} aria-label={`${name} 연결 항목`} value={field}
              onChange={event => bind(name, event.target.value ? { field: event.target.value as PhraseField } : { manual: "" })}>
              <option value="">직접 입력</option>
              {Object.keys(phraseFields).map(label => <option key={label} value={label}>{label}</option>)}
            </select>
          </li>)}
        </ul> : <p className="text-muted-foreground">연결할 변수가 없습니다.</p>}</CardContent>
      </Card>
    </div>
    <Card className="min-w-0 lg:sticky lg:top-20">
      <CardHeader className="flex items-center justify-between gap-3">
        <h2 className={headingStyle}>문구 미리보기</h2>
        <Button size="sm" variant="outline" disabled={!complete} onClick={copy}><Copy />복사</Button>
      </CardHeader>
      <CardContent>
        <div className="min-h-48 whitespace-pre-wrap wrap-anywhere rounded-lg border bg-muted/30 p-4 leading-7 lg:max-h-[calc(100dvh-16rem)] lg:overflow-y-auto">
          {parts.map(part => {
            if (typeof part === "string") return part;
            if (part.replacement === undefined) return part.token;
            return <mark key={part.offset} className="rounded-sm bg-violet-100 text-violet-950">{part.replacement}</mark>;
          })}
        </div>
        {!complete && <p className="mt-3 text-xs text-muted-foreground">모든 변수에 값을 연결하면 문구를 복사할 수 있습니다.</p>}
      </CardContent>
    </Card>
  </div>;
}
