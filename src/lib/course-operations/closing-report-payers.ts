import type { RosterSnapshot } from "@/lib/course-orders/reconcile-roster";
import { applicantEmailKey, applicantPhoneKey, coursePayerContacts } from "@/lib/free-students/unpaid";

// Aliases on the same payment identify one payer, including after a contact correction.
function indexContactAliases(groups: string[][]) {
  const aliases = new Map<string, Set<string>>();
  for (const group of groups) {
    if (!group.length) continue;
    const members = aliases.get(group[0]) ?? new Set<string>();
    for (const key of group) {
      const existing = aliases.get(key);
      if (existing && existing !== members) {
        for (const other of existing) {
          members.add(other);
          aliases.set(other, members);
        }
      }
      members.add(key);
      aliases.set(key, members);
    }
  }
  return new Map(Array.from(aliases, ([key, members]) => [key, members.values().next().value ?? key]));
}

export function createContactResolver(payments: { phones: string[]; emails: string[] }[]) {
  const phones = indexContactAliases(payments.map(payment => payment.phones));
  const emails = indexContactAliases(payments.filter(payment => !payment.phones.length).map(payment => payment.emails));
  const phoneOwnerByEmail = new Map<string, string | null>();
  for (const payment of payments) {
    const phone = phones.get(payment.phones[0]);
    if (!phone) continue;
    for (const address of payment.emails) {
      const email = emails.get(address) ?? address;
      const previous = phoneOwnerByEmail.get(email);
      phoneOwnerByEmail.set(email, previous === undefined || previous === phone ? phone : null);
    }
  }

  function resolve(rawPhone: unknown, rawEmail: unknown): string | null {
    const phone = phones.get(applicantPhoneKey(rawPhone));
    if (phone) return phone;
    const address = applicantEmailKey(rawEmail);
    const email = emails.get(address) ?? address;
    // A shared email cannot identify which of two distinct phone owners paid.
    if (phoneOwnerByEmail.has(email)) return phoneOwnerByEmail.get(email) ?? null;
    return emails.get(address) ?? null;
  }

  return resolve;
}

export function buildClosingPayerIndex(snapshot: RosterSnapshot) {
  const payments = coursePayerContacts(snapshot);
  const resolve = createContactResolver(payments);
  const centsByPayer = new Map<string, number>();
  const profiles = new Map<string, { name: string; phone: string; email: string }>();
  const transactions: { payer: string | null; name: string; day: string; revenue: number }[] = [];
  let totalCents = 0;
  let unidentifiedPayments = 0;
  for (const payment of payments) {
    const payer = resolve(payment.phones[0], payment.emails[0]);
    const cents = Math.round(payment.revenue * 100);
    totalCents += cents;
    if (cents > 0) transactions.push({ payer, name: payment.name, day: payment.day, revenue: cents / 100 });
    if (payer) {
      centsByPayer.set(payer, (centsByPayer.get(payer) ?? 0) + cents);
      const profile = profiles.get(payer) ?? { name: "", phone: "", email: "" };
      profile.name ||= payment.name;
      profile.phone ||= payment.phones[0] ?? "";
      profile.email ||= payment.emails[0] ?? "";
      profiles.set(payer, profile);
    }
    else if (cents > 0) unidentifiedPayments++;
  }
  const revenueByPayer = new Map(Array.from(centsByPayer, ([payer, cents]) => [payer, cents / 100]));
  return { transactions, resolve, profiles, revenueByPayer, totalRevenue: totalCents / 100, unidentifiedPayments };
}
