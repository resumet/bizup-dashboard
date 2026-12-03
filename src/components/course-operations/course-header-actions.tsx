import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { courseDetailPath } from "@/lib/course-operations/course-menu";
import { cn } from "@/lib/utils";
import { CourseExtraMenu } from "./course-extra-menu";

export function CourseHeaderActions({ courseId, className, newTab = false }: {
  courseId: string;
  className?: string;
  newTab?: boolean;
}) {
  return (
    <div className={cn("inline-flex shrink-0 flex-wrap items-center gap-2", className)}>
      <Button asChild variant="outline" size="sm">
        <Link href={courseDetailPath(courseId)} prefetch={false}
          target={newTab ? "_blank" : undefined}
          rel={newTab ? "noopener noreferrer" : undefined}>
          강의 상세로{newTab && <><ExternalLink aria-hidden="true" /><span className="sr-only"> (새 창)</span></>}
        </Link>
      </Button>
      <CourseExtraMenu courseId={courseId} compact />
    </div>
  );
}
