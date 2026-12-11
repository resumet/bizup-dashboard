"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowRightLeft, Eraser, Link2, Loader2, Save } from "lucide-react";
import { z } from "zod";
import { LinkActions } from "@/components/course-operations/link-actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { isTemporaryFreeChatUrl, TEMPORARY_FREE_CHAT_URL } from "@/lib/course-operations/course-page-links";
import { openableQuickLink } from "@/lib/course-operations/quick-links";
import { issueCourseShortLink } from "@/lib/short-links/browser";
import { freeChatSlotSchema, freeChatStateSchema, type FreeChatSlot } from "@/lib/short-links/free-chat";

export type SwitchDestinations = Record<FreeChatSlot, string>;

const labels: Record<FreeChatSlot, string> = { chat: "무료단톡방", youtube: "유튜브 라이브", zoom: "앵콜 줌" };
const linkRow = "grid min-w-0 grid-cols-[7.5rem_minmax(0,1fr)] items-center gap-x-2 gap-y-1 px-2 py-1 @min-[34rem]/links:grid-cols-[7.5rem_minmax(0,1fr)_auto]";
const rowActions = "col-span-2 flex flex-wrap items-center justify-end gap-1 @min-[34rem]/links:col-span-1";
const resultSchema = z.object({ link: freeChatStateSchema.nullable(), destinations: z.record(freeChatSlotSchema, z.string()) });
type Result = z.infer<typeof resultSchema>;

async function fetchState(path: string, init?: RequestInit): Promise<Result> {
  const response = await fetch(path, { cache: "no-store", ...init });
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(typeof body?.message === "string" ? body.message : "변경 링크 요청에 실패했습니다.");
  const result = resultSchema.safeParse(body);
  if (!result.success) throw new Error("변경 링크의 상태를 확인하지 못했습니다.");
  return result.data;
}

function equalsUrl(first: string | null, second: string | null) {
  const normalize = (url: string | null) => url ? openableQuickLink(url) || url.trim() : "";
  return normalize(first) === normalize(second);
}

export function CourseSwitchableLinkSection({
  courseId, values, storedShortUrl, refreshVersion, disabled, onChange, onStored, onIssued, onBusyChange, headerAction,
}: {
  courseId?: string;
  headerAction: ReactNode;
  values: SwitchDestinations;
  storedShortUrl: string;
  refreshVersion: number;
  disabled: boolean;
  onChange: (slot: FreeChatSlot, value: string) => void;
  onStored: (destinations: SwitchDestinations, accepted?: Partial<SwitchDestinations>) => void;
  onIssued: (url: string) => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const [retry, setRetry] = useState(0);
  const path = courseId ? `/api/course-operations/${encodeURIComponent(courseId)}/free-chat` : "";
  const viewKey = `${path}:${refreshVersion}:${retry}`;
  const [view, setView] = useState<{ key: string; result?: Result; error?: string }>();
  const [action, setAction] = useState("");
  const [editing, setEditing] = useState<Partial<Record<FreeChatSlot, boolean>>>({});
  const busyRef = useRef(false);
  const previousChatUrl = useRef("");
  const issueKey = useRef<{ destination: string; key: string } | null>(null);
  const state = view?.key === viewKey ? view.result : undefined;
  const loadError = view?.key === viewKey ? view.error : undefined;

  function displayedValue(slot: FreeChatSlot) {
    if (!editing[slot] && !values[slot] && state && !state.destinations[slot]) return state.link?.slots[slot] ?? "";
    return values[slot];
  }

  function editDestination(slot: FreeChatSlot, value: string) {
    setEditing(previous => ({ ...previous, [slot]: true }));
    onChange(slot, value);
  }

  const chatUrl = openableQuickLink(displayedValue("chat"));
  const canIssue = Boolean(courseId && state && !state.link && chatUrl && !isTemporaryFreeChatUrl(chatUrl));

  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    fetchState(path, { signal: controller.signal }).then(result => {
      if (controller.signal.aborted) return;
      onStored(result.destinations);
      setView({ key: viewKey, result });
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) setView({ key: viewKey, error: error instanceof Error ? error.message : "변경 링크를 불러오지 못했습니다." });
    });
    return () => controller.abort();
  }, [path, viewKey, onStored]);

  async function submit(kind: "save" | "switch" | "issue", slot: FreeChatSlot) {
    if (!state || !courseId || disabled || busyRef.current) return;
    if (kind === "issue" && (slot !== "chat" || !canIssue)) return;
    if (kind === "switch" && state.link?.activeSlot === slot) return;
    const input = displayedValue(slot).trim();
    const expectedDestinationUrl = state.link?.slots[slot] ?? null;
    busyRef.current = true;
    setAction(`${kind}-${slot}`);
    onBusyChange(true);
    try {
      const headers = { "Content-Type": "application/json" };
      if (kind === "switch") {
        const result = await fetchState(path, { method: "POST", headers, body: JSON.stringify({ slot, expectedDestinationUrl }) });
        onStored(result.destinations);
        setView({ key: viewKey, result });
        toast(`${labels[slot]}로 전환했습니다.`);
        return;
      }
      let latest = state;
      const slotsToSave = kind === "issue" ? freeChatSlotSchema.options : [slot];
      for (const destinationSlot of slotsToSave) {
        const destinationUrl = displayedValue(destinationSlot).trim();
        if (kind === "issue" && equalsUrl(destinationUrl, latest.destinations[destinationSlot])) continue;
        const result = await fetchState(path, { method: "PUT", headers, body: JSON.stringify({
          slot: destinationSlot, destinationUrl: destinationUrl || null,
          expectedDestinationUrl: latest.link?.slots[destinationSlot] ?? null,
          expectedCourseDestinationUrl: latest.destinations[destinationSlot] || null,
        }) });
        latest = result;
        onStored(result.destinations, { [destinationSlot]: values[destinationSlot] });
        setEditing(previous => ({ ...previous, [destinationSlot]: false }));
        setView({ key: viewKey, result });
      }
      if (kind === "save") {
        toast(`${labels[slot]} 주소를 ${input ? "저장" : "삭제"}했습니다.`);
        return;
      }
      const destination = openableQuickLink(input);
      if (issueKey.current?.destination !== destination) issueKey.current = { destination, key: crypto.randomUUID() };
      const issued = await issueCourseShortLink({
        course_id: courseId, field: "freeKakaoRoom1ShortLink", destination_url: destination, idempotencyKey: issueKey.current.key,
      });
      issueKey.current = null;
      onIssued(issued.short_url);
      const warning = issued.syncWarning ?? issued.youtubeSyncWarning;
      if (warning) toast(warning, { tone: "error" });
      else toast(issued.existing ? "기존 변경 링크를 연결했습니다." : "무료단톡방으로 연결되는 변경 링크를 발급했습니다.");
    } catch (error) {
      toast(error instanceof Error ? error.message : "변경 링크 요청에 실패했습니다.", { tone: "error" });
      setRetry(value => value + 1);
    } finally {
      busyRef.current = false;
      setAction("");
      onBusyChange(false);
    }
  }

  const link = state?.link;
  const shortUrl = link?.shortUrl || storedShortUrl;
  const busy = disabled || Boolean(action);
  return (
    <Card size="sm" className="gap-2 pt-0">
      <CardHeader className="flex min-h-9 flex-row items-center justify-between gap-2 border-b py-1 [.border-b]:pb-1"><CardTitle>무료단톡방-웨비나 유튜브-앵콜 줌 링크</CardTitle>{headerAction}</CardHeader>
      <CardContent className="space-y-1.5 [&_[data-size=icon]]:size-8 [&_input[type=url]]:h-8">
        <section aria-labelledby="free-chat-short-url-title" className={`${linkRow} rounded-lg border bg-muted/20`}>
          <label id="free-chat-short-url-title" htmlFor="free-chat-short-url" className="font-medium">짧은 주소</label>
          <Input id="free-chat-short-url" type="url" className="w-full min-w-0" value={shortUrl} readOnly
            placeholder={!courseId ? "강의 생성 후 발급" : state ? "미발급" : loadError ? "조회 실패" : "조회 중…"} />
          <div className={rowActions}>
            <Button type="button" size="xs" variant="outline" disabled={busy || !canIssue} onClick={() => void submit("issue", "chat")}>
              {action === "issue-chat" ? <Loader2 className="animate-spin" /> : <Link2 />}단톡방으로 발급
            </Button>
            <LinkActions label="짧은 주소" value={shortUrl} />
            <Button asChild variant="outline" size="icon">
              <a href="https://developers.kakao.com/tool/debugger/sharing" target="_blank" rel="noopener noreferrer"
                aria-label="캐시 삭제 (새 탭에서 열기)" title="카카오 공유 캐시 삭제">
                <Eraser aria-hidden="true" />
              </a>
            </Button>
          </div>
          {loadError && (
            <div role="alert" className="col-span-full flex flex-wrap items-center gap-2 text-sm"><span>{loadError}</span><Button type="button" size="sm" variant="outline" onClick={() => setRetry(value => value + 1)}>다시 조회</Button></div>
          )}
        </section>
        <div className="divide-y rounded-lg border">
          {freeChatSlotSchema.options.map(slot => {
            const label = labels[slot];
            const value = displayedValue(slot);
            const target = link?.slots[slot] ?? null;
            const active = link?.activeSlot === slot;
            const temporary = slot === "chat" && isTemporaryFreeChatUrl(value);
            const dirty = state && !equalsUrl(values[slot], state.destinations[slot]);
            const differsFromLocal = state && !equalsUrl(value, state.destinations[slot]);
            const differsFromTarget = Boolean(link) && !equalsUrl(target, value);
            const invalid = Boolean(value.trim()) && !openableQuickLink(value);
            return (
              <div key={slot} role="group" aria-label={label} aria-current={active || undefined}
                className={`${linkRow} ${active ? "bg-emerald-50/75 dark:bg-emerald-950/30" : ""}`}>
                <div className="flex items-center gap-2 whitespace-nowrap">
                  <label className="font-medium" htmlFor={`switch-destination-${slot}`}>{label}</label>
                  {slot === "chat" && (
                    <label className="inline-flex items-center gap-1.5">
                      <Checkbox aria-label="무료단톡방 임시" checked={temporary} disabled={busy} onCheckedChange={checked => {
                        if (checked === true) previousChatUrl.current = value;
                        editDestination(slot, checked === true ? TEMPORARY_FREE_CHAT_URL : previousChatUrl.current);
                      }} />
                      임시
                    </label>
                  )}
                </div>
                <div className="min-w-0 space-y-1">
                    <Input id={`switch-destination-${slot}`} aria-label={`${label} 원본 주소`} className="min-w-0 w-full" type="url" inputMode="url" maxLength={2000}
                      value={value} onChange={event => editDestination(slot, event.target.value)} disabled={busy} placeholder="https://" />
                  {active && !value.trim() ? <p className="text-xs text-muted-foreground">다른 대상으로 전환한 후 주소를 비울 수 있습니다.</p>
                    : target && differsFromTarget ? <p className="break-all text-xs text-muted-foreground">저장된 주소 · {target}</p>
                    : link && !target ? <p className="text-xs text-muted-foreground">주소를 저장하면 전환할 수 있습니다.</p> : null}
                </div>
                <div className={rowActions}>
                  <LinkActions label={`${label} 원본 주소`} value={value} />
                  <Button type="button" variant="outline" size="xs" aria-label={`${label} 주소 저장하기`}
                    disabled={!state || busy || invalid || temporary || (active && !value.trim()) || (!differsFromLocal && !differsFromTarget)}
                    onClick={() => void submit("save", slot)}>{action === `save-${slot}` ? <Loader2 className="animate-spin" /> : <Save />}저장하기</Button>
                  {link && <Button type="button" variant="outline" size="xs" aria-label={`${label}로 전환`}
                    disabled={active || busy || !target || dirty || (editing[slot] && differsFromTarget)} onClick={() => void submit("switch", slot)}>
                    {action === `switch-${slot}` ? <Loader2 className="animate-spin" /> : <ArrowRightLeft />}전환
                  </Button>}
                </div>
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
