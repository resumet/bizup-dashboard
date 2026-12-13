import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { isVariant } from "@/lib/course-ad-landings/model";
import { PublicAdLanding, type LandingPageProps } from "@/components/course-operations/public-ad-landing";
import { dashboardOrigin, getPublicData } from "../../../../../backend";

export default async function Page({params, searchParams}: LandingPageProps) {
  const { courseId, variant } = await params;
  if (!isVariant(variant)) notFound();
  const data = await getPublicData<{ name: string; notice: string; images: string[]; ready: boolean; applicationOrigin: string }>(
    "ad-landings/" + encodeURIComponent(courseId) + "/" + variant
  );
  if (!data) notFound();
  const host = (await headers()).get("host");
  return <PublicAdLanding landing={data} ready={data.ready && new URL(data.applicationOrigin).host === host}
    courseId={courseId} variant={variant} query={await searchParams} dashboardOrigin={dashboardOrigin} />;
}
