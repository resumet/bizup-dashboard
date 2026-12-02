import { z } from "zod";
import { noteContext, noteFailure } from "@/lib/notes/server";

export async function GET(request: Request, { params }: { params: Promise<{ id: string; index: string }> }) {
  try {
    const { id, index } = await params;
    const q = new URL(request.url).searchParams;
    if (!z.uuid().safeParse(id).success || !/^\d{1,3}$/.test(index) || !z.uuid().safeParse(q.get("course")).success ||
        !z.iso.datetime({ offset: true }).safeParse(q.get("version")).success) return new Response(null, { status: 404 });
    const ctx = await noteContext();
    const { data, error } = await ctx.db.from("workspace_notes").select(`src:blocks->${Number(index)}->>src`)
      .eq("workspace_id", ctx.workspace).eq("id", id).eq("course_id", q.get("course")).eq("updated_at", q.get("version")).maybeSingle();
    if (error) throw error;
    const src = (data as { src?: string } | null)?.src;
    const prefix = "data:image/webp;base64,";
    if (!src?.startsWith(prefix)) return new Response(null, { status: 404 });
    return new Response(Buffer.from(src.slice(prefix.length), "base64"), { headers: { "Content-Type": "image/webp", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
  } catch (error) { return noteFailure(error); }
}
