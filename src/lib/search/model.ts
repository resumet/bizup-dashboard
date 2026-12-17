export const searchLabels = {
  schedule: "일정", course: "강의", student: "수강생", document: "문서",
  teacher: "강사", course_info: "강의 운영", link: "링크",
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

export function safeSearchText(value: string) {
  return value.replace(/(?:https?:\/\/|www\.)\S+/giu, "[링크]")
    .replace(/[^\s<>@]+@[^\s<>@]+/gu, "[이메일]")
    .replace(/(?:\+82[-.\s]?)?0?\d{1,3}[-.\s]?\d{3,4}[-.\s]?\d{4}(?!\d)/gu, "[연락처]");
}

export function orderSearchHits(hits: SearchHit[], limit: number) {
  const seen = new Set<string>();
  return hits.sort((a,b) => b.score - a.score).filter(hit => {
    const key = hit.source_type + ":" + hit.source_id;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, limit).map(hit => ({ ...hit, title: safeSearchText(hit.title), snippet: safeSearchText(hit.snippet) }));
}
