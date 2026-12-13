import { notFound, redirect } from "next/navigation";
import { cookies } from "next/headers";
import { PublicAdLanding, type LandingPageProps } from "@/components/course-operations/public-ad-landing";
import { isVariant, landingPath } from "@/lib/course-ad-landings/model";
import { kakaoReady, landingOrigin, publicLanding, publicLandingOrigin } from "@/lib/course-ad-landings/server";

export default async function AdLandingPage({ params, searchParams }: LandingPageProps) {
  const { courseId, variant } = await params;
  if (!isVariant(variant)) notFound();
  const query = await searchParams;
  if (publicLandingOrigin() !== landingOrigin() && !(await cookies()).has("course_ad_result")) {
    const destination = new URL(landingPath(encodeURIComponent(courseId), variant), publicLandingOrigin());
    for (const [key, values] of Object.entries(query)) {
      for (const value of Array.isArray(values) ? values : [values]) {
        if (value !== undefined) destination.searchParams.append(key, value);
      }
    }
    redirect(destination.toString());
  }
  const landing = await publicLanding(courseId, variant);
  if (!landing) notFound();
  return <PublicAdLanding {...{ landing, courseId, variant, query }} ready={kakaoReady()} />;
}
