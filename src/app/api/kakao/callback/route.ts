import { NextRequest } from "next/server";
import { warmupCallback } from "@/lib/warmup/public-server";

export async function GET(request: NextRequest) {
  if (request.nextUrl.searchParams.get("state")?.startsWith("warmup.")) return warmupCallback(request);
  return new Response(null,{status:410});
}
