import { notFound, redirect } from "next/navigation";
import { PublicAdLanding, type LandingPageProps } from "@/components/course-operations/public-ad-landing";
import { isVariant, landingPath, landingTrackingQuery } from "@/lib/course-ad-landings/model";
import { landingOrigin, publicLanding, publicLandingOrigin } from "@/lib/course-ad-landings/server";

export default async function AdLandingPage({ params, searchParams }: LandingPageProps) {
  const { courseId, variant } = await params;
  if (!isVariant(variant)) notFound();
  const query = await searchParams;
  if (publicLandingOrigin() !== landingOrigin()) {
    const destination = new URL(landingPath(encodeURIComponent(courseId), variant), publicLandingOrigin());
    destination.search = landingTrackingQuery(query).toString();
    redirect(destination.toString());
  }
  const landing = await publicLanding(courseId, variant);
  if (!landing) notFound();
  return <PublicAdLanding {...{ landing, courseId, variant, query }} />;
}
