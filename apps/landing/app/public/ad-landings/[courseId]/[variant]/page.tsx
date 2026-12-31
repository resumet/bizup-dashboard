import { landingTags } from "@/lib/course-ad-landings/gtm";
import { notFound } from "next/navigation";
import { isVariant } from "@/lib/course-ad-landings/model";
import { PublicAdLanding, type LandingPageProps } from "@/components/course-operations/public-ad-landing";
import { getPublicData } from "../../../../../backend";

export default async function Page({params, searchParams}: LandingPageProps) {
  const { courseId, variant } = await params;
  if (!isVariant(variant)) notFound();
  const data = await getPublicData<{ gtmContainerId?: string; name: string; notice: string; images: string[]; signupUrl: string; signupSource: string | null }>(
    "ad-landings/" + encodeURIComponent(courseId) + "/" + variant
  );
  if (!data) notFound();
  const tags = landingTags(data.gtmContainerId);
  return <>
    {tags && <noscript dangerouslySetInnerHTML={{__html:tags.fallback}} />}
    {tags && <script dangerouslySetInnerHTML={{__html:tags.loader}} />}
    <PublicAdLanding landing={data} courseId={courseId} variant={variant} query={await searchParams} />
  </>;
}
