export const INTERVAL_MS = 10 * 60_000;
export const SAMPLE_WINDOW_MS = 120_000;

export function nextViewerSlot(day: string, earliest: number) {
  const first = Date.parse(`${day}T19:20:00+09:00`);
  return first + Math.max(0, Math.ceil((earliest - first) / INTERVAL_MS)) * INTERVAL_MS;
}

export type LiveDetails = { actualStartTime?: string; actualEndTime?: string; concurrentViewers?: string };
export function liveReading(details: LiveDetails | undefined) {
  if (details?.actualEndTime) return { status: "ended", endedAt: details.actualEndTime } as const;
  if (!details?.actualStartTime) return { status: "not_live", viewers: null } as const;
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

export type RecordingStatus = "legacy" | "waiting" | "live" | "ended" | "stopped";

export function viewerRows(samples: ViewerSample[]) {
  let previous: number | null = null;
  return [...samples].sort((a, b) => Date.parse(a.scheduled_at) - Date.parse(b.scheduled_at)).map(sample => {
    const count = sample.viewers;
    const delta = previous !== null && count !== null ? count - previous : null;
    if (count !== null) previous = count;
    return { sample, delta };
  });
}
