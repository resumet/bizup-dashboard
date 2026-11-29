import { redirect } from "next/navigation";
import { CourseDashboard } from "@/components/dashboard/course-dashboard";
import { loadHomeDashboard } from "@/lib/dashboard/home-data";
import { koreaToday } from "@/lib/shared-calendar/calendar";
import { calendarContext } from "@/lib/shared-calendar/server";

function todayLabel(today: string) {
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    month: "long",
    day: "numeric",
    weekday: "long",
  }).format(new Date(`${today}T00:00:00+09:00`));
}

export default async function HomePage() {
  const context = await calendarContext().catch(() => null);
  if (!context) redirect("/login");

  const today = koreaToday();
  return (
    <CourseDashboard
      data={loadHomeDashboard(context, today)}
      userName={context.user.displayName ?? "사용자"}
      todayLabel={todayLabel(today)}
    />
  );
}
