import { getLandingGtm } from "@/lib/admin/landing-settings";

export const dynamic = "force-dynamic";
export async function GET() {
  const headers = { "Cache-Control": "no-store" };
  try {
    return Response.json({ containerId: await getLandingGtm() }, { headers });
  } catch {
    return Response.json({ containerId: "" }, { status: 503, headers });
  }
}
