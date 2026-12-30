import { useMemo, useState } from "react";
import { engagement, group, sendKey } from "@/lib/email-nurturing/analytics";
import type { Dashboard } from "@/lib/email-nurturing/dashboard";
import { kst, type Content } from "@/lib/email-nurturing/model";
import { Rows } from "./rows";

export type ComposeFor = (emails: string[], content?: Content) => void;
const n = (x: number) => x.toLocaleString("ko-KR");
const filters = ["전체", "미열람", "열람 후 미클릭", "클릭 후 미결제"] as const;

export function SendPerformance({
  d,
  compose,
}: {
  d: Dashboard;
  compose: ComposeFor;
}) {
  const [selected, select] = useState("");
  const [filter, setFilter] = useState<number>(0);
  const reports = useMemo(() => {
    const byJob = group(d.events, (e) => e.job_id);
    const campaigns = new Map(d.campaigns.map((c) => [c.id, c]));
    return [
      ...group(
        d.jobs.filter((j) => j.sent_at),
        sendKey,
      ),
    ]
      .map(([key, jobs]) => {
        const events = jobs.flatMap((j) => byJob.get(j.id) ?? []);
        const stats = engagement(jobs, events);
        const campaign = campaigns.get(jobs[0].campaign_id);
        const latest = jobs.reduce(
          (last, j) => (j.sent_at! > last ? j.sent_at! : last),
          "",
        );
        return {
          key,
          jobs,
          events,
          stats,
          latest,
          content:
            campaign?.content.subject === jobs[0].content_title &&
            campaign.step !== "welcome"
              ? campaign.content
              : undefined,
          kind: campaign?.step === "welcome_nurture" ? "웰컴" : campaign?.step.startsWith("manual:") ? "수동" : "자동",
          title: jobs[0].content_title || jobs[0].sent_subject || "제목 없음",
        };
      })
      .sort((a, b) => b.latest.localeCompare(a.latest));
  }, [d]);
  const active = reports.find((r) => r.key === selected);
  const people = useMemo(
    () => new Map(d.people.map((p) => [p.email, p])),
    [d.people],
  );
  const buyers = useMemo(() => new Set(d.sales.buyerEmails), [d.sales]);
  const detail = useMemo(() => {
    if (!active) return [];
    const events = group(active.events, (e) => e.job_id);
    return active.jobs.map((j) => {
      const reactions = events.get(j.id) ?? [];
      const opens = reactions.filter((e) => e.kind === "open").length;
      const clicks = reactions.filter((e) => e.kind === "click").length;
      const person = people.get(j.email);
      const paid = buyers.has(j.email);
      return {
        email: j.email,
        person,
        opens,
        clicks,
        paid,
        segment: clicks ? (paid ? 0 : 3) : opens ? 2 : 1,
      };
    });
  }, [active, people, buyers]);
  const shown = detail.filter((row) => !filter || row.segment === filter);
  const targets = shown
    .filter((row) => row.person?.eligible)
    .map((row) => row.email);
  const sales = active && d.sales.bySend?.[active.key];
  return (
    <section>
      <h2>발송 건별 성과</h2>
      <Rows
        rows={reports.length}
        heads={[
          "발송일 (KST)",
          "방식",
          "콘텐츠",
          "발송",
          "열람 인원",
          "열람률",
          "클릭 인원",
          "클릭률",
        ]}
        render={(i) => {
          const r = reports[i],
            { sent, open, click } = r.stats;
          return (
            <>
              <td className="whitespace-nowrap">{kst(r.latest)}</td>
              <td>{r.kind}</td>
              <td>
                <button
                  className="text-left"
                  aria-expanded={active === r}
                  onClick={() => {
                    select(active === r ? "" : r.key);
                    setFilter(0);
                    if (active !== r)
                      requestAnimationFrame(() =>
                        document
                          .getElementById("send-detail")
                          ?.scrollIntoView({ block: "nearest" }),
                      );
                  }}
                >
                  {r.title}
                </button>
              </td>
              <td>{n(sent)}건</td>
              <td>{n(open.unique)}명</td>
              <td>{open.rate}%</td>
              <td>{n(click.unique)}명</td>
              <td>{click.rate}%</td>
            </>
          );
        }}
      />
      {active && (
        <div
          id="send-detail"
          className="grid min-w-0 gap-4 rounded-xl border p-4"
        >
          <div className="flex items-center justify-between gap-3">
            <h3 className="font-semibold">
              {kst(active.latest)} · {active.title}
            </h3>
            <button onClick={() => select("")}>닫기</button>
          </div>
          <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {Object.entries({
              "열람 추정":
                n(active.stats.open.total) +
                "회 · " +
                n(active.stats.open.unique) +
                "명",
              클릭:
                n(active.stats.click.total) +
                "회 · " +
                n(active.stats.click.unique) +
                "명",
              "열람 후 결제": d.sales.hasOrders
                ? n(sales?.readers ?? 0) + "명 · " + n(sales?.open ?? 0) + "원"
                : "주문 미확인",
              "클릭 후 결제": d.sales.hasOrders
                ? n(sales?.clickers ?? 0) +
                  "명 · " +
                  n(sales?.click ?? 0) +
                  "원"
                : "주문 미확인",
            }).map(([title, value]) => (
              <div className="rounded-lg bg-muted p-3" key={title}>
                <dt>{title}</dt>
                <dd className="mt-1 font-semibold tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
          <p>
            반응 이후의 순결제 기준으로, 한 주문이 여러 발송에 포함될 수
            있습니다.
          </p>
          <div>
            <h3 className="font-semibold">링크별 클릭</h3>
            {[
              ...group(
                active.events.filter((e) => e.kind === "click"),
                (e) => e.link || "링크 미확인",
              ),
            ].map(([url, events]) => (
              <div
                className="flex justify-between gap-3 border-b py-2"
                key={url}
              >
                <span className="break-all">{url}</span>
                <b className="shrink-0">{n(events.length)}회</b>
              </div>
            ))}
            {!active.stats.click.total && <p>클릭 이력이 없습니다.</p>}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {filters.map((label, i) => (
              <button
                key={label}
                disabled={i === 3 && !d.sales.hasOrders}
                aria-pressed={filter === i}
                onClick={() => setFilter(i)}
              >
                {label}{" "}
                {i === 3 && !d.sales.hasOrders
                  ? "(주문 미확인)"
                  : n(
                      i
                        ? detail.filter((row) => row.segment === i).length
                        : detail.length,
                    ) + "명"}
              </button>
            ))}
            <button
              className="ml-auto"
              disabled={!targets.length}
              onClick={() => compose(targets, active.content)}
            >
              발송 가능 {n(targets.length)}명에게 다시 쓰기
            </button>
          </div>
          <p>
            미열람은 열람과 클릭 기록이 모두 없는 경우입니다. 미결제는 이 강의의
            ERP 순결제 내역과 매칭되지 않은 경우입니다.
          </p>
          <Rows
            rows={shown.length}
            heads={["이름", "이메일", "열람 추정", "클릭", "결제", "재발송"]}
            render={(i) => {
              const r = shown[i];
              return (
                <>
                  <td>{r.person?.username || "—"}</td>
                  <td>{r.email}</td>
                  <td>{n(r.opens)}회</td>
                  <td>{n(r.clicks)}회</td>
                  <td>
                    {!d.sales.hasOrders ? "미확인" : r.paid ? "결제" : "미매칭"}
                  </td>
                  <td>
                    {r.person?.eligible
                      ? "가능"
                      : r.person?.reason || "명단 제외"}
                  </td>
                </>
              );
            }}
          />
        </div>
      )}
    </section>
  );
}
