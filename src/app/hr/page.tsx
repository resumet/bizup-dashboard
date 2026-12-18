import { HrTaskBoard } from "@/components/hr/hr-task-board";
import { SUPER_ADMIN_EMAIL } from "@/lib/admin/access";
import { requireWorkTaskContext } from "@/lib/work-tasks/server";
import type { WorkDailyReport, WorkTask, WorkTaskPerson } from "@/lib/work-tasks/types";

type WorkdayBoard = { today: string; people: WorkTaskPerson[]; tasks: WorkTask[]; reports: WorkDailyReport[] };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { admin, user, workspaceId, isSuperAdmin } = await requireWorkTaskContext();
  const { data, error } = await admin.rpc("read_workday_board", {
    p_user: user.id, p_workspace: workspaceId, p_super_admin_email: SUPER_ADMIN_EMAIL,
  });
  if (error || !data) throw new Error("업무일지를 불러오지 못했습니다.");
  const board: WorkdayBoard = data;
  const { today, tasks, reports } = board;
  const [params, review] = await Promise.all([searchParams, admin.from("work_daily_reviews")
    .select("checked_out_at,incomplete_count").eq("workspace_id", workspaceId).eq("user_id", user.id)
    .eq("work_date", today).maybeSingle()]);
  const task = typeof params.task === "string" ? tasks.find(t => t.id === params.task) : undefined;
  const report = !params.task && params.date === today && typeof params.report === "string"
    ? reports.find(r => r.user_id === params.report && r.content.trim()) : undefined;
  const target = task ? { anchor: "work-task-" + task.id, personId: task.assignee_id }
    : report ? { anchor: "work-report-" + report.user_id, personId: report.user_id } : undefined;
  return <HrTaskBoard
    key={target?.anchor ?? "board"} target={target} missingTarget={Boolean((params.task || params.report) && !target)}
    initialTasks={tasks} initialReports={reports} initialReview={review.data}
    people={board.people.sort((a, b) => a.name.localeCompare(b.name, "ko"))}
    userId={user.id} isSuperAdmin={isSuperAdmin} today={today}
  />;
}
