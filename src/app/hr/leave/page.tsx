import { HrLeaveDashboard } from "@/components/hr/hr-leave-dashboard";
import { loadHrLeaveDashboard, requireHrLeaveContext } from "@/lib/hr-leave/server";

export default async function HrLeavePage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string; calendar?: string }>;
}) {
  const context = await requireHrLeaveContext();
  const currentYear = Number(context.today.slice(0, 4));
  const params = await searchParams;
  const requestedYear = Number(params.year);
  const year = Number.isInteger(requestedYear) && requestedYear >= currentYear - 5 && requestedYear <= currentYear + 1
    ? requestedYear
    : currentYear;
  const data = await loadHrLeaveDashboard(context, year);
  const calendar = data.isAdmin && (params.calendar === "01" || params.calendar === "12") ? params.calendar : undefined;
  return <HrLeaveDashboard key={year} initialData={data} calendar={calendar} />;
}
