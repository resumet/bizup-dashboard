import { redirect } from "next/navigation";

export default async function WebinarInformationPage({ params }: PageProps<"/services/webinar-information/[courseId]">) {
  const { courseId } = await params;
  redirect(`/services/course-webinars/${encodeURIComponent(courseId)}`);
}
