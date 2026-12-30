import { notFound, redirect } from "next/navigation";
import { getAuthenticatedUser } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { requireCourseOperationsMembership } from "@/lib/course-operations/server";
import { hasAdminAccess } from "@/lib/admin/access";
import { toKoreaDate } from "@/lib/course-operations/schedule";
import { settlementPeriods } from "@/lib/course-settlements/monthly-flow";
import { loadDailyFlow } from "@/lib/cash-ledger/daily-flow-server";
import { FlowView } from "./view";
import Link from "next/link";

export default async function CashFlowPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  const user = await getAuthenticatedUser(await createClient());
  if (!user) redirect("/login");
  const membership = await requireCourseOperationsMembership(user.id);
  if (!hasAdminAccess(user.email, membership.role)) notFound();
  const today = toKoreaDate(new Date().toISOString());
  const current = today.slice(0, 7);
  const month = (await searchParams).month ?? current;
  const max = settlementPeriods(
    settlementPeriods(settlementPeriods(current)!.next)!.next,
  )!.next;
  if (
    typeof month !== "string" ||
    !settlementPeriods(month) ||
    month < "2000-01" ||
    month > max
  )
    redirect("/admin/cash-flow");
  const result = await loadDailyFlow(
    membership.workspace_id,
    today,
    month,
  ).catch((error) => {
    console.error("cash-flow", error?.code ?? error?.name);
    return null;
  });
  if (!result)
    return (
      <main className="p-8">
        <h1 className="text-xl font-bold">일별 자금 흐름</h1>
        <p role="alert" className="my-4">
          자금 자료를 불러오지 못했습니다.
        </p>
        <Link className="underline" href={"/admin/cash-flow?month=" + month}>
          다시 조회
        </Link>
      </main>
    );
  return <FlowView {...result} max={max} />;
}
