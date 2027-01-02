import { redirect } from "next/navigation";
import { getAuthenticatedUser } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { isSelectableCourse } from "@/lib/course-operations/course-status";
import { sortByNearestWebinar } from "@/lib/course-operations/webinar-proximity";
import { hasAdminAccess } from "@/lib/admin/access";
import { Manager } from "./manager";
export default async function Page({ searchParams }: { searchParams: Promise<{ courseId?: string }> }) {
  const { courseId } = await searchParams;
  const db = await createClient();
  const user = await getAuthenticatedUser(db);
  if (!user) redirect("/login");
  const { data: members } = await db
    .from("workspace_members")
    .select("role,workspace_id")
    .eq("user_id", user.id);
  const ids =
    members
      ?.filter((m) => hasAdminAccess(user.email, m.role))
      .map((m) => m.workspace_id) ?? [];
  if (!ids.length)
    return <main className="p-6">관리자만 사용할 수 있습니다.</main>;
  const { data, error } = await db
    .from("courses")
    .select("id,name,cohort,instructor_name,free_webinar_at,status")
    .in("workspace_id", ids);
  if (error) return <main className="p-6">강의를 불러오지 못했습니다.</main>;
  return (
    <Manager
      key={courseId}
      viewer={user.email ?? ""}
      initialCourseId={courseId}
      courses={sortByNearestWebinar(data.filter(isSelectableCourse)).map(
        (c) => ({
          id: c.id,
          label: [c.instructor_name, c.name, c.cohort ? c.cohort + "기" : ""]
            .filter(Boolean)
            .join(" · "),
        }),
      )}
    />
  );
}
