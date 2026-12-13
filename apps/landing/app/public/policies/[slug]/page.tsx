import { notFound } from "next/navigation";
import { CompanyFooter } from "@/components/course-operations/company-footer";
import { PolicyDocument } from "@/components/course-operations/policy-document";
import { landingPolicies } from "@/lib/landing-policies";
import { getPublicData } from "../../../../backend";

export default async function PolicyPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!landingPolicies.some(policy => policy.slug === slug)) notFound();
  const data = await getPublicData<{ body: string }>("landing-policies/" + slug);
  if (!data) notFound();
  return <><main className="mx-auto max-w-3xl px-5 py-10"><PolicyDocument body={data.body} /></main><CompanyFooter /></>;
}
