import { NextRequest, NextResponse } from "next/server";
import { attribution, consentVersion, landingPath, landingTrackingQuery, paidChannel } from "@/lib/course-ad-landings/model";
import { callbackPath, cookieName, kakaoApplicant, readIntent } from "@/lib/course-ad-landings/oauth";
import { landingOrigin, publicLanding } from "@/lib/course-ad-landings/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { attendanceCallback } from "@/lib/course-attendance/oauth";

export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams;
  if (query.get("state")?.startsWith("attendance.")) return attendanceCallback(request);
  const intent = readIntent(request.cookies.get(cookieName)?.value || "", query.get("state") || "");
  if (!intent) return new Response("신청 시간이 만료되었습니다. 광고 랜딩페이지에서 다시 신청해 주세요.", { status: 400, headers: { "Cache-Control": "no-store" } });
  const origin = intent.origin || landingOrigin();
  const url = new URL(landingPath(intent.courseId, intent.variant), origin);
  const tracking = landingTrackingQuery({ channel: intent.campaign, media: intent.placement });
  if (intent.campaign === paidChannel) url.search = tracking.toString();
  const ad = attribution(intent.variant, url.searchParams);
  let result = "cancelled";
  const code = query.get("code");
  if (code && !query.has("error")) {
    try {
      const open = await publicLanding(intent.courseId, intent.variant);
      const profile = open && await kakaoApplicant(code, origin);
      if (profile) {
        const { error } = await createAdminClient().from("course_ad_applications").upsert({
          ...profile, course_id: intent.courseId, variant: intent.variant, source: ad.source, medium: ad.medium,
          campaign: ad.campaign, placement: ad.placement, marketing_consent: intent.marketing, consent_version: consentVersion,
        }, { onConflict: "course_id,kakao_id", ignoreDuplicates: true });
        result = error ? "failed" : "complete";
      } else result = "missing";
    } catch { result = "failed"; }
  }
  const response = NextResponse.redirect(url, 303);
  response.cookies.set("course_ad_result", result, { path: url.pathname, httpOnly: true, secure: true, sameSite: "lax", maxAge: 30 });
  response.cookies.set(cookieName, "", { path: callbackPath, maxAge: 0 });
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}
