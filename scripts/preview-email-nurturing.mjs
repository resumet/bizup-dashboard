import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { build } from "esbuild";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";

const require = createRequire(import.meta.url);
require("tsx/cjs");
const { renderMail } = require("../src/lib/email-nurturing/render.tsx");
const { welcome, dueAt } = require("../src/lib/email-nurturing/model.ts");
const { conversions } = require("../src/lib/email-nurturing/analytics.ts");
const port = Number(process.env.EMAIL_PREVIEW_PORT || 3310);
const base = "http://127.0.0.1:" + port;
process.env.NEXT_PUBLIC_SUPABASE_URL = base;
process.env.EMAIL_SENDER_CONTACT = "로컬 미리보기";
const route = "/services/email-nurturing";
const courses = [
  {
    id: "sample-a",
    name: "실전 숏폼 콘텐츠 제작",
    instructor_name: "김하늘",
    label: "김하늘 · 실전 숏폼 콘텐츠 제작 · 1기",
  },
  {
    id: "sample-b",
    name: "온라인 스토어 시작하기",
    instructor_name: "이봄",
    label: "이봄 · 온라인 스토어 시작하기 · 2기",
  },
];
const models = new Map();
const images = new Map();
const time = (days = 0) => new Date(Date.now() + days * 86400000).toISOString();
function sample(c) {
  const course = {
    ...c,
    free_webinar_at:
      time(c === courses[0] ? 8 : 18).slice(0, 10) + "T10:30:00Z",
  };
  const settings = {
    chat: "https://example.invalid/chat",
    application: "https://example.invalid/application",
    paused: true,
  };
  const people = [
    "김지민",
    "이수현",
    "박준영",
    "최서연",
    "오민지",
    "윤재현",
    "한유진",
    "장시우",
  ]
    .slice(0, c === courses[0] ? 8 : 4)
    .map((username, i) => ({
      username,
      email: "student" + (i + 1) + "@example.invalid",
      appliedAt: time(-12 + i),
      eligible: i < 6,
      consent: i !== 6,
      reason: i === 6 ? "동의 미확인" : i === 7 ? "차단 · unsubscribed" : "",
    }));
  const content = {
    subject: "{{name}}님, {{course_name}} 준비 안내",
    preview: "라이브 일정과 무료 단톡방 입장 방법을 확인하세요.",
    body: "**{{name}}님, 안녕하세요.**\n\n{{instructor_name}} 강사와 함께하는 {{course_name}}에 신청해 주셔서 감사합니다.\n\n라이브 일정 · {{webinar_date}} {{webinar_time}}\n\n[버튼:무료 단톡방 입장]({{group_chat_link}})\n[신청 정보 확인]({{application_link}})",
  };
  const templates = [
    {
      id: "intro",
      content,
      draft_schedule: { step: "7", days: 7, time: "10:00:00" },
    },
    {
      id: "welcome",
      content: welcome,
      draft_schedule: { step: "welcome", days: 0, time: "10:00:00" },
    },
  ];
  const campaigns = [
    {
      id: "first",
      template_id: "intro",
      step: "manual:first",
      days: null,
      activated: time(-4),
      due: time(-3),
      enabled: false,
      content,
    },
  ];
  const jobs = people
    .filter((p) => p.eligible)
    .map((p, i) => ({
      id: randomUUID(),
      email: p.email,
      campaign_id: "first",
      template_id: "intro",
      content_title: content.subject,
      sent_subject:
        "(광고) " + p.username + "님, " + course.name + " 준비 안내",
      status: [
        "delivered",
        "delivered",
        "delivered",
        "accepted",
        "failed",
        "queued",
      ][i],
      due: time(-3),
      sent_at: i < 4 ? time(-3) : null,
      error: i === 4 ? "모의 발송 실패" : null,
    }));
  const events = jobs.slice(0, 3).flatMap((j, i) =>
    ["delivered", "open", "click"]
      .slice(0, 3 - Math.floor(i / 2))
      .map((kind, k) => ({
        id: randomUUID(),
        kind,
        occurred_at: time(-3 + (k + 1) / 24),
        job_id: j.id,
        link: kind === "click" ? settings.chat : null,
      })),
  );
  const auto = {
    ...campaigns[0],
    id: "automatic",
    step: "welcome",
    template_id: "welcome",
    content: welcome,
    due: null,
    activated: time(-13),
  };
  campaigns.push(auto);
  for (const [i, p] of people.slice(0, 4).entries()) {
    const job = {
      ...jobs[0],
      id: randomUUID(),
      email: p.email,
      campaign_id: auto.id,
      template_id: "welcome",
      content_title: welcome.subject,
      sent_subject: welcome.subject.replace("{{name}}", p.username),
      due: time(-4),
      sent_at: time(-4),
    };
    jobs.push(job);
    for (const [k, kind] of ["delivered", "open", "open", "click", "click"]
      .slice(0, [5, 3, 5, 1][i])
      .entries())
      events.push({
        id: randomUUID(),
        kind,
        occurred_at: time(-4 + (k + 1) / 24),
        job_id: job.id,
        link: kind === "click" ? settings.chat : null,
      });
  }
  const orders = people.slice(0, c === courses[0] ? 2 : 1).map((p, i) => ({
    email: p.email,
    phone: "",
    record_key: String(i),
    status: "결제완료",
    payment_amount: 390000,
    refund_amount: 0,
    current_amount: 390000,
    payment_completed_at: time(-1),
    click_id: events.find((e) => e.job_id === jobs[i].id && e.kind === "click")
      .id,
  }));
  return {
    course,
    people,
    settings,
    templates,
    campaigns,
    jobs,
    events,
    sales: conversions(people, orders, jobs, events),
    configured: true,
    live: true,
    testEmail: "preview@example.invalid",
    revision: randomUUID(),
  };
}
const from = resolve("src/app/globals.css");
const css = (
  await postcss([tailwind()]).process(await readFile(from, "utf8"), { from })
).css;
const bundle = await build({
  stdin: {
    contents:
      'import {createRoot} from "react-dom/client";import {Manager} from "./src/app/services/email-nurturing/manager";import {ToastProvider} from "./src/components/ui/toast";createRoot(document.getElementById("root")).render(<ToastProvider><Manager initialAutomatic={new URLSearchParams(location.search).get("tab")==="automatic"} courses={' +
      JSON.stringify(courses) +
      "}/></ToastProvider>);",
    loader: "tsx",
    resolveDir: process.cwd(),
  },
  bundle: true,
  write: false,
  outdir: "out",
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"' },
});
const output = (ext) =>
  bundle.outputFiles.find((f) => f.path.endsWith(ext)).text;
const html =
  '<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>이메일 육성 · 로컬 미리보기</title><link rel="stylesheet" href="/preview.css"><body><div style="background:#172c51;color:white;padding:12px 3%;font-size:14px;display:flex;align-items:center;justify-content:space-between;gap:12px"><strong>로컬 미리보기 · 예시 데이터만 사용 · 모든 발송과 예약은 모의 처리됩니다.</strong><button style="cursor:pointer;white-space:nowrap;text-decoration:underline" id="reset">초기화</button></div><div id="root"></div><script src="/preview.js"></script></body></html>';
const script =
  'document.getElementById("reset").onclick=async()=>{await fetch("/reset",{method:"POST"});location.reload()};' +
  output(".js");
createServer(async (req, res) => {
  const send = (type, body, code = 200) => {
    res.writeHead(code, {
      "Content-Type": type,
      "Cache-Control": "no-store",
      "Content-Security-Policy":
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; form-action 'none'",
    });
    res.end(body);
  };
  const json = (v, code) =>
    send("application/json; charset=utf-8", JSON.stringify(v), code);
  try {
    if (
      req.headers.host !== new URL(base).host ||
      (req.method !== "GET" && req.headers.origin !== base)
    )
      return json({}, 403);
    const url = new URL(req.url, base),
      path = url.pathname;
    if (path === "/favicon.ico") return send("image/x-icon", "", 204);
    if (path === "/" || path === route)
      return send("text/html; charset=utf-8", html);
    if (path === "/preview.js")
      return send("text/javascript; charset=utf-8", script);
    if (path === "/preview.css")
      return send("text/css; charset=utf-8", css + "\n" + output(".css"));
    if (path === "/reset" && req.method === "POST") {
      models.clear();
      images.clear();
      return json({ ok: true });
    }
    if (images.has(path)) {
      const img = images.get(path);
      return send(img.type, img.data);
    }
    if (path.startsWith("/services/course-operations/"))
      return send(
        "text/html; charset=utf-8",
        "<meta charset=utf-8><p>강의 일정 수정은 실제 대시보드에서 가능합니다.</p><a href='/'>미리보기로 돌아가기</a>",
      );
    const c = courses.find((c) => path === "/api/email-nurturing/" + c.id);
    if (!c) return json({}, 404);
    if (!models.has(c.id)) models.set(c.id, sample(c));
    const d = models.get(c.id);
    const render = (content, p = d.people[0], step) =>
      renderMail(
        content,
        d.course,
        d.settings,
        p.username,
        "https://example.invalid",
        step !== "welcome",
      );
    if (req.method === "GET") {
      const job = d.jobs.find((j) => j.id === url.searchParams.get("job"));
      if (job)
        return json({
          sent_body:
            job.body ??
            (
              await render(
                d.campaigns.find((a) => a.id === job.campaign_id).content,
                d.people.find((p) => p.email === job.email),
                d.campaigns.find((a) => a.id === job.campaign_id).step,
              )
            ).text,
        });
      return json(d);
    }
    const parts = [];
    let bytes = 0;
    for await (const chunk of req) {
      bytes += chunk.length;
      if (bytes > 3500000)
        return json({ error: "3MB 이하 이미지를 선택하세요." }, 400);
      parts.push(chunk);
    }
    const request = new Request(url, {
      method: "POST",
      headers: req.headers,
      body: Buffer.concat(parts),
    });
    if (req.headers["content-type"]?.startsWith("multipart/form-data")) {
      const file = (await request.formData()).get("image");
      if (!["image/png", "image/jpeg", "image/webp"].includes(file?.type))
        return json({ error: "이미지 형식을 확인하세요." }, 400);
      const key =
        "/storage/v1/object/public/course-document-images/email/" +
        randomUUID();
      images.set(key, {
        type: file.type,
        data: Buffer.from(await file.arrayBuffer()),
      });
      return json({ url: base + key });
    }
    const b = await request.json();
    if (b.action === "preview") return json(await render(b.content, undefined, b.step));
    if (b.action === "save") {
      const t = d.templates.find((t) => t.id === b.id) ?? { id: randomUUID() };
      t.content = b.content;
      t.draft_schedule = b.schedule ?? t.draft_schedule;
      if (!b.id) d.templates.unshift(t);
      return json({ id: t.id, template: t });
    }
    if (b.action === "settings")
      Object.assign(
        d.settings,
        { paused: b.paused, chat: b.chat, application: b.application },
        b.highlight_color ? {highlight_color:b.highlight_color,button_color:b.button_color} : {},
        b.sync === undefined ? {} : { sync_by: b.sync ? "local" : null },
      );
    if (b.action === "consent")
      for (const p of d.people)
        if (!p.consent && (!b.emails || b.emails.includes(p.email)))
          Object.assign(p, { eligible: true, consent: true, reason: "" });
    if (b.action === "disable")
      d.campaigns.find((a) => a.id === b.id).enabled = false;
    if (b.action === "test") {
      const draft = d.templates.find((t) => t.id === b.id);
      await render(draft.content, undefined, draft.draft_schedule?.step);
    }
    if (b.action === "approve") {
      const manual = b.step === "manual",
        t = d.templates.find((t) => t.id === b.id);
      const due = manual
        ? b.due || time()
        : b.step === "welcome" || b.step === "welcome_nurture"
          ? null
          : dueAt(d.course.free_webinar_at, b.days, b.time);
      const campaign = {
        id: b.requestId,
        step: manual ? "manual:" + b.requestId : b.step,
        content: t.content,
        template_id: t.id,
        enabled: true,
        days: manual || b.step === "welcome" || b.step === "welcome_nurture" ? null : b.days,
        delay_minutes: b.delayMinutes,
        at_time: b.step === "welcome_nurture" ? null : b.time,
        due,
        activated: time(),
      };
      d.campaigns = [
        campaign,
        ...d.campaigns.filter((a) => a.step !== campaign.step),
      ];
      if (manual)
        for (const p of d.people.filter(
          (p) =>
            p.eligible && (!b.recipients || b.recipients.includes(p.email)),
        )) {
          const mail = await render(t.content, p);
          d.jobs.unshift({
            id: randomUUID(),
            email: p.email,
            campaign_id: campaign.id,
            template_id: t.id,
            content_title: t.content.subject,
            sent_subject: b.due ? null : mail.subject,
            body: mail.text,
            due,
            sent_at: b.due ? null : time(),
            status: b.due ? "queued" : "accepted",
          });
        }
    }
    return json({ ok: true });
  } catch (e) {
    json({ error: e.message }, 400);
  }
}).listen(port, "127.0.0.1", () => console.log(base + route));
