import { changeNote, listNotes, noteContext, noteFailure, notesResponse } from "@/lib/notes/server";

export async function POST(request: Request) { return changeNote(request); }
export async function GET(request: Request) {
  try {
    const q = new URL(request.url).searchParams.get("q")?.trim() ?? "";
    return notesResponse({ notes: q ? await listNotes(await noteContext(), q.slice(0, 200)) : [] });
  } catch (error) { return noteFailure(error); }
}
