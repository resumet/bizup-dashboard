export type CourseNavigationKind =
  | "warmup" | "email-nurturing"
  | "detail" | "intake" | "information" | "paid-page" | "chat-room-info" | "webinar-messages" | "webinar" | "webinar-results" | "closing-report"
  | "webinar-brief" | "attendance" | "wbs" | "youtube" | "instagram" | "free-students" | "students" | "orders" | "costs" | "ads" | "ad-landings";

export function isSearchableCourseNavigation(kind: CourseNavigationKind) {
  return kind !== "webinar-messages" && kind !== "chat-room-info" && kind !== "ads";
}

export type CourseNavigationItem = {
  kind: CourseNavigationKind;
  label: string;
  href: `/${string}`;
  prefetch?: false;
};

type CourseMenuItem = CourseNavigationItem
  | { kind: "preparation" | "content" | "nurturing" | "progress" | "closing" | "organic" | "learners"; label: string; children: CourseNavigationItem[] }
  | { kind: "status" | "delete"; label: string; href: null };

export type CourseMenuKind = CourseMenuItem["kind"];

export function courseDetailPath(courseId: string): `/${string}` {
  return `/services/course-operations/${encodeURIComponent(courseId)}`;
}

export function getCourseMenuItems(courseId: string): CourseMenuItem[] {
  const id = encodeURIComponent(courseId);
  const detail = courseDetailPath(courseId);
  const settlement = `/services/course-operations/students-settlements/${id}` as const;
  return [
    { kind: "detail", label: "강의 상세보기", href: detail },
    {
      kind: "preparation", label: "강의준비", children: [
        { kind: "intake", label: "강사정보 받기", href: `/services/instructor-intakes?courseId=${id}` },
        { kind: "information", label: "강의정보 받기", href: `${detail}/information` },
        { kind: "ad-landings", label: "구글/국내매체 전용 랜딩 제작", href: `${detail}/ad-landings` },
        { kind: "wbs", label: "강의별 해야 할 일", href: `/services/course-wbs?courseId=${id}` },
      ],
    },
    {
      kind: "content", label: "컨텐츠 제작", children: [
        { kind: "paid-page", label: "유료 상세페이지 만들기", href: `/editor?courseId=${id}` },
        { kind: "chat-room-info", label: "단톡방 정보 생성", href: `${detail}/chat-room-info` },
        { kind: "webinar-messages", label: "웨비나 문자/알림톡 준비", href: `${detail}/webinar-messages` },
      ],
    },
    {
      kind: "nurturing", label: "고객 육성", children: [
        { kind: "warmup", label: "예열 캠페인 만들기", href: `/services/warmup?courseId=${id}`, prefetch: false },
        { kind: "email-nurturing", label: "이메일 육성 시작", href: `/services/email-nurturing?courseId=${id}`, prefetch: false },
      ],
    },
    {
      kind: "progress", label: "강의진행", children: [
        { kind: "webinar-brief", label: "통합 진행정보", href: `${detail}/webinar-brief` },
        { kind: "webinar", label: "웨비나 준비정보", href: `/services/course-webinars/${id}` },
        { kind: "attendance", label: "강의 출석부", href: `${detail}/attendance`, prefetch: false },
      ],
    },
    {
      kind: "closing", label: "강의종료", children: [
        { kind: "webinar-results", label: "웨비나 실적", href: `/services/course-webinars/${id}/results` },
        { kind: "closing-report", label: "종료보고서", href: `${detail}/closing-report`, prefetch: false },
      ],
    },
    {
      kind: "organic", label: "오가닉", children: [
        { kind: "youtube", label: "유튜브", href: `/services/youtube-management/${id}` },
        { kind: "instagram", label: "인스타", href: `/services/instagram-management/${id}` },
      ],
    },
    {
      kind: "learners", label: "수강생", children: [
        { kind: "free-students", label: "무료수강생 관리", href: `${detail}/free-students` },
        { kind: "students", label: "유료수강생 관리", href: `${settlement}?tab=paid-students` },
        { kind: "orders", label: "결제/주문내역 확인", href: settlement },
        { kind: "costs", label: "비용/정산내역 확인", href: `${settlement}?tab=costs` },
      ],
    },
    { kind: "ads", label: "광고성과관리", href: `${detail}/ad-performance` },
    { kind: "status", label: "상태 변경", href: null },
    { kind: "delete", label: "삭제", href: null },
  ];
}

export function getCourseNavigationItems(courseId: string): CourseNavigationItem[] {
  return getCourseMenuItems(courseId).flatMap(item => {
    if ("children" in item) return item.children;
    return item.href === null ? [] : [item];
  });
}
