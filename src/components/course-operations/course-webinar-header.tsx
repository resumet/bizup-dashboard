import { CourseExtraMenu } from "@/components/course-operations/course-extra-menu";
import { ArrowLeft } from "lucide-react";
import { BackLink } from "@/components/layout/back-link";
import { Button } from "@/components/ui/button";
import { formatCourseDetailSubtitle } from "@/lib/course-operations/course-detail-heading";

export function CourseWebinarHeader({ course, title }: {
  course: { id: string; name: string; instructor_name: string | null; cohort: string | null; free_webinar_at: string | null };
  title: string;
}) {
  return (
      <header className="border-b bg-background">
        <div className="mx-auto flex h-18 max-w-[1900px] items-center px-5 lg:px-8">
          <Button variant="ghost" size="sm" asChild>
            <BackLink href="/services/course-webinars">
              <ArrowLeft />뒤로가기
            </BackLink>
          </Button>
          <div className="mx-3 h-5 w-px bg-border" />
          <h1 className="shrink-0 font-semibold">{title}</h1>
          <span className="mx-3 truncate text-sm text-muted-foreground">
            {course.name}
            <span className="hidden md:inline"> · {formatCourseDetailSubtitle({ cohort: course.cohort, instructorName: course.instructor_name, webinarAt: course.free_webinar_at })}</span>
          </span>
          <CourseExtraMenu courseId={course.id} compact className="ml-auto" />
        </div>
      </header>
  );
}
