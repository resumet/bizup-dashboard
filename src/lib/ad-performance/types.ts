import type { summarizeCourseMedia } from "@/lib/ad-creative/media-summary";

export type AdPerformanceDailyMetric = {
  metricDate: string;
  googleImpressions: number;
  metaImpressions: number;
  googleClicks: number;
  metaClicks: number;
  googleAdLeads: number;
  metaAdLeads: number;
  googleSpend: number;
  metaSpend: number;
  googleLandingLeads: number;
  metaLandingLeads: number;
  adminCumulativeLeads: number;
  chatRoomMembers: number | null;
  organicLeads: Record<string, number>;
};

export type AdPerformanceOrganicChannel = {
  id: string;
  name: string;
  sortOrder: number;
};

export type AdPerformanceSheetManualInput = {
  bizupDbCumulative: number | null;
  chatMembersCumulative: number | null;
};

export type AdPerformanceTrackingDailyValues = {
  fullDate: string;
  googleLandingDb: number;
  metaLandingDb: number;
  landingDbImported?: boolean;
  organicByChannel: Record<string, number>;
};

export type AdPerformanceTrackingImport = {
  googleDedicatedCountsByDate?: Record<string, number>;
  dailyByDate: Record<string, AdPerformanceTrackingDailyValues>;
  organicChannels: string[];
  matchedRowCount: number;
  bizupDbCumulativeDate?: string;
  bizupDbCumulativeCount?: number;
  applicationCountsByDate?: Record<string, number>;
  sourceStoragePath?: string;
};

export type AdPerformanceSheetState = {
  spreadsheetUrl: string;
  spreadsheetId: string;
  sheetName: string;
  sourceRows: string[][];
  trackingFileName: string | null;
  tracking: AdPerformanceTrackingImport | null;
  manualInputs: Record<string, AdPerformanceSheetManualInput>;
  version: number;
  updatedAt: string;
};

export type AdPerformanceDashboardData = {
  adSourceUrl?: string;
  endDate: string | null;
  applicantListUrl?: string;
  id: string;
  course: AdPerformanceCourse | null;
  courses: AdPerformanceCourse[];
  startDate: string;
  totalBudget: number;
  organicChannels: AdPerformanceOrganicChannel[];
  metrics: AdPerformanceDailyMetric[];
  sheetState: AdPerformanceSheetState | null;
  loadError?: string;
};

export type AdPerformanceCourse = {
  instructorNickname?: string;
  cohort?: string | null;
  freeKakaoRoom1Link?: string;
  freeKakaoRoom2Link?: string;
  freeWebinarAt?: string;
  status?: string | null;
  id: string;
  name: string;
  instructorName: string;
  startsAt: string;
};

export type AdPerformanceDashboardSummary = {
  mediaTotals: ReturnType<typeof summarizeCourseMedia>;
  mediaLandingLeads: number;
  id: string;
  course: AdPerformanceCourse | null;
  startDate: string;
  totalBudget: number;
  metricCount: number;
  spend: number;
  adLeads: number;
  paidLandingLeads: number;
  organicLandingLeads: number;
  adminCumulativeLeads: number;
  chatRoomMembers: number | null;
  updatedAt: string;
};

export type AdPerformanceIndexData = {
  dashboards: AdPerformanceDashboardSummary[];
  courses: AdPerformanceCourse[];
  creativeSource: {
    url: string;
    updatedAt: string;
    webinarName: string;
  };
  loadError?: string;
};

export type AdPerformanceSummary = {
  impressions: number;
  clicks: number;
  adLeads: number;
  spend: number;
  googleSpend: number;
  metaSpend: number;
  googleImpressions: number;
  metaImpressions: number;
  googleClicks: number;
  metaClicks: number;
  googleAdLeads: number;
  metaAdLeads: number;
  googleLandingLeads: number;
  metaLandingLeads: number;
  paidLandingLeads: number;
  organicLandingLeads: number;
  totalDatabaseLeads: number;
  adminCumulativeLeads: number;
  latestChatRoomMembers: number;
  chatRoomEntrantCost: number | null;
  remainingBudget: number;
  googleClickConversionRate: number | null;
  clickConversionRate: number | null;
  metaClickConversionRate: number | null;
  googleLandingConversionRate: number | null;
  landingConversionRate: number | null;
  metaLandingConversionRate: number | null;
  adLeadCost: number | null;
  paidLandingLeadCost: number | null;
};
