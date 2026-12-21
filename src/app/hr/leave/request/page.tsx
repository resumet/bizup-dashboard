import { LeavePlanner } from "@/components/hr/leave-planner";
import { leaveDateRange } from "@/lib/hr-leave/policy";
import { loadLeaveBalance, requireHrLeaveContext } from "@/lib/hr-leave/server";

export default async function LeaveRequestPage() {
  const context = await requireHrLeaveContext();
  const { today, user } = context;
  const { min, max } = leaveDateRange(today, true);
  const years = [...new Set([min, max].map(date => Number(date.slice(0, 4))))];
  const balances = await Promise.all(years.map(year => loadLeaveBalance(context, user.id, year)));
  const current = balances[years.indexOf(Number(today.slice(0, 4)))];
  const allowances = Object.fromEntries(years.map((year, index) => {
    const balance = balances[index];
    return [year, Math.max(0, balance.availableToRequest + (balance.advance && current.baseGranted > 0 ? 12 : 0))];
  }));
  return <LeavePlanner today={today} allowances={allowances} />;
}
