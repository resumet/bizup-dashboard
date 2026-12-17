import assert from "node:assert/strict";
import test from "node:test";
import { calendarResultUrl, resolveCalendarSearchDetail } from "./search-destination";
import type { CalendarCourse, CalendarEvent, CalendarSourceEvent } from "./types";

const first = "e15d10ad-c4bb-4e58-8a20-cc9900000001";
const second = "e15d10ad-c4bb-4e58-8a20-cc9900000002";
const date = "2026-12-01";
const path = "/calendar?date=" + date;
const note = "연락 example@fixture.invalid";
const course: CalendarCourse = { id: first, name: "합성 강의", instructor_name: "합성 강사", cohort: "2기" };
const event: CalendarEvent = {
  id: first, title: "합성 일정", event_date: date, start_minutes: 600, duration_minutes: 60,
  meeting_type_id: second, meeting_type: { id: second, name: "미팅", code: null },
  course_id: course.id, course, notes: note, participant_ids: [], location_kind: "custom",
  location_text: "회의실", time_tbd: false, version: 1,
};
const webinar: CalendarSourceEvent = {
  id: "webinar:" + first, source: "webinar", title: event.title, event_date: date,
  start_minutes: 1170, time_label: "19:30", href: "/services/course-operations/" + course.id, course_id: course.id,
};
const creative: CalendarSourceEvent = {
  ...webinar, id: "external-marketing-creative:" + second, source: "external_marketing_creative",
  href: "/services/external-marketing/" + second,
};

test("달력 검색 링크는 지정된 날짜와 원본 식별자로만 항목을 연다", () => {
  for (const id of [first, webinar.id, creative.id]) {
    const destination = calendarResultUrl(id, path);
    assert.equal(destination, path + "&event=" + encodeURIComponent(id));
    assert.deepEqual([...new URL(destination, "https://fixture.invalid").searchParams], [["date", date], ["event", id]]);
    assert.doesNotMatch(destination, /example|fixture|연락|회의실/);
  }
  for (const id of ["", note, "leave:" + first, first + "&note=" + note, "webinar:" + first + "#contact", "webinar:webinar:" + first]) {
    assert.equal(calendarResultUrl(id, path), path);
  }
  for (const url of ["/calendar", "/calendar?date=2026-02-31", "/services/tools/links", "https://fixture.invalid" + path, path + "&event=" + second]) {
    assert.equal(calendarResultUrl(first, url), url);
  }
});

test("같은 날 같은 제목이라도 일정, 웨비나, 외부광고 소재의 원본 하나를 선택한다", () => {
  const events = [event, { ...event, id: second, notes: "두 번째 일정" }];
  const leave: CalendarSourceEvent = { ...webinar, id: "leave:" + first, source: "leave" };
  const sources = [creative, webinar, leave];
  const resolve = (id?: string, day = date) => resolveCalendarSearchDetail(id, day, events, sources, [course]);
  assert.equal(resolve(first)?.notes, note);
  assert.equal(resolve(second)?.notes, events[1].notes);
  for (const item of [creative, webinar]) {
    const detail = resolve(item.id);
    assert.ok(detail);
    assert.deepEqual([detail.id, detail.source, detail.href, detail.course?.id], [item.id, item.source, item.href, course.id]);
    assert.equal(resolve(item.id, "2026-12-02"), null);
  }
  assert.equal(resolve(first, "2026-12-02"), null);
  assert.equal(resolve(leave.id), null);
  assert.equal(resolve("webinar:" + second), null);
  assert.equal(resolve(), null);
  assert.equal(resolveCalendarSearchDetail(first, date, [], sources, [course]), null);
});
