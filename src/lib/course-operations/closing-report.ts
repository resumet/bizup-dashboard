import { organicMedium } from "@/lib/course-landing-utms/media";
import { summarizeApplicants } from "@/lib/free-students/summary";
import { summarizeDailyChannels } from "./closing-report-daily";
import type { RosterSnapshot } from "@/lib/course-orders/reconcile-roster";
import { formatApplicantDateTime, type Applicant } from "@/lib/free-students/model";
import { applicantEmailKey, applicantPhoneKey } from "@/lib/free-students/unpaid";
import type { YoutubeChannelCosts } from "@/lib/instructors/youtube-attribution";
import { buildClosingPayerIndex } from "./closing-report-payers";

type Application = Pick<Applicant, "phone" | "email" | "appliedAt" | "inflowPath" | "mediaChannel">;
export type ClosingDayPayer = { name: string; phone: string; amount: number; utm: string };

export type ClosingYoutubeContext = {
  resolveChannel: (source: string, medium: string) => string | null;
  costs: ReadonlyMap<string, YoutubeChannelCosts>;
  unmatchedFees: number;
};

export type ClosingYoutubeRow = YoutubeChannelCosts & {
  name: string;
  applicants: number;
  payers: number;
  conversionPercent: number | null;
  revenue: number;
  spend: number | null;
  revenueToSpendPercent: number | null;
};

function rememberUniqueOwner(owners: Map<string, string | null>, contact: string, owner: string) {
  const previous = owners.get(contact);
  owners.set(contact, previous === undefined || previous === owner ? owner : null);
}

export function summarizeClosingReport(applicants: readonly Application[], payments: RosterSnapshot, youtube: ClosingYoutubeContext | null, adStart?: string, liveDay: string | null = null) {
  const payers = buildClosingPayerIndex(payments);
  const phoneOwnerByEmail = new Map<string, string | null>();
  const records = applicants.map(row => {
    const phone = applicantPhoneKey(row.phone);
    const email = applicantEmailKey(row.email);
    const phoneOwner = phone ? payers.resolve(phone, null) ?? phone : null;
    if (email && phoneOwner) rememberUniqueOwner(phoneOwnerByEmail, email, phoneOwner);
    return { row, phoneOwner, email };
  });

  // An email match on one application also identifies earlier applications under the same phone.
  const payerByPhone = new Map<string, string | null>();
  for (const { phoneOwner, email } of records) {
    if (!phoneOwner || !email || phoneOwnerByEmail.get(email) === null) continue;
    const payer = payers.resolve(null, email);
    if (payer) rememberUniqueOwner(payerByPhone, phoneOwner, payer);
  }
  const days = new Map<string, number>();
  const personByRow: string[] = [];
  const firstApplications = new Map<string, { date: string; row: Application; payer: string | null }>();
  for (const [index, { row, phoneOwner, email }] of records.entries()) {
    const date = formatApplicantDateTime(row.appliedAt);

    // A shared address in the free roster cannot tie a different applicant to a payer.
    const emailOwner = phoneOwnerByEmail.get(email);
    const owner = phoneOwner ?? emailOwner;
    const payer = owner ? payers.resolve(owner, null) ?? payerByPhone.get(owner) ?? null
      : emailOwner === null ? null : payers.resolve(null, email);
    const person = payer || owner || email || `row:${index}`;
    personByRow.push(person);
    const previous = firstApplications.get(person);
    if (!previous || (date && (!previous.date || date < previous.date))) {
      firstApplications.set(person, { date, row, payer });
    }
  }

  const excludedPeople = new Set<string>();
  const excludedPayers = new Set<string>();
  const excludedDetails: { day: string; name: string; amount: number }[] = [];
  for (const [person, { date, payer }] of firstApplications) {
    const day = date.slice(0, 10);
    if (!adStart || !day || day >= adStart) continue;
    excludedPeople.add(person);
    if (payer) {
      excludedPayers.add(payer);
      excludedDetails.push({ day, name: payers.profiles.get(payer)?.name || "이름 미기재", amount: payers.revenueByPayer.get(payer) ?? 0 });
    }
  }
  const includedRows = applicants.filter((_, index) => !excludedPeople.has(personByRow[index]));
  for (const row of includedRows) {
    const day = formatApplicantDateTime(row.appliedAt).slice(0, 10);
    if (day) days.set(day, 0);
  }
  const excludedRevenue = excludedDetails.reduce((sum, detail) => sum + Math.round(detail.amount * 100), 0) / 100;
  const applicationsByDay: { day: string; channel: string }[] = [];
  const applicationByPayer = new Map<string, { day: string; channel: string }>();
  const payersByDay: Record<string, ClosingDayPayer[]> = {};
  const totals = new Map<string, { applicants: number; payers: number; revenueCents: number }>();
  type Detail = { name: string; phone: string; email: string; amount: number };
  const utmGroups = new Map<string, { source: string; medium: string; applicants: number; payers: number; revenue: number; details: Detail[] }>();
  for (const name of youtube?.costs.keys() ?? []) totals.set(name, { applicants: 0, payers: 0, revenueCents: 0 });
  for (const [person, { date, row, payer }] of firstApplications) {
    if (excludedPeople.has(person)) continue;
    const source = String(row.inflowPath ?? "").trim() || "미기재";
    const medium = organicMedium(source, String(row.mediaChannel ?? "").trim()) || "미기재";
    const key = JSON.stringify([source, medium]);
    const group = utmGroups.get(key) ?? { source, medium, applicants: 0, payers: 0, revenue: 0, details: [] as Detail[] };
    const normalizedSource = source.replace(/\s/gu, "").toLowerCase();
    const normalizedMedium = medium.replace(/\s/gu, "").toLowerCase();
    const platform = ["그로스임팩트", "grossimpact", "퍼널"].includes(normalizedSource) ? normalizedMedium : normalizedSource;
    const dailyChannel = ["google", "구글"].includes(platform) ? "구글"
      : ["meta", "메타"].includes(platform) ? "메타" : `${source} · ${medium}`;
    const application = { day: date.slice(0, 10), channel: dailyChannel };
    applicationsByDay.push(application);
    if (payer) applicationByPayer.set(payer, application);
    group.applicants++;
    if (payer) {
      group.payers++;
      const amount = payers.revenueByPayer.get(payer) ?? 0;
      const profile = payers.profiles.get(payer)!;
      group.details.push({ ...profile, amount });
      group.revenue += amount;
      if (date) {
        const day = date.slice(0, 10);
        (payersByDay[day] ??= []).push({ name: profile.name, phone: profile.phone, amount, utm: `${source}-${medium}` });
        days.set(day, (days.get(day) ?? 0) + 1);
      }
    }
    utmGroups.set(key, group);
    const channel = youtube?.resolveChannel(String(row.inflowPath ?? ""), String(row.mediaChannel ?? ""));
    if (!channel) continue;
    const total = totals.get(channel) ?? { applicants: 0, payers: 0, revenueCents: 0 };
    total.applicants++;
    if (payer) {
      total.payers++;
      total.revenueCents += Math.round((payers.revenueByPayer.get(payer) ?? 0) * 100);
    }
    totals.set(channel, total);
  }

  const channels: ClosingYoutubeRow[] = Array.from(totals, ([name, total]) => {
    const { appearanceFee, rsFee } = youtube?.costs.get(name) ?? { appearanceFee: null, rsFee: null };
    const spend = appearanceFee === null && rsFee === null ? null : (appearanceFee ?? 0) + (rsFee ?? 0);
    const revenue = total.revenueCents / 100;
    return {
      name, applicants: total.applicants, payers: total.payers, revenue, appearanceFee, rsFee, spend,
      conversionPercent: total.applicants ? total.payers / total.applicants * 100 : null,
      revenueToSpendPercent: spend !== null && spend > 0 && !youtube?.unmatchedFees ? revenue / spend * 100 : null,
    };
  });
  const undatedPayers = Array.from(payers.revenueByPayer)
    .filter(([payer, amount]) => amount > 0 && !excludedPayers.has(payer) && !applicationByPayer.get(payer)?.day)
    .map(([payer, amount]) => ({ name: payers.profiles.get(payer)?.name || "이름 미기재", amount }));
  for (const payment of payers.transactions) {
    if (!payment.payer) undatedPayers.push({ name: payment.name || "이름 미기재", amount: payment.revenue });
  }
  undatedPayers.sort((a, b) => a.name.localeCompare(b.name, "ko"));
  return {
    applicationSummary: summarizeApplicants(includedRows, liveDay),
    applicantCount: includedRows.length,
    excluded: { applicants: excludedPeople.size, payers: excludedDetails, revenue: excludedRevenue },
    undatedPayers,
    dailyChannels: summarizeDailyChannels(applicationsByDay, payers.transactions.filter(payment => !payment.payer || !excludedPayers.has(payment.payer)), applicationByPayer),
    payersByDay,
    totalPayers: payers.revenueByPayer.size - excludedPayers.size + payers.unidentifiedPayments,
    totalRevenue: Math.round((payers.totalRevenue - excludedRevenue) * 100) / 100,
    utms: [...utmGroups.values()].sort((a, b) => b.applicants - a.applicants || b.payers - a.payers || a.source.localeCompare(b.source, "ko") || a.medium.localeCompare(b.medium, "ko")),
    days: Array.from(days, ([day, count]) => ({ day, count })).sort((a, b) => b.count - a.count || a.day.localeCompare(b.day)),
    channels: channels.sort((a, b) => b.applicants - a.applicants || b.payers - a.payers || a.name.localeCompare(b.name, "ko")),
    unmatchedFees: youtube?.unmatchedFees ?? 0,
  };
}
