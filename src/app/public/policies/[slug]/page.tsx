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
  const [heading, ...lines] = String(data.body).trim().split(/\r?\n/);
  const body = lines.join("\n").trim();
  return <>
    <main className="mx-auto max-w-3xl px-5 py-10">
    <h1 className="mb-6 text-2xl font-bold">{heading}</h1>
    <article className="whitespace-pre-wrap break-words text-sm leading-7">
      {body.split(/(\[[^\]\n]+\]\((?:https?:\/\/|mailto:)[^\s)]+\))/gi).map((part, index) => {
        const link = /^\[([^\]]+)\]\(((?:https?:\/\/|mailto:)[^\s)]+)\)$/i.exec(part);
        return link ? <a key={index} className="underline" href={link[2]}>{link[1]}</a> : part.replaceAll("\\~", "~");
      })}
    </article>
    </main>
    <CompanyFooter />
  </>;
}
