"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { ChevronRight, ImageIcon, Play, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import {
  empty,
  labels,
  report,
  shift,
  unit,
  type Metrics,
  type Platform,
  type Snapshot,
} from "@/lib/ad-dashboard/model";

const number = (v: number | null, suffix = "") =>
  v === null
    ? "—"
    : v.toLocaleString("ko-KR", { maximumFractionDigits: 0 }) + suffix;
const won = (v: number | null) => number(v, "원");
const count = (v: number | null) => number(v, "건");
const platforms: Platform[] = ["google", "meta"];
const periods = [
  "오늘",
  "어제",
  "최근 7일",
  "최근 30일",
  "이번 달",
  "직접 선택",
];
function dates(p: string) {
  const today = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Seoul",
  }).format(new Date());
  const end = ["오늘", "이번 달"].includes(p) ? today : shift(today, -1);
  const start =
    p === "이번 달"
      ? today.slice(0, 7) + "-01"
      : shift(end, p === "최근 7일" ? -6 : p === "최근 30일" ? -29 : 0);
  return { start, end };
}
const field = "h-9 rounded-md border bg-background px-2 text-sm";
function Change({ now, prior }: { now: number | null; prior: number | null }) {
  if (now === null || !prior)
    return <small className="text-muted-foreground">직전 기간 대비 —</small>;
  const value = ((now - prior) / prior) * 100;
  return (
    <small className="text-muted-foreground">
      직전 기간 대비 {value > 0 ? "+" : ""}
      {value.toLocaleString("ko-KR", { maximumFractionDigits: 1 })}%
    </small>
  );
}
function Stat({
  title,
  value,
  children,
}: {
  title: string;
  value: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border bg-card px-4 py-3">
      <div className="text-sm text-muted-foreground">{title}</div>
      <strong className="block py-1 text-xl tabular-nums">{value}</strong>
      {children}
    </div>
  );
}
const metricTitles = ["광고비", "DB 수", "DB당 단가", "노출 수", "클릭 수", "클릭률", "클릭당 비용"];
function metricValues(m: Metrics) {
  return [
    won(m.cost),
    count(m.db),
    won(unit(m.cost, m.db)),
    number(m.impressions),
    number(m.clicks),
    m.impressions ? ((100 * m.clicks) / m.impressions).toFixed(2) + "%" : "—",
    won(unit(m.cost, m.clicks)),
  ];
}
function Cells({ m }: { m: Metrics }) {
  return metricValues(m).map((v, i) => (
    <td
      key={i}
      className={
        "whitespace-nowrap px-3 py-3 text-right tabular-nums " +
        (i === 1 && m.db === 0 && m.cost > 0
          ? "font-semibold text-amber-700"
          : "")
      }
    >
      {v}
    </td>
  ));
}
function preview(url: string, image: string) {
  if (!url) return null;
  const u = new URL(url);
  if (u.hostname === "drive.google.com") {
    const id =
      u.pathname.match(/\/d\/([\w-]+)/)?.[1] ?? u.searchParams.get("id");
    if (id && /^[\w-]+$/.test(id))
      return {
        src: "https://drive.google.com/file/d/" + id + "/preview",
        image: false,
      };
  }
  if (["www.youtube.com", "youtube.com", "youtu.be"].includes(u.hostname)) {
    const id = u.searchParams.get("v") ?? u.pathname.split("/").pop();
    if (id && /^[\w-]{11}$/.test(id))
      return { src: "https://www.youtube.com/embed/" + id, image: false };
  }
  if (
    u.hostname === "www.instagram.com" &&
    /^\/(p|reel)\/[\w-]+\/?$/.test(u.pathname)
  )
    return {
      src: u.origin + u.pathname.replace(/\/$/, "") + "/embed/",
      image: false,
    };
  if (image === url || /\.(png|jpe?g|webp)$/i.test(u.pathname))
    return { src: url, image: true };
  return null;
}
function creativeThumbnail(ad: Snapshot["ads"][number]) {
  if (ad.image) return ad.image;
  const player = preview(ad.url, "");
  if (player?.image) return player.src;
  if (player?.src.startsWith("https://www.youtube.com/embed/"))
    return `https://i.ytimg.com/vi/${player.src.split("/").pop()}/hqdefault.jpg`;
  const driveId = player?.src.match(/drive\.google\.com\/file\/d\/([\w-]+)/)?.[1];
  return driveId ? `https://drive.google.com/thumbnail?sz=w960&id=${driveId}` : "";
}
function CreativePreview({ ad }: { ad: Snapshot["ads"][number] }) {
  const [playing, setPlaying] = useState(false);
  const player = preview(ad.url, ad.image);
  const video = player && !player.image ? player.src : "";
  const thumbnail = creativeThumbnail(ad).replace("drive.google.com/thumbnail?sz=w256", "drive.google.com/thumbnail?sz=w960");
  const poster = player?.image ? player.src : thumbnail || (
    video.startsWith("https://www.youtube.com/embed/") ? `https://i.ytimg.com/vi/${video.split("/").pop()}/hqdefault.jpg` : ""
  );
  return <>
    <div className="grid min-h-48 shrink-0 place-items-center overflow-hidden rounded-lg bg-muted">
      {playing && video ? (
        <iframe title={ad.name} src={video + "?autoplay=1"} allow="autoplay; fullscreen" allowFullScreen className="aspect-video w-full" />
      ) : poster ? (
        <Image unoptimized width={960} height={540} src={poster} alt={ad.name} className="max-h-[55dvh] w-full object-contain" />
      ) : <p>미리보기를 제공하지 않는 소재입니다.</p>}
    </div>
    <div className="flex flex-wrap items-center gap-4">
      {video && <Button type="button" variant="outline" onClick={() => setPlaying(!playing)}>
        {playing ? "영상 닫기" : <><Play />영상 재생</>}
      </Button>}
      {ad.url && <a href={ad.url} target="_blank" rel="noopener noreferrer" className="text-sm underline">원본 링크 열기</a>}
    </div>
  </>;
}
function Trends({
  daily,
  start,
  end,
  media,
  latest,
}: {
  daily: Map<string, Metrics>;
  start: string;
  end: string;
  media: string;
  latest: Snapshot["latest"];
}) {
  const channels = platforms.filter((p) => !media || media === p);
  const allDates = Array.from(
    new Set(
      [...daily.keys()].map((k) => k.slice(k.startsWith("meta") ? 4 : 6)),
    ),
  ).sort();
  const dayCount =
    Math.round((Date.parse(end) - Date.parse(start)) / 86400000) + 1;
  const days =
    dayCount <= 366
      ? Array.from({ length: dayCount }, (_, i) => shift(start, i))
      : allDates;
  const totals = [...daily.values()];
  const maxCost = totals.reduce((m, v) => Math.max(m, v.cost), 1),
    maxDb = totals.reduce((m, v) => Math.max(m, v.db), 1);
  return (
    <section>
      <h2 className="mb-3 text-lg font-semibold">일별 추이</h2>
      <div className="grid gap-3 lg:grid-cols-2">
        {channels.map((p) => (
          <div key={p} className="min-w-0 rounded-xl border p-4">
            <h3 className="font-semibold">{labels[p]}</h3>
            <div className="my-2 flex flex-wrap justify-between gap-1 text-xs text-muted-foreground">
              <span className="text-blue-700">■ 광고비 · {won(maxCost)}</span>
              <span className="text-teal-700">● DB · {count(maxDb)}</span>
            </div>
            <svg
              viewBox="0 0 500 100"
              role="img"
              aria-label={labels[p] + " 일별 광고비와 DB 수"}
              className="h-32 w-full"
              preserveAspectRatio="none"
            >
              {[10, 50, 90].map((y) => (
                <line
                  key={y}
                  x1="0"
                  x2="500"
                  y1={y}
                  y2={y}
                  stroke="currentColor"
                  opacity=".12"
                />
              ))}
              {days.map((d, i) => {
                const v = daily.get(p + d) ?? empty(),
                  step = 500 / days.length,
                  x = (i + 0.5) * step,
                  h = (v.cost / maxCost) * 80;
                if (!latest[p] || d > latest[p]!) return null;
                return (
                  <g key={d}>
                    <title>
                      {d} · {won(v.cost)} · {count(v.db)}
                    </title>
                    <rect
                      x={x - step * 0.32}
                      y={90 - h}
                      width={step * 0.64}
                      height={h}
                      fill="#5282dd"
                    />
                    <circle
                      cx={x}
                      cy={90 - (v.db / maxDb) * 80}
                      r={Math.min(3, step / 3)}
                      fill="#00897b"
                    />
                  </g>
                );
              })}
            </svg>
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>{start}</span>
              <span>{end}</span>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              마지막 실적일 {latest[p] ?? "—"}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}
export function AdDashboard() {
  const [data, setData] = useState<Snapshot | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(true);
  const [period, setPeriod] = useState("최근 7일"),
    [range, setRange] = useState(() => dates("최근 7일"));
  const [course, setCourse] = useState(""),
    [media, setMedia] = useState(""),
    [status, setStatus] = useState("");
  const [open, setOpen] = useState<string[]>([]),
    [selected, select] = useState<{ key: string; ad: number } | null>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  async function refresh(signal?: AbortSignal) {
    try {
      const res = await fetch("/api/ad-dashboard", {
        cache: "no-store",
        signal,
      });
      const result = await res.json();
      if (!res.ok)
        throw new Error(result.message ?? "광고 데이터를 불러오지 못했습니다.");
      if (signal?.aborted) return;
      setData(result);
      setError("");
      if (!signal) toast("광고 데이터를 새로 불러왔습니다.");
    } catch (e) {
      if (signal?.aborted) return;
      const msg =
        e instanceof Error ? e.message : "광고 데이터를 불러오지 못했습니다.";
      setError(msg);
      if (!signal) toast(msg, { tone: "error" });
    } finally {
      if (!signal?.aborted) setBusy(false);
    }
  }
  useEffect(() => {
    const controller = new AbortController();
    queueMicrotask(() => {
      if (!controller.signal.aborted) void refresh(controller.signal);
    });
    return () => controller.abort();
  }, []);
  const valid = range.start && range.end && range.start <= range.end;
  const view =
    data && valid
      ? report(data, range.start, range.end, course, media, status)
      : null;
  const campaign = view?.campaigns.find((c) => c.key === selected?.key);
  const index = campaign?.ads.findIndex(([id]) => id === selected?.ad) ?? -1;
  const item = campaign?.ads[index],
    ad = item && data?.ads[item[0]];
  const courseDays = (data?.outcomes[course] ?? []).filter(
    (d) => d.date >= range.start && d.date <= range.end,
  );
  const observedLanding = courseDays
    .flatMap((d) =>
      media === "google"
        ? [d.google]
        : media === "meta"
          ? [d.meta]
          : [d.google, d.meta],
    )
    .filter((v) => v !== null);
  const landing = observedLanding.length
    ? observedLanding.reduce((sum, v) => sum + v, 0)
    : null;
  const chatDays = courseDays.filter((d) => d.chat !== null),
    chat = chatDays.length ? chatDays.reduce((s, d) => s + d.chat!, 0) : null;
  const courseCost =
    course && view && data
      ? report(data, range.start, range.end, course, media, "").total.cost
      : 0;
  return (
    <main className="mx-auto max-w-[1900px] space-y-6 p-4 sm:p-7">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">광고대시보드</h1>
        <Button
          variant="outline"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void refresh();
          }}
        >
          <RefreshCw className={busy ? "animate-spin" : ""} />
          {busy ? "불러오는 중" : "새로고침"}
        </Button>
      </header>
      <div className="flex flex-wrap items-end gap-3">
        {[
          {
            label: "기간",
            value: period,
            options: periods.map((p) => [p, p]),
            change: (s: string) => {
              setPeriod(s);
              if (s !== "직접 선택") setRange(dates(s));
            },
          },
          {
            label: "강의",
            value: course,
            options: [
              ["", "전체 강의"],
              ...(data?.courses ?? []).map((c) => [c.sheet, c.label]),
            ],
            change: setCourse,
          },
          {
            label: "매체",
            value: media,
            options: [
              ["", "전체 매체"],
              ...platforms.map((p) => [p, labels[p]]),
            ],
            change: setMedia,
          },
          {
            label: "집행 상태",
            value: status,
            options: [
              ["", "전체 상태"],
              ["active", "집행 중"],
              ["paused", "중지"],
              ["unknown", "상태 미확인"],
            ],
            change: setStatus,
          },
        ].map((f) => (
          <label
            key={f.label}
            className="grid gap-1 text-xs text-muted-foreground"
          >
            {f.label}
            <select
                aria-label={f.label}
              className={field + " max-w-72 text-foreground"}
              value={f.value}
              onChange={(e) => f.change(e.target.value)}
            >
              {f.options.map(([v, label]) => (
                <option key={v} value={v}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        ))}
        {period === "직접 선택" ? (
          (["start", "end"] as const).map((k, i) => (
            <label key={k} className="grid gap-1 text-xs">
              {i ? "종료일" : "시작일"}
              <input
                className={field}
                type="date"
                value={range[k]}
                onChange={(e) => setRange({ ...range, [k]: e.target.value })}
              />
            </label>
          ))
        ) : (
          <span className="pb-2 text-xs text-muted-foreground">
            {range.start} ~ {range.end}
          </span>
        )}
      </div>
      {!valid && <p role="alert">시작일과 종료일을 확인해 주세요.</p>}
      {error && (
        <p role="alert" className="text-destructive">
          {error} · 새로고침으로 다시 시도해 주세요.
        </p>
      )}
      {view && data && (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Stat title="총광고비" value={won(view.total.cost)}>
              <Change now={view.total.cost} prior={view.prior.cost} />
            </Stat>
            <Stat title="광고접수 DB" value={count(view.total.db)}>
              <Change now={view.total.db} prior={view.prior.db} />
            </Stat>
            <Stat
              title="평균 DB당 단가"
              value={won(unit(view.total.cost, view.total.db))}
            >
              <Change
                now={unit(view.total.cost, view.total.db)}
                prior={unit(view.prior.cost, view.prior.db)}
              />
            </Stat>
            {course && (
              <>
                <Stat
                  title="실제 랜딩 신청 · 강의 전체 기준"
                  value={count(landing)}
                />
                <Stat
                  title="신청당 광고비 · 강의 전체 기준"
                  value={won(unit(courseCost, landing ?? 0))}
                />
                {!media && (
                  <>
                    <Stat
                      title="톡방 순증 · 강의 전체 기준"
                      value={number(chat, "명")}
                    />
                    <Stat
                      title="순증 1명당 광고비 · 강의 전체 기준"
                      value={won(unit(courseCost, chat ?? 0))}
                    />
                  </>
                )}
              </>
            )}
          </div>
          <Trends
            daily={view.daily}
            {...range}
            media={media}
            latest={data.latest}
          />
          <section>
            <h2 className="mb-3 text-lg font-semibold">
              캠페인{" "}
              <span className="text-muted-foreground">
                {number(view.campaigns.length)}
              </span>
            </h2>
            <div className="overflow-x-auto rounded-xl border">
              <table className="w-full text-sm">
                <thead className="bg-muted/50">
                  <tr>
                    {[
                      "캠페인 / 소재",
                      "매체",
                      "집행 상태",
                      "광고비",
                      "광고접수 DB",
                      "DB당 단가",
                      "노출 수",
                      "클릭 수",
                      "클릭률",
                      "클릭당 비용",
                    ].map((h, i) => (
                      <th
                        className={
                          "whitespace-nowrap px-3 py-3 " +
                          (i < 3 ? "text-left" : "text-right")
                        }
                        key={h}
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {view.campaigns.map((c) => (
                    <Fragment key={c.key}>
                      <tr className="border-t">
                        <td className="min-w-60 px-3">
                          <button
                            className="flex items-center gap-2 text-left font-medium"
                            aria-expanded={open.includes(c.key)}
                            onClick={() =>
                              setOpen((o) =>
                                o.includes(c.key)
                                  ? o.filter((k) => k !== c.key)
                                  : [...o, c.key],
                              )
                            }
                          >
                            <ChevronRight
                              className={
                                "size-4 shrink-0 " +
                                (open.includes(c.key) ? "rotate-90" : "")
                              }
                            />
                            {c.name}
                          </button>
                        </td>
                        <td className="px-3">{labels[c.platform]}</td>
                        <td className="whitespace-nowrap px-3">
                          {labels[c.status]}
                        </td>
                        <Cells m={c.metrics} />
                      </tr>
                      {open.includes(c.key) &&
                        c.ads.map(([id, m]) => {
                          const a = data.ads[id];
                          const thumbnail = creativeThumbnail(a);
                          return (
                            <tr key={id} className="border-t bg-muted/20">
                              <td colSpan={3} className="py-2 pl-8 pr-3">
                                <button
                                  type="button"
                                  aria-label={a.name + " 소재 영상과 성과 보기"}
                                  aria-haspopup="dialog"
                                  className="flex items-center gap-3 text-left"
                                  onClick={(e) => {
                                    trigger.current = e.currentTarget;
                                    select({ key: c.key, ad: id });
                                  }}
                                >
                                  {thumbnail ? (
                                    <Image
                                      unoptimized
                                      width={96}
                                      height={54}
                                      src={thumbnail}
                                      alt=""
                                      loading="lazy"
                                      className="h-[54px] w-24 shrink-0 rounded object-contain bg-black"
                                    />
                                  ) : (
                                    <ImageIcon className="h-9 w-14 rounded bg-muted p-2 text-muted-foreground" />
                                  )}
                                  {a.name}
                                </button>
                              </td>
                              <Cells m={m} />
                            </tr>
                          );
                        })}
                    </Fragment>
                  ))}
                </tbody>
              </table>
              {!view.campaigns.length && (
                <p className="p-8 text-center text-sm text-muted-foreground">
                  선택한 조건에 해당하는 캠페인이 없습니다. 기간이나 집행 상태를
                  변경해 보세요.
                </p>
              )}
            </div>
          </section>
        </>
      )}
      <Dialog
        open={Boolean(ad)}
        onOpenChange={(o) => {
          if (!o) select(null);
        }}
      >
        <DialogContent
          aria-describedby={undefined}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            trigger.current?.focus();
          }}
          className="inset-y-0 right-0 left-auto flex h-dvh max-w-full translate-x-0 translate-y-0 flex-col overflow-y-auto rounded-none p-4 sm:max-w-4xl sm:p-6"
        >
          <DialogTitle className="pr-9">{ad?.name}</DialogTitle>
          {ad && item && campaign && (
            <>
              <CreativePreview key={item[0]} ad={ad} />
              <div className="text-xs text-muted-foreground">
                {range.start} ~ {range.end}
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                {metricValues(item[1]).map((value, i) => (
                  <Stat key={metricTitles[i]} title={metricTitles[i]} value={value} />
                ))}
              </div>
              <div className="flex items-center justify-between">
                <Button
                  variant="outline"
                  disabled={index === 0}
                  onClick={() =>
                    select({
                      key: campaign.key,
                      ad: campaign.ads[index - 1][0],
                    })
                  }
                >
                  이전
                </Button>
                {number(index + 1)} / {number(campaign.ads.length)}
                <Button
                  variant="outline"
                  disabled={index === campaign.ads.length - 1}
                  onClick={() =>
                    select({
                      key: campaign.key,
                      ad: campaign.ads[index + 1][0],
                    })
                  }
                >
                  다음
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </main>
  );
}
