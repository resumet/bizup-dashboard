import { cache } from "react";
import { notFound } from "next/navigation";
import { formatLandingSchedule, isVariant } from "@/lib/course-ad-landings/model";
import { PublicAdLanding, type LandingPageProps } from "@/components/course-operations/public-ad-landing";
import { getPublicData } from "../../../../../backend";

const loadLanding = cache(async (courseId: string, variant: string) => {
  if (!isVariant(variant)) notFound();
  const data = await getPublicData<Parameters<typeof PublicAdLanding>[0]["landing"]>(
    "ad-landings/" + encodeURIComponent(courseId) + "/" + variant
  );
  if (!data) notFound();
  return data;
});

export async function generateMetadata({params}: LandingPageProps) {
  const { courseId, variant } = await params;
  const { name, webinarAt } = await loadLanding(courseId, variant);
  const description = formatLandingSchedule(webinarAt) || "웨비나 일정 미정";
  return { title: name, description, openGraph: { title: name, description } };
}

export default async function Page({params, searchParams}: LandingPageProps) {
  const { courseId, variant } = await params;
  if (!isVariant(variant)) notFound();
  const data = await loadLanding(courseId, variant);
  return <PublicAdLanding landing={data} courseId={courseId} variant={variant} query={await searchParams} />;
}
