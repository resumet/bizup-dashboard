"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "@/components/ui/toast";
import type { PaidGift, PaidSession } from "@/lib/course-operations/information";
import type { CourseOptionDraft } from "@/lib/course-operations/types";

type Change =
  | { section: "sessions"; rows: PaidSession[] }
  | { section: "gifts"; rows: PaidGift[] }
  | { section: "giftFolder"; url: string }
  | { section: "options"; rows: CourseOptionDraft[] };
type Section = Change["section"];
type SaveState = { phase: "waiting" | "saving" | "saved" | "error"; message?: string; conflict?: boolean };

export function useCourseInformationSave(courseId: string, initialRevision: number, onOptionsSaved: (rows: CourseOptionDraft[]) => void) {
  const revision = useRef(initialRevision);
  const queued = useRef(new Map<Section, Change>());
  const failed = useRef(new Map<Section, Change>());
  const running = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [states, setStates] = useState<Partial<Record<Section, SaveState>>>({});
  const mark = useCallback((section: Section, state: SaveState) =>
    setStates(previous => ({ ...previous, [section]: state })), []);

  // All three sections share a database revision. Send one snapshot at a time,
  // keeping the latest edits in the queue while its predecessor is in flight.
  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    if (running.current) return;
    running.current = true;
    try {
      for (let change = queued.current.values().next().value; change; change = queued.current.values().next().value) {
        const { section } = change;
        queued.current.delete(section);
        mark(section, { phase: "saving" });
        let conflict = false;
        try {
          const body = JSON.stringify({ ...change, revision: revision.current });
          const response = await fetch(`/api/course-operations/${courseId}/information`, {
            method: "PATCH", headers: { "Content-Type": "application/json" }, body,
            keepalive: new Blob([body]).size < 60000,
          });
          conflict = response.status === 409;
          const result = await response.json();
          if (!response.ok) throw new Error(result.message || "저장하지 못했습니다.");
          revision.current = result.revision;
          if (!queued.current.has(section)) {
            if (section === "options") onOptionsSaved(result.rows);
            mark(section, { phase: "saved" });
            toast("저장했습니다.");
          }
        } catch (error) {
          if (!queued.current.has(section)) {
            failed.current.set(section, change);
            const message = error instanceof Error ? error.message : "저장하지 못했습니다.";
            mark(section, { phase: "error", message, conflict });
            toast(message, { tone: "error" });
          }
        }
      }
    } finally { running.current = false; }
  }, [courseId, mark, onOptionsSaved]);

  function enqueue(change: Change, immediate = false) {
    failed.current.delete(change.section);
    queued.current.set(change.section, change);
    mark(change.section, { phase: "waiting" });
    clearTimeout(timer.current);
    if (immediate) void flush();
    else timer.current = setTimeout(flush, 650);
  }

  function retry(section: Section) {
    const change = failed.current.get(section);
    if (change) enqueue(change, true);
  }

  useEffect(() => {
    function beforeUnload(event: BeforeUnloadEvent) {
      if (queued.current.size || running.current || failed.current.size) {
        event.preventDefault();
        event.returnValue = "";
        void flush();
      }
    }
    function onVisibilityChange() { if (document.visibilityState === "hidden") void flush(); }
    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      void flush();
    };
  }, [flush]);

  return { states, enqueue, flush, retry };
}
