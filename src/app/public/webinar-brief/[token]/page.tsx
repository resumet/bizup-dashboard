import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { WebinarBrief } from "@/components/course-operations/webinar-brief";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "통합 진행정보", robots: { index: false, follow: false }, referrer: "no-referrer",
};

export default async function PublicWebinarBriefPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!z.uuid().safeParse(token).success) notFound();
  return <WebinarBrief access={{ token }} />;
}
