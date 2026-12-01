import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { courseDetailPath } from "@/lib/course-operations/course-menu";

export function CourseDetailButton({ courseId, className, newTab = false }: {
  courseId: string;
  className?: string;
  newTab?: boolean;
}) {
  return (
    <Button asChild variant="outline" size="sm" className={className}>
      <Link href={courseDetailPath(courseId)} prefetch={false}
        target={newTab ? "_blank" : undefined}
        rel={newTab ? "noopener noreferrer" : undefined}>
        강의 상세로{newTab && <><ExternalLink aria-hidden="true" /><span className="sr-only"> (새 창)</span></>}
      </Link>
    </Button>
  );
}
