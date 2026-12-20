import { notFound } from "next/navigation";
import Link from "next/link";
import { getPublicData } from "../../../backend";
import type { PublicBook } from "@/lib/course-attendance/model";
import { AttendanceForm } from "./attendance-form";

export const metadata = { title: "강의 출석부 | 비즈업클래스", robots: { index: false, follow: false } };

export default async function AttendancePage({ params, searchParams }: {
  params: Promise<{ bookId: string }>; searchParams: Promise<{ step?: string }>;
}) {
  const { bookId } = await params;
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(bookId)) notFound();
  const book = await getPublicData<PublicBook>("attendance/" + bookId);
  if (!book) notFound();
  const { step } = await searchParams;
  return <main className="min-h-dvh bg-slate-50 px-4 py-10 text-slate-950 sm:py-20">
    <section className="mx-auto max-w-md rounded-2xl border bg-white p-6 shadow-sm sm:p-8">
      <h1 className="break-keep text-2xl font-bold leading-snug [overflow-wrap:anywhere]">{book.title} · {book.round}차 출석</h1>
      {book.notice && <p className="mt-6 whitespace-pre-wrap rounded-xl bg-slate-50 p-4 text-sm leading-6 [overflow-wrap:anywhere]">{book.notice}</p>}
      <AttendanceForm key={step} bookId={bookId} ready={book.ready} step={step} />
    </section>
    <footer className="mt-6 text-center text-xs text-slate-500">비즈업클래스 · <Link className="underline" href="/public/policies/privacy">개인정보 보호방침</Link></footer>
  </main>;
}
