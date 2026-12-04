import Image from "next/image";
import {
  overviewRows,
  receiptCaption,
  tripFooter,
  type TripDocument,
} from "@/lib/business-trip-reports/document";

export function TripDocumentView({
  document: doc,
  finalCost,
  imageUrl,
}: {
  document: TripDocument;
  finalCost: number;
  imageUrl: (image: string) => string;
}) {
  return (
    <article className="space-y-7 rounded-xl border bg-white p-5 text-slate-900 shadow-sm sm:p-8">
      <h2 className="border-b pb-4 text-xl font-semibold">국내출장보고서</h2>
      <section>
        <h3 className="mb-3 font-semibold">1. 출장개요</h3>
        <dl className="divide-y border-y">
          {overviewRows(doc, finalCost).map(([label, value]) => (
            <div
              key={label}
              className="grid grid-cols-[5rem_1fr] gap-3 py-2 text-sm"
            >
              <dt className="text-slate-600">{label}</dt>
              <dd className="whitespace-pre-wrap break-words">
                {value || "—"}
              </dd>
            </div>
          ))}
        </dl>
      </section>
      <section>
        <h3 className="mb-3 font-semibold">2. 경비 영수증</h3>
        {doc.receipts.length ? (
          doc.receipts.map((r, i) => (
            <figure key={i} className="mb-4 space-y-2">
              <figcaption className="break-words text-sm font-medium">
                {receiptCaption(r, i)}
              </figcaption>
              {r.image && (
                <Image
                  unoptimized
                  src={imageUrl(r.image)}
                  width={760}
                  height={800}
                  alt={`${r.label || "경비"} 영수증`}
                  className="max-h-[32rem] w-auto max-w-full rounded border object-contain"
                />
              )}
            </figure>
          ))
        ) : (
          <p className="text-sm text-slate-500">첨부된 영수증이 없습니다.</p>
        )}
      </section>
      <footer className="border-t pt-4 text-sm">{tripFooter}</footer>
    </article>
  );
}
