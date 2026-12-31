import { load, JSON_SCHEMA } from "js-yaml";
import { z } from "zod";
import { kst, stages, validSchedule, type Template } from "./model";
import { setupBatch } from "./setup";
import { emailVideo } from "./video";

const ids = [
  "signup_immediate",
  "welcome",
  "d_minus_15",
  "d_minus_7",
  "d_minus_5",
  "d_minus_3",
  "d_minus_1",
  "dday_10am",
  "dday_30min",
] as const;
const line = z
  .string()
  .trim()
  .min(1)
  .max(1000)
  .regex(/^[^\r\n]+$/);
const list = z.array(line).min(1).max(30);
const questions = z.object({
  type: z.literal("question_card"),
  heading: line,
  questions: list,
});
const block = z
  .discriminatedUnion("type", [
    questions,
    z.object({
      type: z.literal("schedule_box"),
      heading: line,
      mode: line,
      note: line.nullish(),
    }),
    z.object({
      type: z.enum(["benefit_box", "checklist_box"]),
      heading: line,
      items: list,
      note: line.nullish(),
    }),
    z.object({
      type: z.literal("before_after"),
      heading: line,
      before: z.object({ items: list }),
      after: z.object({ items: list }),
      disclaimer: line.nullish(),
    }),
    z.object({
      type: z.literal("performance_table"),
      columns: z.array(line).length(3),
      rows: z.array(z.array(line).length(3)).max(20),
      status: line,
      fallback: questions.optional(),
    }),
    z.object({
      type: z.literal("youtube"),
      url: line.refine((v) => !!emailVideo(v)?.videoId),
      display_label: line,
      intro_markdown: z.string().max(2000).optional(),
      status: line,
    }),
  ])
  .and(z.object({ id: line }));
const schema = z.object({
  schema_version: z.literal("2.0"),
  content_type: z.literal("bizup_email_nurture"),
  campaign: z.object({
    instructor: line,
    course: z.object({ title: line }),
    webinar: z.object({
      starts_at: z.iso.datetime({ offset: true }),
      access_url: z.url({ protocol: /^https$/ }).nullish(),
    }),
    email_steps: z
      .array(
        z.object({
          id: z.enum(ids),
          subject: line,
          preview_text: line,
          body_markdown: z.string().trim().min(1).max(30000),
          timing: z.object({
            type: line,
            delay_minutes: z.number().int().optional(),
            offset_days: z.number().int().optional(),
            offset_minutes: z.number().int().optional(),
            send_time: line.optional(),
            event: line.optional(),
            after_step: line.optional(),
          }),
          content_blocks: z.array(block).max(20),
          media: z.array(block).max(10).default([]),
          cta: z
            .array(z.object({ label: line, url: line, required: z.boolean() }))
            .max(10),
        }),
      )
      .length(ids.length),
  }),
});
function card(b: z.infer<typeof questions>) {
  return ["## " + b.heading, "[질문]", ...b.questions, "[/상자]"];
}
function button(label: string, url: string) {
  if (/[\[\]]/.test(label) || /[\s()]/.test(url))
    throw Error("버튼 문구와 링크를 확인하세요.");
  return "[버튼:" + label + "](" + url + ")";
}
function renderBlock(b: z.infer<typeof block>, warnings: Set<string>) {
  switch (b.type) {
    case "schedule_box":
      return [
        "[일정]",
        "**〈" + b.heading + "〉**",
        "",
        "📅 {{webinar_date}} {{webinar_time}}",
        "📍 " + b.mode,
        ...(b.note ? [b.note] : []),
        "[/상자]",
      ];
    case "benefit_box":
    case "checklist_box":
      return [
        "[혜택]",
        "**" + b.heading + "**",
        ...b.items.map(
          (v, i) => (b.type === "checklist_box" ? "✅ " : i + 1 + ". ") + v,
        ),
        b.note,
        "[/상자]",
      ];
    case "question_card":
      return card(b);
    case "before_after":
      return [
        "## " + b.heading,
        "[비교]",
        ...b.before.items,
        "[이후]",
        ...b.after.items,
        "[/상자]",
        b.disclaimer,
      ];
    case "performance_table":
      if (b.status === "verified" && b.rows.length)
        return [
          "[표 #1d2455 #d6f25b #f3f5ff]",
          b.columns.join(" | "),
          ...b.rows.map((r) => r.join(" | ")),
          "[/상자]",
        ];
      if (!b.fallback) throw Error("미검증 성과표에 대체 질문이 없습니다.");
      warnings.add("검증 전 성과표는 대체 질문 카드로 넣습니다.");
      return card(b.fallback);
    case "youtube":
      if (b.status !== "verified")
        warnings.add("발송 전 영상과 시작 구간을 확인하세요.");
      return [b.intro_markdown, button(b.display_label, b.url)];
  }
}
export function importNurtureMarkdown(
  raw: string,
  webinar: string | null,
  versions: Record<string, string | null> = {},
) {
  const fences = [
    ...raw
      .replace(/\r\n?/g, "\n")
      .matchAll(/^\x60{3}ya?ml[ \t]*\n([\s\S]*?)^\x60{3}[ \t]*$/gim),
  ];
  if (raw.length > 512000 || fences.length !== 1)
    throw Error("YAML 블록이 하나 있는 이메일 육성 v2.0 MD 파일을 선택하세요.");
  const parsed = schema.safeParse(
    load(fences[0][1], { schema: JSON_SCHEMA, maxDepth: 25 }),
  );
  if (!parsed.success)
    throw Error(
      "이메일 육성 v2.0 형식을 확인하세요. " +
        parsed.error.issues[0].path.join("."),
    );
  const c = parsed.data.campaign;
  const warnings = new Set<string>();
  const at = kst(webinar);
  if (!at || at !== kst(c.webinar.starts_at))
    throw Error(
      "선택한 강의와 파일의 웨비나 일시가 다릅니다. 파일 일정은 " +
        kst(c.webinar.starts_at) +
        "입니다.",
    );
  const entries = ids.map((id, i) => {
    const s = c.email_steps.find((v) => v.id === id);
    if (!s) throw Error(id + " 단계가 없거나 중복되었습니다.");
    const step = stages[i],
      t = s.timing;
    const relative = t.type === "webinar_relative";
    const valid =
      step === "welcome"
        ? t.type === "event" &&
          t.event === "application_completed" &&
          t.delay_minutes === 0
        : step === "welcome_nurture"
          ? t.type === "delay_after_step" &&
            t.after_step === "signup_immediate" &&
            validSchedule({
              step,
              days: 0,
              time: "",
              delayMinutes: t.delay_minutes,
            })
          : step === "0-pm"
            ? relative && t.offset_minutes === -30 && at.endsWith("19:30")
            : relative && t.offset_days === -Number(step) && !!t.send_time;
    if (!valid)
      throw Error(
        id +
          " 발송 시각이 맞지 않습니다. 30분 전 단계는 저녁 7시 30분 웨비나에서 지원합니다.",
      );
    const blocks = [...s.content_blocks, ...s.media];
    const byId = new Map(blocks.map((b) => [b.id, b]));
    if (byId.size !== blocks.length)
      throw Error(id + " 블록 이름이 중복됩니다.");
    const body = s.body_markdown
      .replace(/\[\[(?:block|media):([^\]]+)\]\]/g, (_, key) => {
        const b = byId.get(key);
        if (!b) throw Error(id + "에서 " + key + " 블록을 확인하세요.");
        byId.delete(key);
        return renderBlock(b, warnings)
          .filter((v) => v != null)
          .join("\n");
      })
      .replace(/==(\*\*.+?\*\*)==/g, "$1");
    if (byId.size || body.includes("[["))
      throw Error(id + " 본문과 블록 목록이 다릅니다.");
    const buttons = s.cta.map((a) => {
      if (
        a.url === "{{webinar_link}}" &&
        !c.webinar.access_url &&
        !a.required
      ) {
        warnings.add("직접 입장 주소가 없어 당일 보조 버튼은 생략합니다.");
        return "";
      }
      const url = a.url === "{{webinar_link}}" ? c.webinar.access_url : a.url;
      if (
        !url ||
        (!["{{group_chat_link}}", "{{application_link}}"].includes(url) &&
          !/^https:\/\//.test(url))
      )
        throw Error(id + " 버튼 주소를 확인하세요.");
      return button(a.label, url);
    });
    return {
      step,
      version: versions[step] ?? null,
      time: t.send_time,
      content: {
        subject: s.subject,
        preview: s.preview_text,
        body: [body, ...buttons].filter(Boolean).join("\n\n"),
      },
    };
  });
  const { drafts } = setupBatch.parse({ drafts: entries });
  drafts[1].schedule.delayMinutes = c.email_steps.find(
    (s) => s.id === "welcome",
  )!.timing.delay_minutes;
  return {
    title: c.course.title,
    instructor: c.instructor,
    at,
    warnings: [...warnings],
    drafts,
  };
}
export function draftVersions(templates: Template[]) {
  return Object.fromEntries(
    stages.map((step) => [
      step,
      templates.find((t) => t.draft_schedule?.step === step)?.updated_at ??
        null,
    ]),
  );
}
