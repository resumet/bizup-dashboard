import { z } from "zod";

import { requireCourseOperationsMembership, requireCourseOperationsUser } from "@/lib/course-operations/server";
import { adPerformanceErrorResponse, updateDashboardSchema } from "@/lib/ad-performance/validation";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { toKoreaDate } from "@/lib/course-operations/schedule";

export const runtime = "nodejs";

type Context = { params: Promise<{ dashboardId: string }> };

async function authorizedDashboard(dashboardId: string, workspaceId: string) {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("ad_performance_dashboards")
    .select("id")
    .eq("workspace_id", workspaceId)
    .eq("service_scope", "bizup")
    .eq("id", z.uuid().parse(dashboardId))
    .maybeSingle();
  if (error) throw new Error(`광고성과 조회 실패: ${error.code}`);
  if (!data) throw new Error("NOT_FOUND");
  return admin;
}

export async function PUT(request: Request, { params }: Context) {
  try {
    const supabase = await createClient();
    const user = await requireCourseOperationsUser(supabase);
    const [{ dashboardId }, membership, input] = await Promise.all([
      params,
      requireCourseOperationsMembership(user.id),
      request.json().then((body) => updateDashboardSchema.parse(body)),
    ]);
    const admin = await authorizedDashboard(dashboardId, membership.workspace_id);
    const now = new Date().toISOString();
    const { data: course, error: courseError } = await admin
      .from("courses")
      .select("id,free_webinar_at")
      .eq("workspace_id", membership.workspace_id)
      .eq("id", input.courseId)
      .maybeSingle();
    if (courseError) throw new Error(`강의 조회 실패: ${courseError.code}`);
    if (!course) throw new Error("연결할 강의를 찾을 수 없습니다.");
    const webinarDay = toKoreaDate(course.free_webinar_at ?? "");
    if (input.endDate === null && webinarDay && webinarDay < input.startDate) {
      throw new Error("웨비나 날짜가 광고 시작일보다 빠릅니다. 광고 종료일을 직접 선택해 주세요.");
    }
    const organicChannelIds = [
      ...new Set(
        input.metrics?.flatMap((metric) => Object.keys(metric.organicLeads)) ?? [],
      ),
    ];
    if (organicChannelIds.length) {
      const { data: channels, error: channelsError } = await admin
        .from("ad_performance_organic_channels")
        .select("id")
        .eq("dashboard_id", dashboardId)
        .in("id", organicChannelIds);
      if (channelsError) throw new Error(`오가닉 채널 확인 실패: ${channelsError.code}`);
      if ((channels ?? []).length !== organicChannelIds.length) throw new Error("다른 대시보드의 오가닉 채널이 포함되어 있습니다.");
    }
    const { error: dashboardError } = await admin
      .from("ad_performance_dashboards")
      .update({
        course_id: input.courseId,
        start_date: input.startDate,
        total_budget: input.totalBudget,
        ...(input.endDate !== undefined ? { end_date: input.endDate } : {}),
        ...(input.applicantListUrl !== undefined ? { applicant_list_url: input.applicantListUrl } : {}),
        updated_by: user.id,
        updated_at: now,
      })
      .eq("id", dashboardId);
    if (dashboardError?.code === "23505") throw new Error("해당 강의는 이미 다른 광고성과 대시보드에 연결되어 있습니다.");
    if (dashboardError) throw new Error(`광고 설정 저장 실패: ${dashboardError.code}`);

    if (
      input.renamedMetricDate &&
      input.renamedMetricDate.from !== input.renamedMetricDate.to
    ) {
      const { data: existingMetric, error: existingMetricError } = await admin
        .from("ad_performance_dashboard_metrics")
        .select("metric_date")
        .eq("dashboard_id", dashboardId)
        .eq("metric_date", input.renamedMetricDate.to)
        .maybeSingle();
      if (existingMetricError) {
        throw new Error(`날짜별 광고성과 확인 실패: ${existingMetricError.code}`);
      }
      if (existingMetric) throw new Error("이미 입력된 날짜입니다.");
    }

    if (input.metrics?.length) {
      const { error: metricsError } = await admin.from("ad_performance_dashboard_metrics").upsert(
        input.metrics.map((metric) => ({
          dashboard_id: dashboardId,
          metric_date: metric.metricDate,
          google_impressions: metric.googleImpressions,
          meta_impressions: metric.metaImpressions,
          google_clicks: metric.googleClicks,
          meta_clicks: metric.metaClicks,
          google_ad_leads: metric.googleAdLeads,
          meta_ad_leads: metric.metaAdLeads,
          google_spend: metric.googleSpend,
          meta_spend: metric.metaSpend,
          google_landing_leads: metric.googleLandingLeads,
          meta_landing_leads: metric.metaLandingLeads,
          admin_cumulative_leads: metric.adminCumulativeLeads,
          ...(metric.chatRoomMembers !== undefined ? { chat_room_members: metric.chatRoomMembers } : {}),
          created_by: user.id,
          updated_by: user.id,
          updated_at: now,
        })),
        { onConflict: "dashboard_id,metric_date" },
      );
      if (metricsError) throw new Error(`날짜별 광고성과 저장 실패: ${metricsError.code}`);

      const organicValues = input.metrics.flatMap((metric) => Object.entries(metric.organicLeads).map(([channelId, leadCount]) => ({
        dashboard_id: dashboardId,
        channel_id: channelId,
        metric_date: metric.metricDate,
        lead_count: leadCount,
        created_by: user.id,
        updated_by: user.id,
        updated_at: now,
      })));
      if (organicValues.length) {
        const { error: organicError } = await admin
          .from("ad_performance_organic_metric_values")
          .upsert(organicValues, { onConflict: "dashboard_id,channel_id,metric_date" });
        if (organicError) throw new Error(`오가닉 DB 저장 실패: ${organicError.code}`);
      }
    }
    if (
      input.renamedMetricDate &&
      input.renamedMetricDate.from !== input.renamedMetricDate.to
    ) {
      const { error: removePreviousMetricError } = await admin
        .from("ad_performance_dashboard_metrics")
        .delete()
        .eq("dashboard_id", dashboardId)
        .eq("metric_date", input.renamedMetricDate.from);
      if (removePreviousMetricError) {
        throw new Error(`기존 날짜별 광고성과 삭제 실패: ${removePreviousMetricError.code}`);
      }
    }
    return Response.json({ saved: true });
  } catch (error) {
    return adPerformanceErrorResponse(error);
  }
}

export async function DELETE(_request: Request, { params }: Context) {
  try {
    const supabase = await createClient();
    const user = await requireCourseOperationsUser(supabase);
    const [{ dashboardId }, membership] = await Promise.all([
      params,
      requireCourseOperationsMembership(user.id),
    ]);
    const admin = await authorizedDashboard(dashboardId, membership.workspace_id);
    const { error } = await admin.from("ad_performance_dashboards").delete().eq("id", dashboardId);
    if (error) throw new Error(`광고성과 대시보드 삭제 실패: ${error.code}`);
    return Response.json({ deleted: true });
  } catch (error) {
    return adPerformanceErrorResponse(error);
  }
}
