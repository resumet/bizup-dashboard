import { NextRequest, NextResponse } from "next/server";

export function proxy(request: NextRequest) {
  if (request.method === "POST" && request.headers.get("origin") !== request.nextUrl.origin) {
    return new Response("랜딩페이지에서 다시 신청해 주세요.", { status: 403 });
  }
  return NextResponse.next();
}

export const config = { matcher: ["/api/public/ad-landings/:courseId/:variant/metrics", "/api/public/attendance/:bookId", "/api/public/warmup/:path*"] };
