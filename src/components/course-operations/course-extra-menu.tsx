"use client";

import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { CourseManagementMenu } from "./course-management-menu";

export function CourseExtraMenu({ courseId, className, compact = false, openLinksInNewTab = false }: {
  courseId: string;
  className?: string;
  compact?: boolean;
  openLinksInNewTab?: boolean;
}) {
  return <DropdownMenu>
    <DropdownMenuTrigger asChild>
      <Button type="button" size={compact ? "sm" : "default"} className={cn(
        "shrink-0 bg-purple-700 text-white hover:bg-purple-800 aria-expanded:bg-purple-800 focus-visible:ring-purple-500/50",
        !compact && "min-h-10", className,
      )}>
        추가기능 메뉴<ChevronDown aria-hidden="true" />
      </Button>
    </DropdownMenuTrigger>
    <CourseManagementMenu key={courseId} courseId={courseId} returnToListOnDelete={!openLinksInNewTab} openLinksInNewTab={openLinksInNewTab}
      itemClassName="h-[45px] hover:bg-gray-200! hover:[--accent-foreground:var(--color-gray-900)] not-data-[variant=destructive]:hover:text-accent-foreground dark:hover:[--destructive:var(--color-red-700)]" />
  </DropdownMenu>;
}
