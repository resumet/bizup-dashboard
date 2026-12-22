import { openableQuickLink } from "./quick-links";
import { toKoreaDate, toKoreaTime } from "./schedule";

type Webinar = {
  name: string; free_webinar_at: string | null;
  landing_page_link: string | null; landing_page_qr_link: string | null;
};

export function surveyLecture(course: Webinar) {
  const url = openableQuickLink(course.landing_page_qr_link) || openableQuickLink(course.landing_page_link);
  const start = course.free_webinar_at || "";
  const date = toKoreaDate(start);
  const end = date ? new Date(Date.parse(start) + webinarDuration).toISOString() : "";
  const nextDay = date && toKoreaDate(end) !== date ? "다음 날 " : "";
  const schedule = date ? date + " " + toKoreaTime(start) + " ~ " + nextDay + toKoreaTime(end) + " (한국 시간)" : "";
  return { name: course.name, url, start: date ? start : "", schedule,
    text: ["[무료특강] " + course.name, schedule].filter(Boolean).join("\n") };
}
export type SurveyLecture = ReturnType<typeof surveyLecture>;

const webinarDuration = 3 * 60 * 60 * 1000;
export function calendarEvent(lecture: SurveyLecture) {
  const start = Date.parse(lecture.start);
  if (!Number.isFinite(start) || start % 300000) return null;
  const iso = (ms: number) => new Date(ms).toISOString().replace(".000Z", "Z");
  return {
    title: Array.from(lecture.name).slice(0, 50).join(""),
    time: { start_at: iso(start), end_at: iso(start + webinarDuration), time_zone: "Asia/Seoul" },
    description: [lecture.text, lecture.url].filter(Boolean).join("\n"),
  };
}
