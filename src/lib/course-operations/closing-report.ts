import { formatApplicantDateTime, type Applicant } from "@/lib/free-students/model";
import { applicantEmailKey, applicantPhoneKey, coursePayerContacts } from "@/lib/free-students/unpaid";
import type { RosterSnapshot } from "@/lib/course-orders/reconcile-roster";

// Contacts recorded together on a payment identify the same payer, even after a phone correction.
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

export function topPaidApplicationDays(
  applicants: readonly Pick<Applicant, "phone" | "email" | "appliedAt">[],
  payments: RosterSnapshot,
) {
  const contacts = coursePayerContacts(payments);
  const phones = indexContactAliases(contacts.map(payer => payer.phones));
  const emails = indexContactAliases(contacts.map(payer => payer.emails));
  // A shared email alone cannot identify which of two distinct payers applied.
  const phoneOwnerByEmail = new Map<string, string | null>();
  for (const payer of contacts) {
    const phone = phones.get(payer.phones[0]);
    const email = emails.get(payer.emails[0]);
    if (!phone || !email) continue;
    const existing = phoneOwnerByEmail.get(email);
    phoneOwnerByEmail.set(email, existing === undefined || existing === phone ? phone : null);
  }

  const firstDayByPayer = new Map<string, string>();
  for (const applicant of applicants) {
    let payer = phones.get(applicantPhoneKey(applicant.phone));
    if (!payer) {
      const email = emails.get(applicantEmailKey(applicant.email));
      if (!email) continue;
      const owner = phoneOwnerByEmail.get(email);
      if (owner === null) continue;
      payer = owner ?? email;
    }
    const day = formatApplicantDateTime(applicant.appliedAt).slice(0, 10);
    if (!day) continue;
    const previous = firstDayByPayer.get(payer);
    if (!previous || day < previous) firstDayByPayer.set(payer, day);
  }

  const counts = new Map<string, number>();
  for (const day of firstDayByPayer.values()) counts.set(day, (counts.get(day) ?? 0) + 1);
  return Array.from(counts, ([day, count]) => ({ day, count }))
    .sort((a, b) => b.count - a.count || a.day.localeCompare(b.day))
    .slice(0, 3);
}
