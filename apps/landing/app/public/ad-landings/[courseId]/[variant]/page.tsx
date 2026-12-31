import { cache } from "react";
import { landingTags } from "@/lib/course-ad-landings/gtm";
import { notFound } from "next/navigation";
import { formatLandingSchedule, isVariant } from "@/lib/course-ad-landings/model";
import { PublicAdLanding, type LandingPageProps } from "@/components/course-operations/public-ad-landing";
import { getPublicData } from "../../../../../backend";

const loadLanding = cache(async (courseId: string, variant: string) => {
  if (!isVariant(variant)) notFound();
  const data = await getPublicData<Parameters<typeof PublicAdLanding>[0]["landing"] & {gtmContainerId?: string}>(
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
  const tags = landingTags(data.gtmContainerId);
  return <>
    {tags && <noscript dangerouslySetInnerHTML={{__html:tags.fallback}} />}
    {tags && <script dangerouslySetInnerHTML={{__html:tags.loader}} />}
    <PublicAdLanding landing={data} courseId={courseId} variant={variant} query={await searchParams} />
  </>;
}
