import { cookies } from "next/headers";
import { ToastNotice } from "@/components/ui/toast";
import { AdLandingContent } from "./ad-landing-content";
import type { Variant } from "@/lib/course-ad-landings/model";

type Query = Record<string, string | string[] | undefined>;
export type LandingPageProps = { params: Promise<{ courseId: string; variant: string }>; searchParams: Promise<Query> };
const messages: Record<string, string> = {
  complete: "강의 신청이 접수되었습니다.", cancelled: "카카오 인증을 취소했습니다.",
  missing: "카카오계정에서 이름과 전화번호를 확인할 수 없습니다. 계정 정보를 확인한 뒤 다시 신청해 주세요.",
  failed: "신청을 저장하지 못했습니다. 다시 신청해 주세요.",
};
export async function PublicAdLanding({ landing, ready, courseId, variant, query }: {
  landing: { name: string; images: string[]; notice: string }; ready: boolean; courseId: string; variant: Variant; query: Query;
}) {
  const tracking = new URLSearchParams();
  for (const key of ["channel","media","utm_source","utm_medium","utm_campaign","utm_content"]) {
    const value = query[key];
    if (typeof value === "string") tracking.set(key, value.slice(0, 160));
  }
  const result = (await cookies()).get("course_ad_result")?.value || "";
  return <main className="mx-auto max-w-2xl bg-background">
    <AdLandingContent {...landing} ready={ready} action={`/api/public/ad-landings/${courseId}/${variant}/apply?${tracking}`} />
    <ToastNotice message={messages[result]} tone={result === "complete" ? "success" : result === "cancelled" ? "info" : "error"} />
  </main>;
}
