export function GET() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
  return new Response(`window.__PAGE_MAKER__=${JSON.stringify({ supabaseUrl, supabaseAnonKey })};`, {
    headers: { "Content-Type": "application/javascript; charset=utf-8", "Cache-Control": "private, no-store" },
  });
}
