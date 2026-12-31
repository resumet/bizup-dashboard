import { after, NextRequest, NextResponse } from "next/server";
import { notifyLandingApplicant } from "@/lib/course-ad-landings/notifications";
import { attribution, consentVersion, freeChatUrl, landingPath, landingTrackingQuery, paidChannel } from "@/lib/course-ad-landings/model";
import { callbackPath, cookieName, kakaoApplicant, readIntent } from "@/lib/course-ad-landings/oauth";
import { landingOrigin, publicLanding } from "@/lib/course-ad-landings/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { warmupCallback } from "@/lib/warmup/public-server";
import { formatOrderStudentPhone } from "@/lib/course-orders/student-roster";

export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams;
  if (query.get("state")?.startsWith("warmup.")) return warmupCallback(request);
  const intent = readIntent(request.cookies.get(cookieName)?.value || "", query.get("state") || "");
  if (!intent) return new Response("신청 시간이 만료되었습니다. 광고 랜딩페이지에서 다시 신청해 주세요.", { status: 400, headers: { "Cache-Control": "no-store" } });
  const origin = intent.origin || landingOrigin();
  const url = new URL(landingPath(intent.courseId, intent.variant), origin);
  const tracking = landingTrackingQuery({ channel: intent.campaign, media: intent.placement });
  if (intent.campaign === paidChannel) url.search = tracking.toString();
  const ad = attribution(intent.variant, url.searchParams);
  let result = "cancelled";
  let chat = "";
  const code = query.get("code");
  if (code && !query.has("error")) {
    try {
      const open = await publicLanding(intent.courseId, intent.variant);
      const profile = open && await kakaoApplicant(code, origin);
      if (profile) {
        const admin = createAdminClient();
        const { data: inserted, error } = await admin.from("course_ad_applications").upsert({
          ...profile, phone: formatOrderStudentPhone(profile.phone), course_id: intent.courseId, variant: intent.variant, source: ad.source, medium: ad.medium,
          campaign: ad.campaign, placement: ad.placement, marketing_consent: intent.marketing, consent_version: consentVersion,
        }, { onConflict: "course_id,kakao_id", ignoreDuplicates: true }).select("variant,applied_at");
        result = error ? "failed" : "complete";
        if (!error && inserted?.[0]?.variant === intent.variant) {
          const appliedAt = inserted[0].applied_at;
          after(() => notifyLandingApplicant(intent.courseId, profile, appliedAt));
        }
      } else result = "missing";
    } catch { result = "failed"; }
  }
  if (result === "complete") {
    url.searchParams.set("applied", "1");
    // A missing chat link must not turn a saved application into a failure.
    try {
      const { data } = await createAdminClient().from("courses").select("free_kakao_room_1_short_link")
        .eq("id", intent.courseId).maybeSingle();
      chat = freeChatUrl(data?.free_kakao_room_1_short_link);
    } catch { chat = ""; }
  }
  const response = NextResponse.redirect(url, 303);
  const options = { path: url.pathname, httpOnly: true, secure: true, sameSite: "lax" } as const;
  response.cookies.set("course_ad_result", result, { ...options, maxAge: result === "complete" ? 600 : 30 });
  response.cookies.set("course_ad_chat", chat, { ...options, maxAge: chat ? 600 : 0 });
  response.cookies.set(cookieName, "", { path: callbackPath, maxAge: 0 });
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}
