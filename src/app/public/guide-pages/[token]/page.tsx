import { notFound } from "next/navigation";
import { DocumentRenderer } from "@/components/course-documents/document-renderer";
import { findPublicGuide } from "@/lib/guide-pages/server";
import { guideShareMetadata } from "@/lib/guide-pages/share-card";
import { GuideHtmlFrame } from "@/components/guide-pages/guide-html-frame";

export const dynamic = "force-dynamic";
export async function generateMetadata({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const page = await findPublicGuide(token);
  if (!page) notFound();
  return guideShareMetadata(page, token);
}

export default async function PublicGuidePage({ params }: { params: Promise<{ token: string }> }) {
  const page = await findPublicGuide((await params).token);
  if (!page) notFound();
  if (page.html !== null) return <main className="flex h-dvh flex-col">
    <h1 className="shrink-0 break-words border-b px-6 py-4 text-3xl font-bold">{page.title}</h1>
    <GuideHtmlFrame title={page.title} html={page.html} className="min-h-0 w-full flex-1 border-0 bg-white" />
  </main>;
  return <main className="mx-auto max-w-3xl px-6 py-14 sm:px-10 sm:py-20">
    <article>
      <h1 className="mb-10 break-words border-b pb-7 text-4xl font-bold tracking-tight sm:text-5xl">{page.title}</h1>
      <DocumentRenderer blocks={page.content} />
    </article>
  </main>;
}
