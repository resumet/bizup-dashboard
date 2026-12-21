import { notFound } from "next/navigation";

import { getPublicData } from "../../../backend";
import type { PublicBook } from "@/lib/course-attendance/model";
import { AttendanceForm } from "@/components/course-operations/attendance-form";

export const metadata = { title: "강의 출석부 | 비즈업클래스", robots: { index: false, follow: false } };

export default async function AttendancePage({ params }: {
  params: Promise<{ bookId: string }>;
}) {
  const { bookId } = await params;
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(bookId)) notFound();
  const book = await getPublicData<PublicBook>("attendance/" + bookId);
  if (!book) notFound();
  return <AttendanceForm key={bookId} bookId={bookId} book={book} />;
}
