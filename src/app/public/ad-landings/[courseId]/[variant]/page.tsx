import { notFound, redirect } from "next/navigation";
import { cookies } from "next/headers";
import { PublicAdLanding, type LandingPageProps } from "@/components/course-operations/public-ad-landing";
import { isVariant, landingPath, landingTrackingQuery } from "@/lib/course-ad-landings/model";
import { kakaoReady, landingOrigin, publicLanding, publicLandingOrigin } from "@/lib/course-ad-landings/server";

export default async function AdLandingPage({ params, searchParams }: LandingPageProps) {
  const { courseId, variant } = await params;
  if (!isVariant(variant)) notFound();
  const query = await searchParams;
  if (publicLandingOrigin() !== landingOrigin() && !(await cookies()).has("course_ad_result")) {
    const destination = new URL(landingPath(encodeURIComponent(courseId), variant), publicLandingOrigin());
    destination.search = landingTrackingQuery(query).toString();
    redirect(destination.toString());
  }
  const landing = await publicLanding(courseId, variant);
  if (!landing) notFound();
  return <PublicAdLanding {...{ landing, courseId, variant, query }} ready={kakaoReady()} />;
}
