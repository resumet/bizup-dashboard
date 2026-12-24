import type { Metadata } from "next";
import { DraftEditor } from "./draft-editor";

export const metadata: Metadata = {
  title: "이메일 초안 편집 · 비즈업클래스",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function Page({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  const { courseId } = await params;
  return <DraftEditor key={courseId} courseId={courseId} />;
}
