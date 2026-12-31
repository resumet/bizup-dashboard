import { AdLandingContent } from "./ad-landing-content";
import { signupLink, signupSource, landingTrackingQuery, type Variant } from "@/lib/course-ad-landings/model";

type Query = Record<string, string | string[] | undefined>;
export type LandingPageProps = { params: Promise<{ courseId: string; variant: string }>; searchParams: Promise<Query> };
export function PublicAdLanding({ landing, courseId, variant, query }: {
  landing: { signupUrl?: string; signupSource?: string | null; name: string; images: string[]; notice: string; youtubeUrl?: string; coverUrl?: string; instructorName?: string | null; webinarAt?: string | null }; courseId: string; variant: Variant; query: Query;
}) {
  const tracking = landingTrackingQuery(query);
  const source = signupSource(variant,landing.signupSource,tracking);
  return <main className="mx-auto max-w-2xl bg-background">
    <AdLandingContent {...landing} tracking={{courseId,source}} signupHref={signupLink(landing.signupUrl ?? "",source)} />
  </main>;
}
