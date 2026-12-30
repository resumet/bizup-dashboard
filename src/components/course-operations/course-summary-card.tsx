import Link from "next/link";
import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";
import { getCourseNavigationItems } from "@/lib/course-operations/course-menu";

export function CourseSummaryCard({ courseId, target, title, children }: {
  courseId?: string;
  target: "ads" | "orders" | "free-students";
  title: string;
  children: ReactNode;
}) {
  const item = courseId && getCourseNavigationItems(courseId).find(entry => entry.kind === target);
  if (!item) return <Card role="group" aria-label={title}>{children}</Card>;

  return (
    <Link href={item.href} prefetch={false} aria-label={`${title} · ${item.label}`}
      className="group min-w-0 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
      <Card className="h-full min-w-0 transition-colors group-hover:bg-accent group-focus-visible:bg-accent">
        {children}
      </Card>
    </Link>
  );
}
