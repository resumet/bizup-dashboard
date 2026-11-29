import { calculateChatRoomEntries } from "@/lib/admin/meaning-sheet-metrics";
import type { AdPerformanceSheetManualInput } from "./types";

export function chatMemberBaseline(metricDate: string, inputs: Record<string, AdPerformanceSheetManualInput>) {
  const date = new Date(`${metricDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  const previousDate = date.toISOString().slice(0, 10);
  date.setUTCDate(date.getUTCDate() - 1);
  const previousCumulative = inputs[previousDate]?.chatMembersCumulative ?? null;
  return {
    metricDate,
    previousDate,
    previousCumulative,
    previousEntries: calculateChatRoomEntries(previousCumulative, inputs[date.toISOString().slice(0, 10)]?.chatMembersCumulative),
  };
}

export type ChatMemberBaseline = ReturnType<typeof chatMemberBaseline>;

export function previewChatEntries(value: string, previousCumulative: number | null) {
  const normalized = value.trim().replaceAll(",", "");
  if (!/^\d+$/.test(normalized) || !Number.isSafeInteger(Number(normalized))) return null;
  return calculateChatRoomEntries(Number(normalized), previousCumulative);
}
