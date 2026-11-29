import { cookies, headers } from "next/headers";
import { notFound } from "next/navigation";
import type { Metadata } from "next";

import { DocumentRenderer } from "@/components/course-documents/document-renderer";
import { LeadGateForm } from "@/components/course-documents/lead-gate-form";
import { unlockCookieName, verifyUnlockToken } from "@/lib/course-documents/server";
import { getLeadGatePreviewBlocks, splitDocumentAtLeadGate } from "@/lib/course-documents/validation";
import { getPublishedArticleInfo, getPublishedCourseDocument } from "@/lib/course-documents/public-share";
import { instagramShareMetadata } from "@/lib/course-documents/share-metadata";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ slug: string }> };
const linkPreviewAgent = /(?:^|[\s;(])(?:kakaotalk-scrap|facebookexternalhit|Slackbot-LinkExpanding|Discordbot|Twitterbot|LinkedInBot)(?=[/\s;)]|$)/i;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const result = await getPublishedArticleInfo(slug);
  return instagramShareMetadata(result?.course ?? null, `/article/${encodeURIComponent(slug)}/share-image`);
}

export default async function PublicCourseDocumentPage({ params }: Props) {
  const { slug } = await params;
  if (linkPreviewAgent.test((await headers()).get("user-agent") ?? "")) {
    const info = await getPublishedArticleInfo(slug);
    if (!info) notFound();
    return <main><h1>{info.course.name}</h1></main>;
  }

  const result = await getPublishedCourseDocument(slug);
  if (!result) notFound();
  const { document, course } = result;
  const cookieStore = await cookies();
  const unlocked = verifyUnlockToken(cookieStore.get(unlockCookieName(document.id))?.value, document.id);
  const split = splitDocumentAtLeadGate(document.content, document.leadGateEnabled, document.leadGateAfterBlockId);
  const gated = document.leadGateEnabled && split.lockedBlocks.length > 0 && !unlocked;

  return (
    <main className="min-h-screen bg-[#faf9f7] text-[#1d1d1f]">
      <header className="border-b border-black/10 bg-white/90">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between px-5">
          <span className="truncate font-semibold">{course?.name ?? "강의"}</span>
          <span className="text-sm text-black/55">{document.instructorName}</span>
        </div>
      </header>
      <article className="mx-auto max-w-3xl px-5 py-12 sm:py-16">
        <h1 className="mb-5 text-4xl font-bold tracking-tight text-balance sm:text-5xl">{document.title}</h1>
        <p className="mb-10 text-sm text-black/50">
          {document.publishedAt
            ? new Intl.DateTimeFormat("ko-KR", { dateStyle: "long", timeZone: "Asia/Seoul" }).format(new Date(document.publishedAt))
            : ""}
        </p>
        <DocumentRenderer blocks={gated ? split.publicBlocks : document.content} articleSlug={slug} />
        {gated ? (
          <LeadGateForm slug={slug}>
            <DocumentRenderer blocks={getLeadGatePreviewBlocks(split.lockedBlocks)} />
          </LeadGateForm>
        ) : null}
      </article>
    </main>
  );
}
