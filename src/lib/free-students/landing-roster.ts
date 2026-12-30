import { normalizeOrderStudentPhone } from "@/lib/course-orders/student-roster";
import { sourceLabel, variantLabel, type Variant } from "@/lib/course-ad-landings/model";
import { applicantTimestamp, type Applicant } from "./model";

export type LandingApplication = {
  applicant_name: string; phone: string; applied_at: string; variant: Variant;
  source: string; medium: string; campaign: string; placement: string;
};

export function landingApplicant(row: LandingApplication, title: string) {
  const phone = normalizeOrderStudentPhone(row.phone);
  const media = Object.hasOwn(sourceLabel, row.source) ? sourceLabel[row.source] : "미확인";
  const utm = [
    variantLabel[row.variant], media, row.source, row.medium,
    row.campaign && "channel=" + row.campaign, row.placement && "media=" + row.placement,
  ].filter(Boolean).join(" · ");
  const applicant: Applicant = {
    title, username: row.applicant_name, email: null, appliedAt: row.applied_at,
    phone: phone ? phone.replace(/^(010)(\d{4})(\d{4})$/, "$1-$2-$3") : row.phone,
    inflowPath: row.variant === "domestic" ? "국내매체" : "bizupclass.net",
    mediaChannel: row.variant === "domestic" ? "네이버" : media === "미확인" && row.placement ? row.placement : media,
    isNewUser: null, createdAt: null, firstInflowFreeCourseTitle: null,
  };
  return { applicant, utm };
}

// Preserve imported row positions for global search. The .net view always uses its own attribution.
export function combineApplicants(base: Applicant[], applications: LandingApplication[], title: string) {
  const all = [...base];
  const net: Applicant[] = [];
  const tags = new Map<Applicant, string>();
  if (!applications.length) return { all, net, tags };
  const index = new Map<string, number>();
  base.forEach((row, i) => {
    const phone = normalizeOrderStudentPhone(String(row.phone ?? ""));
    if (phone && !index.has(phone)) index.set(phone, i);
  });
  const seen = new Set<string>();
  for (const application of applications) {
    const phone = normalizeOrderStudentPhone(application.phone);
    if (phone && seen.has(phone)) continue;
    if (phone) seen.add(phone);
    const { applicant, utm } = landingApplicant(application, title);
    const i = index.get(phone);
    const existing = i === undefined ? undefined : base[i];
    net.push(applicant);
    tags.set(applicant, utm);
    if (i === undefined || !existing) {
      all.push(applicant);
      continue;
    }
    if ((applicantTimestamp(applicant.appliedAt) ?? Infinity) < (applicantTimestamp(existing.appliedAt) ?? Infinity)) {
      all[i] = { ...existing, appliedAt: applicant.appliedAt, inflowPath: applicant.inflowPath, mediaChannel: applicant.mediaChannel };
    }
    tags.set(all[i], utm);
  }
  return { all, net, tags };
}
