import { contrastingColorStyle } from "@/lib/color-contrast";
import { sessionFormats, type CurriculumClass, type PaidSession } from "@/lib/course-operations/information";

type Format = PaidSession["format"];
const colors: Record<Format, string> = {
  온라인: "#FFA200", 오프라인: "#72E13B", VOD: "#34DFDD", "1:1컨설팅": "#8735C9", 그룹컨설팅: "#C22F69",
};
const weekdays = ["월", "화", "수", "목", "금", "토", "일"];

export function curriculumCalendarUrl(classes: CurriculumClass[], courseName: string) {
  if (!classes.some(group => group.sessions.some(row => row.date))) return null;
  const doc = document.implementation.createHTMLDocument(courseName + " · 유료 강의 커리큘럼");
  doc.documentElement.lang = "ko";
  const viewport = doc.createElement("meta");
  viewport.name = "viewport";
  viewport.content = "width=device-width, initial-scale=1";
  const stylesheet = doc.createElement("link");
  stylesheet.rel = "stylesheet";
  stylesheet.href = new URL("/curriculum-calendar.css", location.origin).href;
  doc.head.append(viewport, stylesheet);
  const main = doc.createElement("main");
  main.setAttribute("aria-label", doc.title);
  classes.forEach((group, index) => {
    const block = doc.createElement("article");
    const heading = doc.createElement("h2");
    heading.textContent = group.name.trim() || `클래스 ${index + 1}`;
    block.append(heading);
    main.append(block);
    appendCalendar(doc, block, group.sessions);
  });
  doc.body.append(main);
  return URL.createObjectURL(new Blob(["<!doctype html>", doc.documentElement.outerHTML], { type: "text/html;charset=utf-8" }));
}


function appendCalendar(doc: Document, main: HTMLElement, sessions: PaidSession[]) {
  const months = new Map<string, Map<number, Set<Format>>>();
  const counts = new Map<Format, number>();
  for (const { date, format } of sessions) {
    if (!/^\d{4}-\d{2}-\d{2}$/u.test(date) || !sessionFormats.includes(format)) continue;
    const parsed = new Date(date + "T00:00:00Z");
    if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) continue;
    const key = date.slice(0, 7);
    const month = months.get(key) ?? new Map<number, Set<Format>>();
    const day = parsed.getUTCDate();
    const formats = month.get(day) ?? new Set<Format>();
    formats.add(format);
    month.set(day, formats);
    months.set(key, month);
    counts.set(format, (counts.get(format) ?? 0) + 1);
  }
  if (!months.size) {
    const empty = doc.createElement("p");
    empty.textContent = "등록된 일정이 없습니다.";
    main.append(empty);
    return;
  }
  const grid = doc.createElement("div");
  grid.className = "months";
  main.append(grid);
  for (const key of [...months.keys()].sort()) {
    const days = months.get(key)!;
    const [year, month] = key.split("-").map(Number);
    const first = new Date(key + "-01T00:00:00Z");
    const offset = (first.getUTCDay() + 6) % 7;
    const last = new Date(first);
    last.setUTCMonth(last.getUTCMonth() + 1, 0);
    const table = doc.createElement("table");
    table.createCaption().textContent = `${year}년 ${month}월`;
    const header = table.createTHead().insertRow();
    for (const weekday of weekdays) {
      const th = doc.createElement("th");
      th.scope = "col";
      th.textContent = weekday;
      header.append(th);
    }
    const body = table.createTBody();
    const cellCount = Math.ceil((offset + last.getUTCDate()) / 7) * 7;
    for (let i = 0; i < cellCount; i++) {
      if (i % 7 === 0) body.insertRow();
      const cell = body.rows[body.rows.length - 1].insertCell();
      const day = i - offset + 1;
      if (day < 1 || day > last.getUTCDate()) continue;
      const formats = days.get(day);
      if (!formats) { cell.textContent = String(day); continue; }
      const markers = doc.createElement("div");
      markers.className = "markers";
      for (const format of sessionFormats.filter(item => formats.has(item))) {
        const marker = doc.createElement("span");
        marker.className = "marker";
        marker.textContent = String(day);
        marker.title = `${month}월 ${day}일 · ${format}`;
        marker.setAttribute("aria-label", marker.title);
        Object.assign(marker.style, contrastingColorStyle(colors[format]));
        markers.append(marker);
      }
      cell.append(markers);
    }
    const card = doc.createElement("section");
    card.append(table);
    grid.append(card);
  }
  const legend = doc.createElement("ul");
  legend.setAttribute("aria-label", "강의 형태");
  for (const format of sessionFormats) {
    const count = counts.get(format);
    if (!count) continue;
    const item = doc.createElement("li");
    const swatch = doc.createElement("span");
    swatch.className = "swatch";
    swatch.style.backgroundColor = colors[format];
    item.append(swatch, `${format} · ${count.toLocaleString("ko-KR")}회`);
    legend.append(item);
  }
  main.append(legend);
}
