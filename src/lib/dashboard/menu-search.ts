import { isActiveCourseStatus, type ActiveCourseStatus } from "@/lib/course-operations/course-status";
export type DashboardMenuSearchItem = {
  label: string;
  href: string;
  group: string;
  keywords?: readonly string[];
};

export type DashboardMenuCustomKeywords = Record<string, string[]>;

export type DashboardCourseSearchItem = {
  id: string;
  name: string;
  instructor: string;
  cohort: string;
  webinarDate: string;
  status: ActiveCourseStatus | "preparing" | "completed";
};

export const DASHBOARD_MENU_SEARCH_ITEMS: readonly DashboardMenuSearchItem[] = [
  { label: "강사 관리", href: "/services/instructors", group: "강의 운영", keywords: ["강사 연락처", "출연 효율", "채널 성과"] },
  { label: "완료된 사전 준비 알림", href: "/admin/dashboard-alerts", group: "관리자", keywords: ["대시보드 알림", "완료 알림"] },
  { label: "진행중 강의 보기", href: "/services/course-operations", group: "강의 운영", keywords: ["강의 운영 자동화", "강의"] },
  { label: "예열 캠페인 만들기", href: "/services/warmup", group: "고객 육성", keywords: ["7일 챌린지", "예열 참여자", "단톡방 예열"] },
  { label: "이메일 육성 시작", href: "/services/email-nurturing", group: "고객 육성", keywords: ["이메일 발송", "SES", "메일 예약"] },
  { label: "강사 인스타그램 관리", href: "/services/instagram-management", group: "강의 운영", keywords: ["콘텐츠 관리", "컨텐츠 관리", "인스타그램"] },
  { label: "강사 출연 유튜브 관리", href: "/services/youtube-management", group: "강의 운영", keywords: ["유튜브 출연 관리", "콘텐츠 관리", "컨텐츠 관리", "유튜브"] },
  { label: "자체 유튜브 관리", href: "/services/internal-youtube", group: "강의 운영", keywords: ["자체 채널", "촬영", "유튜브"] },
  { label: "강의별 해야할일", href: "/services/course-wbs", group: "강의 운영", keywords: ["강의 WBS", "할 일", "해야 할 일"] },
  { label: "강사 정보 받기", href: "/services/instructor-intakes", group: "강의 운영" },
  { label: "강의 일정 플래너", href: "/services/course-schedule-planner", group: "업무 관리" },
  { label: "수강생 및 메시지 관리", href: "/services/student-management", group: "명단 · 메시지", keywords: ["수강생 관리", "명단", "메시지"] },
  { label: "무료 수강생 분석", href: "/services/free-student-analysis", group: "명단 · 메시지", keywords: ["무료수강생", "무료 강의 신청 순위", "무료 신청 상위 50명", "반복 신청"] },
  { label: "유료 수강생 분석", href: "/services/paid-student-analysis", group: "명단 · 메시지", keywords: ["유료수강생", "수강생별 신청", "결제 강의", "재구매"] },
  { label: "유용한 도구들", href: "/services/tools", group: "기타", keywords: ["도구", "업무 도구", "유틸리티"] },
  { label: "보고서", href: "/services/reports", group: "기타" },
  { label: "웨비나 결과", href: "/services/reports/results", group: "데이터 분석", keywords: ["결과 보고서", "종료 보고서", "완료된 강의", "종료된 강의"] },
  { label: "매출 보고서", href: "/services/reports/sales", group: "보고서", keywords: ["강의별 매출", "투입비 대비 매출", "광고 DB 단가"] },
  { label: "수강생 관리 및 정산", href: "/services/course-operations/students-settlements", group: "수강생 및 메시지 관리" },
  { label: "웨비나 정보/결과", href: "/services/course-webinars", group: "강의 운영", keywords: ["라이브 웨비나", "웨비나 대시보드", "웨비나진행 결과관리"] },
  { label: "상세페이지 & 대표이미지 제작", href: "/editor", group: "유용한 도구들", keywords: ["썸네일", "상세페이지 메이커", "대표 이미지", "편집기"] },
  { label: "유튜브 채널 관리", href: "/services/youtube-channels", group: "유용한 도구들" },
  { label: "수강생 명단 분석", href: "/services/course-roster", group: "수강생 및 메시지 관리" },
  { label: "주소록 매니저", href: "/services/address-books", group: "수강생 및 메시지 관리" },
  { label: "전화 세일즈 명단", href: "/services/phone-sales-list", group: "수강생 및 메시지 관리" },
  { label: "출장보고서", href: "/services/business-trip-reports", group: "업무 관리", keywords: ["출장 보고", "출장비", "출장 비용"] },
  { label: "공용 캘린더", href: "/calendar", group: "업무 관리" },
  { label: "수강생 명단 중복 검사", href: "/services/roster-duplicates", group: "유용한 도구들" },
  { label: "결제자 · 수강생 비교", href: "/services/roster-comparison", group: "유용한 도구들" },
  { label: "강의 정산 계산기", href: "/tools/settlement-calculator", group: "유용한 도구들" },
  { label: "연락처 CSV 추출", href: "/services/contact-csv", group: "유용한 도구들" },
  { label: "유튜브 영상 다운로드", href: "/services/youtube-download", group: "유용한 도구들" },
  { label: "유튜브 라이브 레코더", href: "/services/tools", group: "유용한 도구들", keywords: ["웨비나 녹화", "라이브 녹화", "레코더 다운로드"] },
  { label: "카카오톡 태그 자동 관리자", href: "/services/tools", group: "유용한 도구들", keywords: ["카카오 오픈톡", "카카오 오픈채팅", "태그 관리"] },
  { label: "노바 정산서 검증", href: "/services/nova-settlement-validator", group: "유용한 도구들" },
  { label: "영상 대본 추출", href: "/extras", group: "유용한 도구들", keywords: ["부가 기능", "부가기능", "대본"] },
  { label: "링크 모음", href: "/services/tools/links", group: "유용한 도구들", keywords: ["공통 링크", "바로가기", "온라인 도구 링크"] },
  { label: "공통문구 제작", href: "/services/tools/links/phrases", group: "기타", keywords: ["공통 문구", "문구 템플릿"] },
  { label: "메모", href: "/services/tools/notes", group: "유용한 도구들", keywords: ["업무 메모", "노트"] },
];

export function normalizeDashboardSearchText(value: string) {
  return value.normalize("NFKC").replace(/\s+/gu, "").toLocaleLowerCase("ko-KR");
}

export function filterDashboardMenus(
  query: string,
  customKeywords: DashboardMenuCustomKeywords = {},
) {
  const normalizedQuery = normalizeDashboardSearchText(query);
  if (!normalizedQuery) return DASHBOARD_MENU_SEARCH_ITEMS.slice(0, 6);
  return DASHBOARD_MENU_SEARCH_ITEMS.filter((item) =>
    [item.label, item.group, ...(item.keywords ?? []), ...(customKeywords[item.href] ?? [])]
      .some((value) => normalizeDashboardSearchText(value).includes(normalizedQuery)),
  );
}

export function filterDashboardCourses(courses: readonly DashboardCourseSearchItem[], query: string) {
  const text = query.normalize("NFKC").trim();
  const edition = /^(.*?)([0-9]+)\s*기$/u.exec(text);
  const terms = (edition?.[1] ?? text).split(/\s+/u).map(normalizeDashboardSearchText).filter(Boolean);
  if (!terms.length && !edition) return [];
  return courses.filter((course) => {
    if (!isActiveCourseStatus(course.status) && course.status !== "preparing" && course.status !== "completed") return false;
    if (edition && normalizeDashboardSearchText(course.cohort).replace(/기$/u, "") !== edition[2]) return false;
    const instructor = normalizeDashboardSearchText(course.instructor);
    const name = normalizeDashboardSearchText(course.name);
    return terms.every(term => instructor.includes(term) || name.includes(term))
      || (instructor + name).includes(terms.join(""))
      || (name + instructor).includes(terms.join(""));
  });
}
