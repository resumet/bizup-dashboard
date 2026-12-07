import { notFound } from "next/navigation";
import { DocumentRenderer } from "@/components/course-documents/document-renderer";
import { findPublicGuide } from "@/lib/guide-pages/server";
import { guideShareMetadata } from "@/lib/guide-pages/share-card";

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
  return <main className="mx-auto max-w-3xl px-6 py-14 sm:px-10 sm:py-20">
    <article>
      <h1 className="mb-10 break-words border-b pb-7 text-4xl font-bold tracking-tight sm:text-5xl">{page.title}</h1>
      <DocumentRenderer blocks={page.content} />
    </article>
  </main>;
}
