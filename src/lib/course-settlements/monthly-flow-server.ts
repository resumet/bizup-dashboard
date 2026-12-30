import "server-only";
import { cache } from "react";
import { paidPeriod } from "@/lib/course-operations/paid-period";
import readXlsxFile from "read-excel-file/node";
import { createAdminClient } from "@/lib/supabase/admin";
import { sortByNearestWebinar } from "@/lib/course-operations/webinar-proximity";
import { analyzeWorkbook, type WorkbookInput } from "./engine";
import {
  estimateNova,
  type MonthlyOrder,
  novaSummary,
  settlementPeriods,
  summarizeFlow,
} from "./monthly-flow";
import { loadCourseSettlementOverview } from "./preliminary-server";
import {
  distributeInstructorPayout,
  sanitizeSettlementStatementDraft,
} from "./statement";

type Periods = NonNullable<ReturnType<typeof settlementPeriods>>;

async function loadNova(workspaceId: string, periods: Periods) {
  const period = periods.sales;
  const admin = createAdminClient();
  // A monthly original can be reused in several course projects. Read it exactly once.
  const { data: book, error } = await admin
    .from("settlement_monthly_workbooks")
    .select("storage_path,original_filename")
    .eq("workspace_id", workspaceId)
    .eq("period", period)
    .maybeSingle();
  if (error) throw error;
  if (!book) {
    const orders: MonthlyOrder[] = [];
    const range = (field: string) =>
      `${field}.gte.${period}-01,${field}.lt.${periods.month}-01`;
    for (let start = 0; ; start += 1000) {
      const { data, error } = await admin
        .from("course_orders")
        .select(
          "course_id,payment_completed_at,payment_date,refund_date,status,current_amount,payment_amount,refund_amount,courses!inner(name,instructor_name,cohort,free_webinar_at)",
        )
        .eq("courses.workspace_id", workspaceId)
        .or(
          `and(${range("payment_completed_at")}),and(payment_completed_at.is.null,${range("payment_date")}),and(${range("refund_date")})`,
        )
        .order("id")
        .range(start, start + 999)
        .returns<MonthlyOrder[]>();
      if (error) throw error;
      orders.push(...data);
      if (data.length < 1000) break;
    }
    return estimateNova(period, orders);
  }
  if (!book.storage_path.startsWith(workspaceId + "/"))
    throw new Error("Invalid workbook path");
  const file = await admin.storage
    .from("course-settlement-files")
    .download(book.storage_path);
  if (file.error) throw file.error;
  const bytes = Buffer.from(await file.data.arrayBuffer());
  const sheets = (await readXlsxFile(
    bytes,
  )) as unknown as WorkbookInput["sheets"];
  return novaSummary(
    analyzeWorkbook({
      fileName: book.original_filename,
      fileSize: bytes.length,
      inputOrder: 0,
      sheets,
    }),
  );
}

// Share one curriculum read across the months shown in the daily cash flow.
const payoutCourses = cache(async (workspaceId: string) => {
  const admin = createAdminClient();
  const courses = [];
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await admin
      .from("courses")
      .select(
        "id,name,instructor_name,cohort,free_webinar_at,instructor_settled,starts_at,paid_course_sessions",
      )
      .eq("workspace_id", workspaceId)
      .neq("status", "canceled")
      .order("id")
      .range(offset, offset + 499);
    if (error) throw error;
    for (const { paid_course_sessions, starts_at, ...course } of data)
      courses.push({
        ...course,
        period: paidPeriod(paid_course_sessions, starts_at),
      });
    if (data.length < 500) return courses;
  }
});

export async function instructorAmount(
  workspaceId: string,
  courseId: string,
  project?: {
    status: string;
    instructor_payout_amount: number | string | null;
  } | null,
) {
  if (project?.status === "정산확정") {
    return {
      confirmed: true,
      amount:
        project.instructor_payout_amount == null
          ? null
          : Number(project.instructor_payout_amount),
    };
  }
  const estimate = await loadCourseSettlementOverview(
    createAdminClient(),
    courseId,
    workspaceId,
  );
  return {
    confirmed: false,
    amount:
      estimate.paymentCount || estimate.sales || estimate.cost
        ? estimate.instructorSettlement
        : null,
  };
}

async function loadPayouts(workspaceId: string, periods: Periods) {
  const admin = createAdminClient();
  const data = (await payoutCourses(workspaceId)).filter(
    (course) => course.period.end.slice(0, 7) === periods.completionMonth,
  );
  if (!data.length) return [];
  const projects = await admin
    .from("course_settlement_projects")
    .select(
      "course_id,status,instructor_payout_amount,statement_draft->instructorAllocations",
    )
    .eq("workspace_id", workspaceId)
    .in(
      "course_id",
      data.map((course) => course.id),
    );
  if (projects.error) throw projects.error;
  const byCourse = new Map(
    projects.data.map((project) => [project.course_id, project]),
  );
  return Promise.all(
    sortByNearestWebinar(data).map(async (course) => {
      const project = byCourse.get(course.id);
      const { confirmed, amount } = await instructorAmount(
        workspaceId,
        course.id,
        project,
      );
      const draft = sanitizeSettlementStatementDraft(project, course.name);
      const split = distributeInstructorPayout(
        amount ?? 0,
        draft.instructorAllocations,
      );
      const recipients =
        amount != null && Math.abs(split.totalRatioPercent - 100) < 0.0001
          ? split.payouts
          : [];
      return {
        course,
        confirmed,
        amount,
        paid: Boolean(course.instructor_settled),
        recipients,
      };
    }),
  );
}

export async function loadMonthlyFlow(workspaceId: string, periods: Periods) {
  const [nova, payouts] = await Promise.all([
    loadNova(workspaceId, periods),
    loadPayouts(workspaceId, periods),
  ]);
  return {
    nova,
    payouts,
    totals: summarizeFlow(nova?.amount ?? null, payouts),
  };
}
