import { DocumentRenderer } from "@/components/course-documents/document-renderer";
import type { Reading } from "@/lib/warmup/model";

export function ReadingArticle({ reading }: { reading: Reading }) {
  return <article className="campaign-reading min-w-0 py-6 text-foreground">
    <h1 className="document-title">{reading.title}</h1>
    <DocumentRenderer blocks={reading.content} />
  </article>;
}
