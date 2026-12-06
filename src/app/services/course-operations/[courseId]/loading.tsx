import { ServiceRouteSkeleton } from "@/components/layout/service-route-skeleton";

// Shows immediately when opening a course from the list, instead of keeping
// the previous screen frozen while the detail page renders on the server.
export default function CourseDetailLoading() {
  return <ServiceRouteSkeleton />;
}
