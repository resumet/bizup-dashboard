import { kakaoReady, publicLanding, publicLandingOrigin } from "@/lib/course-ad-landings/server";

export async function GET(_request: Request, { params }: { params: Promise<{ courseId: string; variant: string }> }) {
  const { courseId, variant } = await params;
  const landing = await publicLanding(courseId, variant);
  if (!landing) return new Response(null, { status: 404 });
  return Response.json({ ...landing, ready: kakaoReady(), applicationOrigin: publicLandingOrigin() }, {
    headers: { "Cache-Control": "no-store" },
  });
}
