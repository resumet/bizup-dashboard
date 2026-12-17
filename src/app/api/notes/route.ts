import { changeNote } from "@/lib/notes/server";

export async function POST(request: Request) { return changeNote(request); }
