import { cookies } from "next/headers";
import { ToastNotice } from "@/components/ui/toast";
import { AdLandingContent } from "./ad-landing-content";
import { LandingDirectoryButton } from "./landing-directory-button";
import { landingTrackingQuery, type Variant } from "@/lib/course-ad-landings/model";

type Query = Record<string, string | string[] | undefined>;
export type LandingPageProps = { params: Promise<{ courseId: string; variant: string }>; searchParams: Promise<Query> };
const messages: Record<string, string> = {
  complete: "강의 신청이 접수되었습니다.", cancelled: "카카오 인증을 취소했습니다.",
  missing: "카카오계정에서 이름과 전화번호를 확인할 수 없습니다. 계정 정보를 확인한 뒤 다시 신청해 주세요.",
  failed: "신청을 저장하지 못했습니다. 다시 신청해 주세요.",
};
export async function PublicAdLanding({ landing, ready, courseId, variant, query, dashboardOrigin }: {
  landing: { name: string; images: string[]; notice: string }; ready: boolean; courseId: string; variant: Variant; query: Query;
  dashboardOrigin?: string;
}) {
  const tracking = landingTrackingQuery(query);
  const result = (await cookies()).get("course_ad_result")?.value || "";
  return <main className="mx-auto max-w-2xl bg-background">
    <nav className="px-5 pt-4" aria-label="랜딩페이지 목록"><LandingDirectoryButton dashboardOrigin={dashboardOrigin} /></nav>
    <AdLandingContent {...landing} ready={ready} action={`/api/public/ad-landings/${courseId}/${variant}/apply${tracking.size ? "?" + tracking : ""}`} />
    <ToastNotice message={messages[result]} tone={result === "complete" ? "success" : result === "cancelled" ? "info" : "error"} />
  </main>;
}
