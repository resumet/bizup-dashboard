import { courseDetailPath, getCourseNavigationItems, type CourseNavigationKind } from "@/lib/course-operations/course-menu";
import { normalizeDashboardSearchText as compact } from "./menu-search";

const navigationTerms: Record<CourseNavigationKind, string[]> = {
  detail: ["강의 기본 정보", "강의 상세"], intake: ["강사 정보 수집", "강사 자료 제출"],
  information: ["강의 기획서", "강의 정보"], "chat-room-info": ["단톡방 안내문", "단톡방 공지"],
  "webinar-messages": ["웨비나 문자", "리마인드 메시지"], webinar: ["웨비나 결과", "라이브 시청자", "웨비나 일정"],
  "closing-report": ["종료 보고서", "마감 보고서"], "webinar-brief": ["진행 정보", "진행 브리핑"],
  wbs: ["해야 할 일", "작업 일정", "WBS"], youtube: ["유튜브 출연 채널", "유튜브 채널", "출연 채널", "유튜브 어디 나왔어", "유튜브 촬영일", "유튜브 업로드일"],
  instagram: ["인스타그램", "인스타 콘텐츠"], "free-students": ["무료 신청자", "무료 수강생 명단"],
  students: ["유료 수강생", "결제자 명단", "정산"], ads: ["메타 광고 성과", "구글 광고 성과", "소재 성과", "광고비", "광고 성과"],
  "ad-landings": ["광고 랜딩", "광고 신청자", "랜딩페이지 UTM"],
};
const linkTerms = {
  basic_payment_page_link: ["결제 링크", "결제 주소", "결제 페이지"],
  payment_link: ["결제 단축링크", "결제 짧은 주소", "결제 QR"],
  landing_page_link: ["기본 랜딩페이지", "랜딩 링크"], free_kakao_room_1_link: ["무료 단톡방 링크", "단톡방 링크"],
  communication_room_link: ["소통방 링크"], course_viewing_link: ["라이브 링크", "웨비나 시청 링크"],
  free_gift_link: ["사후 세일즈 링크"], pre_question_form_link: ["사전 질문 폼", "사전 질문 링크"],
  inquiry_link: ["플친 문의 링크", "문의 링크"], course_canva_link: ["교안 링크", "캔바 링크"],
  course_materials_link: ["강사자료 드라이브", "강의자료 링크"], free_gift_folder_link: ["무료선물 폴더"],
  free_kakao_room_2_link: ["무료 단톡방2 링크"], paid_kakao_room_link: ["유료 단톡방 링크"],
} as const;
export type LinkColumn = keyof typeof linkTerms;
type Topic = { label: string; terms: readonly string[]; href: (id: string) => string; column?: LinkColumn; kind?: string };
const topics: Topic[] = [
  { label: "다시보기 안내문", terms: ["다시보기 안내문", "다시보기"], href: id => courseDetailPath(id) + "/replay-guide" },
  { label: "사후 세일즈", terms: ["사후 세일즈", "결제 안내 페이지"], href: id => courseDetailPath(id) + "/post-sales" },
  { label: "강사 정보", terms: ["강사 정보", "강사 프로필", "강사 연락처"], kind: "instructor", href: id => `/services/instructors/${id}` },
  ...Object.entries(linkTerms).map(([column, terms]) => ({ label: terms[0], terms, column: column as LinkColumn, href: (id: string) => courseDetailPath(id) + "#course-links" })),
  ...getCourseNavigationItems("COURSE_ID").map(item => ({
    label: item.label, terms: [item.label, ...navigationTerms[item.kind]], kind: item.kind,
    href: (id: string) => item.href.replace("COURSE_ID", encodeURIComponent(id)),
  })),
];

export type InformationHit = { title: string; detail: string; href: string; url?: string };
export function cleanQuestion(text: string) {
  return text.normalize("NFKC").trim().replace(/(?:알려\s*주세요|알려\s*줘|보여\s*주세요|보여\s*줘|찾아\s*줘|열어\s*줘|어디(?:에)?\s*있어)[?!.\s]*$/u, "").trim();
}
function questionSubject(text: string, term: string) {
  let subject = text.replace(term, "").replace(/(?:대표님?|강사님?|선생님|강의|의|관련|에서|좀|\?)+$/u, "");
  const cohort = subject.match(/(\d+)기/u)?.[0];
  if (cohort) subject = subject.replace(cohort, "").replace(/(?:대표님?|대표|강사님?|강의|의)+$/u, "");
  return { subject, cohort };
}

const searchTerms = topics.flatMap(topic => topic.terms.map(term => ({ topic, term: compact(term) })));

export function courseQuestions(query: string) {
  const cleaned = cleanQuestion(query);
  const text = compact(cleaned);
  const lastWord = compact(cleaned.split(/\s+/u).at(-1) ?? "");
  const candidates: Array<ReturnType<typeof questionSubject> & { topic: Topic; length: number; exact: boolean }> = [];
  for (const { topic, term } of searchTerms) {
    let fragment = text.includes(term) ? term : "";
    // Match the part typed after the course name, including incomplete words.
    for (let length = Math.min(term.length, text.length - 1); length > fragment.length; length--) {
      const suffix = text.slice(-length);
      if (length === 1 && suffix !== lastWord) continue;
      if (term.includes(suffix)) { fragment = suffix; break; }
    }
    if (!fragment) continue;
    const { subject, cohort } = questionSubject(text, fragment);
    if (subject) candidates.push({ topic, subject, cohort, length: fragment.length, exact: fragment === term });
  }
  candidates.sort((a,b) => b.length - a.length || Number(b.exact) - Number(a.exact));
  const best = candidates[0];
  return candidates.filter((item,index) => item.length === best.length && item.subject === best.subject
    && candidates.findIndex(other => other.topic === item.topic) === index);
}

export function courseQuestion(query: string) {
  return courseQuestions(query)[0] ?? null;
}
export function matchesSubject(subject: string, ...names: (string | null | undefined)[]) {
  return names.some(name => name && compact(name).includes(subject));
}

export function calendarQuestion(query: string, today: string) {
  const text = compact(cleanQuestion(query));
  const match = text.match(/^(이번주|다음주|지난주|오늘|내일)(?:팀)?(.*?)(?:일정|스케줄)$/u);
  if (!match) return null;
  const day = new Date(today + "T00:00:00Z");
  const week = match[1].endsWith("주");
  const offset = week ? -(day.getUTCDay() + 6) % 7 + (match[1] === "다음주" ? 7 : match[1] === "지난주" ? -7 : 0) : Number(match[1] === "내일");
  const date = (n: number) => new Date(day.getTime() + (offset+n)*86400000).toISOString().slice(0,10);
  return { from: date(0), to: date(week ? 6 : 0), keyword: match[2] };
}
