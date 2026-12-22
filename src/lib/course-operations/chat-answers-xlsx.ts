import writeXlsxFile from "write-excel-file/node";
import { answerCells, answerHeaders, type SurveyResponse } from "./chat-answers";

export function surveyWorkbook(rows: SurveyResponse[]) {
  return writeXlsxFile([
    answerHeaders.map(value => ({ value, type: String, fontWeight: "bold" as const, backgroundColor: "#DBEAFE" })),
    ...rows.map(row => answerCells(row).map(value => ({ value, type: String, wrap: true, alignVertical: "top" as const }))),
  ], {
    sheet: "사전질문 답안지", stickyRowsCount: 1,
    columns: [26, 16, 22, 14, 32, 72, 20].map(width => ({ width })),
  }).toBuffer();
}
