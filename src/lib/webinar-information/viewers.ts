export const VIEWER_START_TIMES = ["10:30", "19:30"] as const;
export type ViewerStartChoice = "course" | typeof VIEWER_START_TIMES[number];
export const SAMPLE_WINDOW_MS = 120_000;

export function viewerStartAt(day: string, webinarAt: string, choice: ViewerStartChoice) {
  const time = choice === "course" ? Date.parse(webinarAt) : Date.parse(`${day}T${choice}:00+09:00`);
  return new Date(Math.floor(time / 60_000) * 60_000).toISOString();
}

export function viewerSchedule(day: string, scheduledStartAt?: string | null) {
  // Runs created before start-time selection are pinned to the previous workflow.
  const start = Date.parse(scheduledStartAt ?? `${day}T19:30:00+09:00`);
  return { first: start - 10 * 60_000, interval: (scheduledStartAt ? 5 : 10) * 60_000 };
}

export function nextViewerSlot({ first, interval }: ReturnType<typeof viewerSchedule>, earliest: number) {
  return first + Math.max(0, Math.ceil((earliest - first) / interval)) * interval;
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
