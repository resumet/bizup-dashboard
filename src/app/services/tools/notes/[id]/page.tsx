import { notFound, redirect } from "next/navigation";
import { NoteWorkspace } from "@/components/notes/note-workspace";
import { getNote, noteContext, noteCourseChoices, NoteError } from "@/lib/notes/server";

export default async function NotePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await noteContext().catch((error) => {
    if (error instanceof NoteError && error.status === 401) redirect("/login");
    throw error;
  });
  const note = id === "new" ? null : await getNote(ctx, id);
  if (id !== "new" && !note) notFound();
  const canEdit = !note || ctx.admin || ctx.user.id === note.author_id;
  const courses = canEdit ? await noteCourseChoices(ctx) : [];
  return <NoteWorkspace key={id} note={note} canEdit={canEdit} courses={courses} />;
}
