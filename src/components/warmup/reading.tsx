import { DocumentRenderer } from "@/components/course-documents/document-renderer";
import type { Reading } from "@/lib/warmup/model";

export function ReadingArticle({ reading }: { reading: Reading }) {
  return <article className="min-w-0 break-keep py-6 text-base text-foreground [overflow-wrap:anywhere]">
    <h1 className="mb-7 text-balance text-3xl font-bold leading-tight tracking-tight">{reading.title}</h1>
    <DocumentRenderer blocks={reading.content} />
  </article>;
}
