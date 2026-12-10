import { ratio } from "@/lib/course-webinars/metrics";
import type { DashboardSearchCourseRow } from "@/lib/dashboard/course-metadata";

export type SalesMetricInputs = {
  freeStudents: number | null;
  revenue: number | null;
  paidStudents: number | null;
  liveAttendees: number | null;
  adSpend: number | null;
  appearanceFee: number | null;
  rsFee: number | null;
  adLeads: number | null;
  landingLeads: number | null;
  chatMembers: number | null;
};

export type SalesReportRow = {
  course: DashboardSearchCourseRow;
  metrics: SalesMetricInputs;
  adSpendSource?: "광고성과" | "정산";
  landingLeadsSource?: "광고성과" | "무료 신청 명단";
};

function unitCost(adSpend: number | null, count: number | null) {
  return adSpend !== null && count !== null && count > 0 ? adSpend / count : null;
}

export function calculateSalesMetrics(inputs: SalesMetricInputs) {
  const { revenue, adSpend, appearanceFee, rsFee, adLeads, landingLeads, chatMembers, liveAttendees } = inputs;
  const totalSpend = adSpend !== null && appearanceFee !== null && rsFee !== null
    ? adSpend + appearanceFee + rsFee
    : null;

  return {
    ...inputs,
    totalSpend,
    adLeadCost: unitCost(adSpend, adLeads),
    landingLeadCost: unitCost(adSpend, landingLeads),
    chatMemberCost: unitCost(adSpend, chatMembers),
    adLivePercent: ratio(liveAttendees, adLeads),
    landingLivePercent: ratio(liveAttendees, landingLeads),
    chatLivePercent: ratio(liveAttendees, chatMembers),
    revenueToSpendPercent: ratio(revenue, totalSpend),
  };
}
