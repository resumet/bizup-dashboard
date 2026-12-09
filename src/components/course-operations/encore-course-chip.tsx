export function EncoreCourseChip({ status }: { status?: string | null }) {
  if (status !== "encore") return null;
  return <span className="mr-1.5 inline-flex shrink-0 items-center whitespace-nowrap rounded-full bg-emerald-100 px-2 py-0.5 align-middle text-xs font-semibold leading-4 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">(앵콜)</span>;
}
