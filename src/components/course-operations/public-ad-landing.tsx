import { cookies } from "next/headers";
import { ToastNotice } from "@/components/ui/toast";
import { AdLandingContent } from "./ad-landing-content";
import { landingPath, signupLink, signupSource, landingTrackingQuery, type Variant } from "@/lib/course-ad-landings/model";
import { AdLandingCompletion } from "./ad-landing-completion";

type Query = Record<string, string | string[] | undefined>;
export type LandingPageProps = { params: Promise<{ courseId: string; variant: string }>; searchParams: Promise<Query> };
const messages: Record<string, string> = {
  cancelled: "카카오 인증을 취소했습니다.",
  missing: "카카오계정에서 이름과 전화번호를 확인할 수 없습니다. 계정 정보를 확인한 뒤 다시 신청해 주세요.",
  failed: "신청을 저장하지 못했습니다. 다시 신청해 주세요.",
};
export async function PublicAdLanding({ landing, ready, courseId, variant, query }: {
  landing: { signupUrl?: string; signupSource?: string | null; name: string; images: string[]; notice: string; youtubeUrl?: string; coverUrl?: string; instructorName?: string | null; webinarAt?: string | null }; ready: boolean; courseId: string; variant: Variant; query: Query;
}) {
  const tracking = landingTrackingQuery(query);
  const jar = await cookies();
  const result = jar.get("course_ad_result")?.value || "";
  if (query.applied === "1" && result === "complete") {
    return <AdLandingCompletion name={landing.name} chat={jar.get("course_ad_chat")?.value ?? ""}
      back={landingPath(courseId, variant) + (tracking.size ? "?" + tracking : "")} />;
  }
  const preview = process.env.NODE_ENV === "development" && process.env.LANDING_PREVIEW_COURSE_ID === courseId;
  return <main className="mx-auto max-w-2xl bg-background">
    {preview && <a className="block px-5 pt-4 text-sm underline" href="#test-application">테스트 버튼으로 이동</a>}
    <AdLandingContent {...landing} ready={ready && !preview} previewChat={preview ? process.env.LANDING_PREVIEW_CHAT || "" : undefined}
      signupHref={signupLink(landing.signupUrl ?? "",signupSource(variant,landing.signupSource,tracking))}
      action={preview ? undefined : `/api/public/ad-landings/${courseId}/${variant}/apply${tracking.size ? "?" + tracking : ""}`} />
    {result !== "complete" && <ToastNotice message={messages[result]} tone={result === "cancelled" ? "info" : "error"} />}
  </main>;
}
