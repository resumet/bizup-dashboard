const SLOT_TIMES = ["19:30", "19:40", "19:50", "20:00", "20:15", "20:30", "20:45", "21:00", "21:30", "22:00", "22:30", "23:00", "23:30", "24:00"];
export const SAMPLE_WINDOW_MS = 120_000;

export function viewerSlots(day: string) {
  const midnight = Date.parse(`${day}T00:00:00+09:00`);
  return SLOT_TIMES.map(time => {
    const [hours, minutes] = time.split(":").map(Number);
    const at = midnight + (hours * 60 + minutes) * 60_000;
    return { label: hours === 24 ? "다음 날 00:00" : time, at };
  });
}

export type LiveDetails = { actualStartTime?: string; actualEndTime?: string; concurrentViewers?: string };
export function liveReading(details: LiveDetails | undefined) {
  if (!details?.actualStartTime || details.actualEndTime) return { status: "not_live", viewers: null } as const;
  const count = details.concurrentViewers;
  if (count === undefined || !/^\d+$/.test(count) || !Number.isSafeInteger(Number(count))) {
    return { status: "unavailable", viewers: null } as const;
  }
  return { status: "measured", viewers: Number(count) } as const;
}

export type ViewerSample = {
  scheduled_at: string; measured_at: string; viewers: number | null;
  status: "measured" | "not_live" | "unavailable" | "invalid_link" | "api_error";
};

export function viewerRows(day: string, samples: ViewerSample[]) {
  const byTime = new Map(samples.map(row => [Date.parse(row.scheduled_at), row]));
  let previous: number | null = null;
  return viewerSlots(day).map(slot => {
    const sample = byTime.get(slot.at);
    const count = sample?.viewers ?? null;
    const delta = previous !== null && count !== null ? count - previous : null;
    if (count !== null) previous = count;
    return { ...slot, sample, delta };
  });
}
