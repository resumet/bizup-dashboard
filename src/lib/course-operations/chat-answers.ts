import type { Answer } from "./chat-survey";
import { toKoreaDate, toKoreaTime } from "./schedule";

export type SurveyResponse = { submission_id: string; submitted_at: string; answers: Answer };
export const answerHeaders = ["제출 일시 (한국 시간)", "이름", "직업", "연령대", "부업 현황", "궁금한 점", "개인정보 동의"];

export function answerCells({ submitted_at, answers }: SurveyResponse) {
  return [
    toKoreaDate(submitted_at) + " " + toKoreaTime(submitted_at), answers.name || "익명",
    answers.job, answers.ages.join(", "), answers.sideJob, answers.question, answers.consent ? "동의" : "미동의",
  ];
}

export async function allSurveyResponses(load: (start: number, size: number) => Promise<{ data: SurveyResponse[]; count: number }>) {
  const rows: SurveyResponse[] = [];
  let total: number | undefined;
  do {
    const batch = await load(rows.length, 500);
    total ??= batch.count;
    if (batch.count !== total || (!batch.data.length && rows.length < total)) throw new Error("응답 목록이 변경되었습니다.");
    rows.push(...batch.data);
  } while (rows.length < total);
  return rows;
}
