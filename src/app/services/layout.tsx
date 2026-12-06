import type { ReactNode } from "react";
import { redirect } from "next/navigation";

import { NavigationPerformanceReporter } from "@/components/performance/navigation-performance-reporter";
import { getCurrentUser } from "@/lib/supabase/current-user";

export default async function ServicesLayout({ children }: { children: ReactNode }) {
  const user = await getCurrentUser();

  if (!user) redirect("/login");

  return (
    <>
      <NavigationPerformanceReporter />
      {children}
    </>
  );
}
