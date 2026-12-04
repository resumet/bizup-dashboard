import { cn } from "@/lib/utils";
import { CourseExtraMenu } from "./course-extra-menu";

export function CourseHeaderActions({ courseId, className }: {
  courseId: string;
  className?: string;
}) {
  return (
    <div className={cn("inline-flex shrink-0 flex-wrap items-center gap-2", className)}>
      <CourseExtraMenu courseId={courseId} compact />
    </div>
  );
}
