import { List } from "lucide-react";
import { Button } from "@/components/ui/button";

export function LandingDirectoryButton({ dashboardOrigin = "" }: { dashboardOrigin?: string }) {
  return <Button asChild variant="outline" size="sm">
    <a href={dashboardOrigin + "/services/course-operations/ad-landings"}><List aria-hidden="true" />전체 랜딩페이지 보기</a>
  </Button>;
}
