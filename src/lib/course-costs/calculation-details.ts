import type { CourseCostCalculationDetails } from "./types";
import { parseYoutubeAppearanceFeeCostDetails } from "./youtube-appearance-fee";
import { parseYoutubeRsCostDetails } from "./youtube-rs";

export function parseCourseCostCalculationDetails(value: unknown): CourseCostCalculationDetails | null {
  if (value === null || value === undefined) return null;
  const input = typeof value === "object" && value !== null ? value as Record<string, unknown> : {};
  if (input.kind === "INSTAGRAM_AGENCY" && input.version === 1) {
    if (typeof input.quantity !== "number" || !Number.isSafeInteger(input.quantity) || input.quantity < 0) {
      throw new Error("인스타그램 대행 수량은 0 이상의 정수로 입력해 주세요.");
    }
    return { kind: "INSTAGRAM_AGENCY", version: 1, quantity: input.quantity };
  }
  if (input.kind === "YOUTUBE_RS") return parseYoutubeRsCostDetails(value);
  if (input.kind === "INTERNAL_AD" && input.version === 1) return { kind: "INTERNAL_AD", version: 1 };
  if (input.kind === "YOUTUBE_APPEARANCE_FEE") return parseYoutubeAppearanceFeeCostDetails(value);
  throw new Error("비용 상세 계산 내역이 올바르지 않습니다.");
}
