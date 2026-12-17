import { AdPerformanceDayDetail } from "@/components/ad-performance/ad-performance-day-detail";
import { notFound, redirect } from "next/navigation";

import { ExternalMarketingDashboard } from "@/components/external-marketing/external-marketing-dashboard";
import { requireCourseOperationsMembership } from "@/lib/course-operations/server";
import { loadExternalMarketingProject } from "@/lib/external-marketing/server";
import { externalMarketingToday } from "@/lib/external-marketing/wbs";
import { getAuthenticatedUser } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function ExternalMarketingDetailPage({ params, searchParams }: { params: Promise<{ dashboardId: string }>; searchParams: Promise<{ tab?: string; metricDate?: string | string[]; medium?: string | string[] }> }) {
  const user = await getAuthenticatedUser(await createClient());
  if (!user) redirect("/login");
  const [{ dashboardId }, membership] = await Promise.all([params, requireCourseOperationsMembership(user.id)]);
  const data = await loadExternalMarketingProject(membership.workspace_id, dashboardId);
  if (!data) notFound();
  const { tab, metricDate, medium } = await searchParams;
  return <ExternalMarketingDashboard key={`${data.dashboard.sheetState?.updatedAt ?? data.project.updatedAt}:${data.project.updatedAt}:${tab ?? "wbs"}`} dayDetail={<AdPerformanceDayDetail metrics={data.dashboard.metrics} channels={data.dashboard.organicChannels} date={metricDate} medium={medium} />} project={data.project} dashboard={data.dashboard} today={externalMarketingToday()} initialTab={tab === "performance" ? "performance" : "wbs"} />;
}
