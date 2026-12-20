import type { NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { NextResponse } from "next/server";

import { refreshSupabaseSession } from "@/lib/supabase/proxy";
import { getAuthenticatedUser } from "@/lib/supabase/auth";

export async function proxy(request: NextRequest) {
  const response = await refreshSupabaseSession(request);
  if (!["/editor", "/editor/", "/editor/index.html"].includes(request.nextUrl.pathname)) return response;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return new NextResponse("Supabase configuration is missing", { status: 503 });
  const supabase = createServerClient(url, key, { cookies: { getAll: () => request.cookies.getAll(), setAll: () => {} } });
  const user = await getAuthenticatedUser(supabase);
  if (!user) {
    const login = new URL("/login", request.url);
    login.searchParams.set("next", "/editor/");
    return NextResponse.redirect(login);
  }
  const { data: membership, error } = await supabase.from("workspace_members").select("workspace_id").eq("user_id", user.id).limit(1);
  if (error || !membership?.length) return new NextResponse("Forbidden", { status: 403 });
  return response;
}

export const config = {
  // The search route verifies the live account and refreshes its own SSR cookies.
  matcher: [
    "/((?!api/search/?$|_next/static|_next/image|favicon.ico|.well-known/workflow/|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
