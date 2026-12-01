import type { Metadata } from "next";
import { SalesPageView } from "@/components/post-sales/sales-page";
import { getPublicSalesPage } from "@/lib/post-sales/public-cache";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ token: string }>; searchParams: Promise<{ view?: string | string[] }> };
export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const page = await getPublicSalesPage((await params).token);
  const paymentOnly = (await searchParams).view === "payment";
  return { title: page.title, description: paymentOnly ? "정규강의 일정 및 커리큘럼과 신용카드 무이자 할부 안내" : page.intro.slice(0, 150) || page.courseName, robots: { index: false, follow: false } };
}
export default async function PublicSalesPage({ params, searchParams }: Props) {
  return <main className="min-h-screen bg-stone-50 px-3 py-5 sm:px-6 sm:py-12">
    <SalesPageView page={await getPublicSalesPage((await params).token)} paymentOnly={(await searchParams).view === "payment"} />
  </main>;
}
