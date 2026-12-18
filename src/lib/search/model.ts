import { redactSearchText } from "./privacy";

export const searchLabels = {
  schedule: "일정", course: "강의", student: "수강생", document: "문서",
  teacher: "강사", course_info: "강의 운영", link: "링크", contact: "주소록 연락처", ad: "광고성과", ledger: "입출금 장부", supply: "비품 신청", workday: "업무일지", template: "메시지 템플릿",
} as const;
export type SearchType = keyof typeof searchLabels;
export type SearchHit = {
  source_type: SearchType;
  source_id: string;
  title: string;
  snippet: string;
  url: string;
  score: number;
};

export function orderSearchHits(hits: SearchHit[], limit: number) {
  const seen = new Set<string>();
  return hits.sort((a,b) => b.score - a.score).filter(hit => {
    const key = hit.source_type + ":" + hit.source_id;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, limit).map(hit => ({ ...hit, title: redactSearchText(hit.title), snippet: redactSearchText(hit.snippet) }));
}
