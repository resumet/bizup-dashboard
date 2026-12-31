import { draftSchema, type Draft, type Reading } from "./model";
import { isDeepStrictEqual } from "node:util";

export function validateAiDraft(input: unknown, original: Draft) {
  const parsed = draftSchema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const day = original.days[Number(issue.path[1])];
    throw Error(
      (day ? "D-" + day.n + " · " : "") +
        "제목, 본문, 링크와 입력 길이를 확인해 주세요. " +
        issue.message,
    );
  }
  const draft = parsed.data;
  if (draft.cover !== original.cover || draft.title !== original.title)
    throw Error("캠페인명과 대표 이미지는 관리자만 수정할 수 있습니다.");
  for (const [i, day] of draft.days.entries()) {
    const before = original.days[i];
    if (day.unlock !== before.unlock)
      throw Error("공개 시각은 관리자만 변경할 수 있습니다.");
    if (
      day.blocks.filter((b) => b.type === "mission").length !== 1 ||
      (day.n === 1 && !day.blocks.some((b) => b.type === "intent")) ||
      (day.n !== 1 && day.blocks.some((b) => b.type === "intent"))
    )
      throw Error(
        "D-" +
          day.n +
          " · 미션 완료 버튼은 한 개, 참석 예약은 D-1에만 넣어 주세요.",
      );
    const old = new Map<string, Reading>(
      before.readings?.map((r) => [r.id, r]),
    );
    for (const reading of day.readings ?? []) {
      const previous = old.get(reading.id);
      if (!previous && reading.content.length===1 && reading.content[0].type==="paragraph" && reading.content[0].content==="") continue;
      if (isDeepStrictEqual(reading, previous)) continue;
      if (
        previous &&
        (previous.content.length !== 1 ||
          previous.content[0].type !== "paragraph")
      )
        throw Error("서식이 있는 기존 글은 관리자만 수정할 수 있습니다.");
      if (
        !reading.content.every(
          (b) => b.type === "paragraph" && b.content.trim(),
        )
      )
        throw Error(
          "D-" +
            day.n +
            " · 추천 읽을거리 본문을 입력해 주세요. 서식이 있는 기존 글은 관리자만 수정할 수 있습니다.",
        );
    }
    if (before.readings?.some((r) => !day.readings?.some((a) => a.id === r.id)))
      throw Error("기존 추천 읽을거리는 관리자만 삭제할 수 있습니다.");
  }
  if (Buffer.byteLength(JSON.stringify(draft)) > 1800000)
    throw Error("초안 용량을 1.8MB 이내로 줄여 주세요.");
  return draft;
}
