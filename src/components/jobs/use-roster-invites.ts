"use client";

import { toast } from "@/components/ui/toast";
import { useRef, useState } from "react";
import type { InviteValues } from "@/lib/messages/invite";
import type { CourseInviteLink } from "@/lib/messages/course-invite-links";

/** Queue saves so a slow earlier request cannot overwrite a newer edit. */
export function useRosterInvites(jobId: string, defaults: Record<string, InviteValues>) {
  const [optionInvites, setOptionInvites] = useState(defaults);
  const [links, setLinks] = useState<CourseInviteLink[]>([]);
  const [courseId, setCourseId] = useState<string | null>(null);
  const [templates, setTemplates] = useState<{ paid_invite: string; paid_confirm: string; provider: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const saved = useRef<Record<string, InviteValues>>({});
  const current = useRef(defaults);
  const ready = useRef(false);
  const queue = useRef<Promise<boolean>>(Promise.resolve(true));
  const endpoint = `/api/jobs/${jobId}/invite-settings`;

  async function load() {
    ready.current = false;
    setTemplates(null);
    setLoading(true); setLoaded(false); setError("");
    try {
      const response = await fetch(endpoint, { cache: "no-store" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message);
      saved.current = { ...body.courseInvites, ...body.optionInvites };
      current.current = { ...body.courseInvites, ...defaults, ...body.optionInvites };
      setTemplates(body.templates ?? null);
      setOptionInvites(current.current);
      setLinks(body.links ?? []);
      setCourseId(body.courseId ?? null);
      ready.current = true;
      setLoaded(true);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "입장정보를 불러오지 못했습니다."); }
    finally { setLoading(false); }
  }

  function update(key: string, field: keyof InviteValues, value: string) {
    current.current = { ...current.current, [key]: {
      entryCode: current.current[key]?.entryCode ?? "", linkName: current.current[key]?.linkName ?? "", [field]: value,
    } };
    setOptionInvites(current.current);
  }

  function save(explicit = false) {
    if (!ready.current) return Promise.resolve(false);
    const snapshot = current.current;
    const pending = queue.current.then(async () => {
      const invites = Object.entries(snapshot).filter(([key, value]) =>
        value.entryCode !== saved.current[key]?.entryCode || value.linkName !== saved.current[key]?.linkName,
      ).map(([optionName, values]) => ({ optionName, ...values }));
      if (!invites.length) {
        if (explicit) toast("현재 입장정보가 저장되어 있습니다.", { tone: "info" });
        return true;
      }
      setSaving(true); setError("");
      try {
        const response = await fetch(endpoint, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ invites }) });
        const body = await response.json();
        if (!response.ok) throw new Error(body.message);
        saved.current = snapshot;
        toast("입장정보를 저장했습니다.");
        return true;
      } catch (reason) {
        toast(reason instanceof Error ? reason.message : "입장정보를 저장하지 못했습니다.", { tone: "error" });
        return false;
      } finally { setSaving(false); }
    });
    queue.current = pending;
    return pending;
  }

  return { optionInvites, links, courseId, templates, loading, loaded, saving, error, load, update, save };
}
