import { applicantTimestamp } from "@/lib/free-students/model";
import { normalizeOrderStudentPhone } from "@/lib/course-orders/student-roster";
import { isExcludedVirtualAccountOrder } from "@/lib/course-orders/filter";
import {
  kst,
  normalize,
  validEmail,
  type Person,
  type Job,
  type Reaction,
} from "./model";
export type Order = {
  record_key: string;
  customer_id?: string;
  applicant_id?: string;
  email: string;
  phone: string;
  payment_amount: number;
  payment_method?: string;
  refund_amount: number;
  current_amount: number;
  status: string;
  payment_date: string;
  payment_completed_at: string;
  ad_media?: string;
  inflow_type?: string;
  click_id?: string;
};
export function group<T>(rows: T[], key: (row: T) => string) {
  const map = new Map<string, T[]>();
  for (const row of rows) {
    const k = key(row);
    if (!k) continue;
    if (!map.has(k)) map.set(k, []);
    map.get(k)!.push(row);
  }
  return map;
}
export function engagement(jobs: Job[], events: Reaction[]) {
  const sent = new Map(
    jobs.filter((j) => j.sent_at).map((j) => [j.id, j.email]),
  );
  const customers = new Set(sent.values()).size;
  function count(kind: string) {
    const rows = events.filter((e) => e.kind === kind && sent.has(e.job_id));
    const unique = new Set(rows.map((e) => sent.get(e.job_id))).size;
    return {
      total: rows.length,
      unique,
      rate: customers ? Math.round((unique / customers) * 10000) / 100 : 0,
    };
  }
  return { sent: sent.size, open: count("open"), click: count("click") };
}
export function deliveryState(job: Pick<Job, "status" | "sent_at" | "error">) {
  const {status, sent_at, error} = job;
  if (status === "cancelled" || status === "canceled" ||
      (status === "failed" && !sent_at && error?.includes("예약 취소"))) return "canceled";
  if (!sent_at && (status === "unsubscribed" ||
    (status === "failed" && (["bounced","complained","unsubscribed","광고 이메일 수신 동의 미확인"].includes(error ?? "") || error?.includes("발송 대상에서 제외"))))) return "excluded";
  return status;
}

export function emailSummary(jobs: Pick<Job, "id" | "email" | "status" | "sent_at" | "error">[], events: Reaction[]) {
  const totals = {sent:0, queued:0, sending:0, accepted:0, failed:0, canceled:0, excluded:0, opens:0, clicks:0};
  const recipients = new Map<string, string>();
  const unique = {delivered:new Set<string>(), bounced:new Set<string>(), complained:new Set<string>(),
    unsubscribed:new Set<string>(), open:new Set<string>(), click:new Set<string>()};
  for (const job of jobs) {
    const state = deliveryState(job);
    if (state === "domain_excluded") totals.excluded++;
    if (state === "failed" || state === "canceled" || state === "excluded" || state === "queued" || state === "sending") totals[state]++;
    if (!job.sent_at) continue;
    recipients.set(job.id, job.email);
    if (state === "accepted") totals.accepted++;
    if (state === "delivered" || state === "bounced" || state === "complained" || state === "unsubscribed") unique[state].add(job.id);
  }
  totals.sent = recipients.size;
  for (const {job_id,kind} of events) {
    if (!recipients.has(job_id)) continue;
    if (kind === "open") totals.opens++;
    if (kind === "click") totals.clicks++;
    if (Object.hasOwn(unique,kind)) unique[kind as keyof typeof unique].add(job_id);
  }
  const rate = (count:number) => totals.sent ? Math.round(count * 10000 / totals.sent) / 100 : null;
  const domains = new Map<string, number>();
  for (const id of unique.bounced) {
    const domain = recipients.get(id)?.trim().toLowerCase().match(/^[^@\s]+@([^@\s]+)$/)?.[1];
    if (domain) domains.set(domain, (domains.get(domain) ?? 0) + 1);
  }
  const bounceDomains = [...domains]
    .sort(([a, x], [b, y]) => y - x || a.localeCompare(b, "en"))
    .slice(0, 5);
  return {...totals, bounceDomains, delivered:unique.delivered.size, bounced:unique.bounced.size, complained:unique.complained.size,
    unsubscribed:unique.unsubscribed.size, openRate:rate(unique.open.size), clickRate:rate(unique.click.size),
    bounceRate:rate(unique.bounced.size), deliveryRate:rate(unique.delivered.size)};
}

export function sendKey(job: Job) {
  return JSON.stringify([
    job.campaign_id,
    kst(job.due || job.sent_at).slice(0, 10),
    job.content_title,
  ]);
}

export function deliveryRates(jobs: Job[], events: Reaction[]) {
  const sent = new Set(jobs.filter((j) => j.sent_at).map((j) => j.id));
  const rate = (kind: string) => {
    const reacted = new Set(
      events
        .filter((e) => e.kind === kind && sent.has(e.job_id))
        .map((e) => e.job_id),
    );
    return sent.size
      ? Math.round((reacted.size / sent.size) * 10000) / 100
      : null;
  };
  return { open: rate("open"), click: rate("click"), sent: sent.size };
}

export function conversions(
  people: Person[],
  orders: Order[],
  jobs: Job[],
  events: Reaction[],
) {
  const applicants = group(people, (p) => String(p.applicantId || ""));
  const customers = group(people, (p) => String(p.customerId || ""));
  const emails = group(people, (p) =>
    validEmail(normalize(p.email)) ? normalize(p.email) : "",
  );
  const phones = group(people, (p) =>
    normalizeOrderStudentPhone(String(p.phone ?? "")),
  );
  const deliveries = group(
    jobs.filter((j) => j.sent_at),
    (j) => j.email,
  );
  const byJob = group(events, (e) => e.job_id);
  const byId = new Map(jobs.map((j) => [j.id, j]));
  const performance = new Map<
    string,
    { open: number; click: number; readers: Set<string>; clickers: Set<string> }
  >();
  const seen = new Set<string>();
  const rows = [];
  let hasTrackingData = false;
  for (const order of orders) {
    const statuses = order.status
      .normalize("NFKC")
      .replace(/\s/g, "")
      .split("/");
    if (
      seen.has(order.record_key) ||
      statuses.every((status) =>
        ["입금대기", "입급대기", "결제실패"].includes(status),
      ) ||
      isExcludedVirtualAccountOrder({
        status: order.status,
        paymentMethod: order.payment_method ?? "",
        refundAmount: Number(order.refund_amount),
      })
    )
      continue;
    seen.add(order.record_key);
    const applicant = applicants.get(order.applicant_id || "");
    const customer = customers.get(order.customer_id || "");
    const id = applicant ?? customer;
    const email = emails.get(normalize(order.email)),
      tel = phones.get(normalizeOrderStudentPhone(order.phone || ""));
    const match = id ?? email ?? tel;
    const conflict =
      (applicant && customer && !customer.includes(applicant[0])) ||
      (!id &&
        ((order.email || "").includes(" / ") ||
          (order.phone || "").includes(" / ")));
    const person =
      !conflict &&
      match?.length === 1 &&
      (id || !email || !tel || tel.includes(match[0]))
        ? match[0]
        : null;
    const address = normalize(person?.email);
    const time =
      applicantTimestamp(
        order.payment_completed_at ||
          (order.payment_date ? order.payment_date + "T00:00:00" : ""),
      ) ?? 0;
    const sent =
      person && emails.get(address)?.length === 1
        ? (deliveries.get(address) || []).filter(
            (j) => Date.parse(j.sent_at!) < time,
          )
        : [];
    const reactions = sent.flatMap((j) =>
      (byJob.get(j.id) || []).filter(
        (e) =>
          Date.parse(e.occurred_at) < time &&
          Date.parse(e.occurred_at) >= Date.parse(j.sent_at!),
      ),
    );
    const proofs = new Set(
      Array.from(
        [order.ad_media, order.inflow_type]
          .join(" ")
          .matchAll(/(?:^|[?&\s])bizup_click_id=([\da-f-]{36})(?=$|[&#\s])/gi),
        (m) => m[1].toLowerCase(),
      ),
    );
    if (order.click_id) proofs.add(order.click_id.toLowerCase());
    if (proofs.size) hasTrackingData = true;
    const clicked = reactions.some((e) => e.kind === "click"),
      opened = reactions.some((e) => e.kind === "open");
    const tracked =
      proofs.size === 1 &&
      reactions.some((e) => e.kind === "click" && proofs.has(e.id));
    const gross = Number(order.payment_amount),
      net = Number(order.current_amount);
    const deduction = Math.max(0, Number(order.refund_amount), gross - net);
    if (net > 0) {
      // Count each order once per send and reaction type, even for repeated clicks.
      for (const kind of ["open", "click"] as const) {
        const keys = new Set(
          reactions
            .filter((e) => e.kind === kind)
            .map((e) => sendKey(byId.get(e.job_id)!)),
        );
        for (const key of keys) {
          const item = performance.get(key) ?? {
            open: 0,
            click: 0,
            readers: new Set<string>(),
            clickers: new Set<string>(),
          };
          item[kind] += net;
          (kind === "open" ? item.readers : item.clickers).add(address);
          performance.set(key, item);
        }
      }
    }
    const cancel = /취소/.test(order.status);
    rows.push({
      person,
      gross,
      net,
      cancel: cancel ? deduction : 0,
      refund: cancel ? 0 : deduction,
      after: !!sent.length,
      clicked,
      opened,
      tracked,
      silent: !!sent.length && !clicked && !opened,
    });
  }
  const totals = {
    gross: 0,
    cancel: 0,
    refund: 0,
    net: 0,
    after: 0,
    clicked: 0,
    opened: 0,
    tracked: 0,
    silent: 0,
    unmatched: 0,
  };
  const buyers = new Set<Person>();
  const counts = { after: 0, clicked: 0, opened: 0, tracked: 0, silent: 0 };
  for (const row of rows) {
    if (!row.person) totals.unmatched++;
    else if (row.net > 0) buyers.add(row.person);
    for (const k of ["gross", "net", "cancel", "refund"] as const)
      totals[k] += row[k];
    for (const k of [
      "after",
      "clicked",
      "opened",
      "tracked",
      "silent",
    ] as const)
      if (row[k]) {
        totals[k] += row.net;
        counts[k]++;
      }
  }
  return {
    ...totals,
    counts,
    buyers: buyers.size,
    buyerEmails: [
      ...new Set([...buyers].map((p) => normalize(p.email)).filter(Boolean)),
    ],
    bySend: Object.fromEntries(
      [...performance].map(([key, value]) => [
        key,
        {
          open: value.open,
          click: value.click,
          readers: value.readers.size,
          clickers: value.clickers.size,
        },
      ]),
    ),
    hasTrackingData,
    hasOrders: orders.length > 0,
  };
}
