import { NextRequest, NextResponse } from "next/server";
import { attribution, isVariant } from "@/lib/course-ad-landings/model";
import { callbackPath, cookieName, startIntent } from "@/lib/course-ad-landings/oauth";
import { kakaoReady, landingOrigin, publicLandingOrigin, publicLanding } from "@/lib/course-ad-landings/server";

export async function POST(request: NextRequest, { params }: { params: Promise<{ courseId: string; variant: string }> }) {
  const { courseId, variant } = await params;
  const origin = request.headers.get("origin");
  if (!origin || (origin !== landingOrigin() && origin !== publicLandingOrigin())) return new Response("운영 주소에서 다시 신청해 주세요.", { status: 403 });
  if (!isVariant(variant) || !await publicLanding(courseId, variant)) return new Response("접수가 종료되었습니다.", { status: 404 });
  if (!kakaoReady()) return new Response("카카오 신청 연결을 준비 중입니다.", { status: 503 });
  const form = await request.formData();
  const intent = startIntent({ origin, courseId, variant, ...attribution(variant, request.nextUrl.searchParams), marketing: form.get("marketing") === "on" });
  const response = NextResponse.redirect(intent.url, 303);
  response.cookies.set(cookieName, intent.cookie, { httpOnly: true, secure: true, sameSite: "lax", path: callbackPath, maxAge: 600 });
  response.headers.set("Cache-Control", "no-store");
  return response;
}
