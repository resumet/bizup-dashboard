import { changeNote } from "@/lib/notes/server";

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return changeNote(request, (await params).id);
}
export const DELETE = PATCH;
