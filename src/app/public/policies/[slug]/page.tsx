import { PolicyDocument } from "@/components/course-operations/policy-document";
import { CompanyFooter } from "@/components/course-operations/company-footer";
import { notFound } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { landingPolicies } from "@/lib/landing-policies";

export const dynamic = "force-dynamic";

export default async function PolicyPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const policy = landingPolicies.find(item => item.slug === slug);
  if (!policy) notFound();
  const { data, error } = await createAdminClient().from("landing_policy_documents")
    .select("body").eq("slug", slug).single();
  if (error) throw error;
  return <>
    <main className="mx-auto max-w-3xl px-5 py-10">
      <PolicyDocument body={data.body} />
    </main>
    <CompanyFooter />
  </>;
}
