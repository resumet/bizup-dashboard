import { notFound } from "next/navigation";
import { DocumentRenderer } from "@/components/course-documents/document-renderer";
import { findPublicGuide } from "@/lib/guide-pages/server";

export const dynamic = "force-dynamic";
export const metadata = { title: "안내 문서", robots: { index: false, follow: false } };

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
