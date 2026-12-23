import { applicantTimestamp } from "@/lib/free-students/model";
import {
  normalize,
  phone,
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
export function conversions(
  people: Person[],
  orders: Order[],
  jobs: Job[],
  events: Reaction[],
) {
  const ids = group(people, (p) => String(p.applicantId || p.customerId || ""));
  const emails = group(people, (p) => normalize(p.email));
  const phones = group(people, (p) => phone(p.phone));
  const deliveries = group(
    jobs.filter((j) => j.sent_at),
    (j) => j.email,
  );
  const byJob = group(events, (e) => e.job_id);
  const seen = new Set<string>();
  const rows = [];
  for (const order of orders) {
    if (
      seen.has(order.record_key) ||
      /입금대기|결제실패/.test(order.status.replace(/\s/g, ""))
    )
      continue;
    seen.add(order.record_key);
    const id = ids.get(order.applicant_id || order.customer_id || "");
    const email = emails.get(normalize(order.email)),
      tel = phones.get(phone(order.phone));
    const match = id ?? email ?? tel;
    const person =
      match?.length === 1 && (id || !email || !tel || tel.includes(match[0]))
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
    const proof =
      order.click_id ||
      [order.ad_media, order.inflow_type]
        .join(" ")
        .match(/(?:^|[?&\s])bizup_click_id=([\da-f-]{36})(?:$|[&#\s])/i)?.[1];
    const clicked = reactions.some((e) => e.kind === "click"),
      opened = reactions.some((e) => e.kind === "open");
    const tracked = reactions.some((e) => e.kind === "click" && e.id === proof);
    const gross = Number(order.payment_amount),
      net = Number(order.current_amount);
    const deduction = Math.max(0, Number(order.refund_amount), gross - net);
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
  return { ...totals, counts, buyers: buyers.size };
}
