import { createAdminClient } from "@/lib/supabase/admin";
import { landingPolicies } from "@/lib/landing-policies";

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!landingPolicies.some(policy => policy.slug === slug)) return new Response(null, { status: 404 });
  const { data, error } = await createAdminClient().from("landing_policy_documents").select("body").eq("slug", slug).single();
  if (error) throw error;
  return Response.json(data, { headers: { "Cache-Control": "no-store" } });
}
