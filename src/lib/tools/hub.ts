export function toolLinkProps(href: string) {
  return href === "/editor" ? { target: "_blank", rel: "noopener noreferrer", title: "새 창에서 열기" } : {};
}

export const TOOL_HUB_ITEMS = [
  { label: "상세페이지 & 대표이미지 제작", href: "/editor" },
  { label: "수강생 명단 중복 검사", href: "/services/roster-duplicates" },
  { label: "결제자 · 수강생 비교", href: "/services/roster-comparison" },
  { label: "강의 정산 계산기", href: "/tools/settlement-calculator" },
  { label: "연락처 CSV 추출", href: "/services/contact-csv" },
  { label: "유튜브 영상 다운로드", href: "/services/youtube-download" },
  { label: "노바 정산서 검증", href: "/services/nova-settlement-validator" },
  { label: "영상 대본 추출", href: "/extras" },
  { label: "유튜브 채널 관리", href: "/services/youtube-channels" },
  { label: "계약서 작성", href: "/services/contracts" },
  { label: "메모", href: "/services/tools/notes" },
  { label: "팁탭 편집기 테스트", href: "/services/tools/tiptap" },
] as const;
