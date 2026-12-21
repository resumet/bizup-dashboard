import { LeavePlanner } from "@/components/hr/leave-planner";
import { requireHrLeaveContext } from "@/lib/hr-leave/server";

export default async function LeaveRequestPage() {
  const { today } = await requireHrLeaveContext();
  return <LeavePlanner today={today} />;
}
