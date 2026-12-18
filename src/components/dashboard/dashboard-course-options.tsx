"use client";
import { CourseManagementMenu } from "@/components/course-operations/course-management-menu";
export function DashboardCourseOptions({ courseId, searchMenu = false }: { courseId: string; searchMenu?: boolean }) {
  return <CourseManagementMenu searchMenu={searchMenu} courseId={courseId} align="start" itemClassName="min-h-11 py-2.5" />;
}
