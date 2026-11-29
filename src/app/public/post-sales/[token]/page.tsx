import type { Metadata } from "next";
import { SalesPageView } from "@/components/post-sales/sales-page";
import { getPublicSalesPage } from "@/lib/post-sales/public-cache";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ token: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const page = await getPublicSalesPage((await params).token);
  return { title: page.title, description: page.intro.slice(0, 150) || page.courseName, robots: { index: false, follow: false } };
}
export default async function PublicSalesPage({ params }: Props) {
  return <main className="min-h-screen bg-stone-50 px-3 py-5 sm:px-6 sm:py-12"><SalesPageView page={await getPublicSalesPage((await params).token)} /></main>;
}
