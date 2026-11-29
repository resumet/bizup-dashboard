"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { CommonLink } from "@/lib/admin/common-links";
import type { DashboardCourseSearchItem, DashboardMenuCustomKeywords } from "@/lib/dashboard/menu-search";

type SearchData = {
  courses: DashboardCourseSearchItem[];
  customKeywords: DashboardMenuCustomKeywords;
};

const FRESH_FOR_MS = 5 * 60_000;

function useMenuResource<T>(url: string) {
  const [data, setData] = useState<T | null>(null);
  const [status, setStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const request = useRef<AbortController | null>(null);
  const freshUntil = useRef(0);

  useEffect(() => () => request.current?.abort(), []);

  function invalidate() {
    request.current?.abort();
    request.current = null;
    freshUntil.current = 0;
    setData(null);
    setStatus("idle");
  }

  async function load() {
    if (request.current || Date.now() < freshUntil.current) return;
    const controller = new AbortController();
    request.current = controller;
    setData(null);
    setStatus("loading");
    try {
      const response = await fetch(url, { cache: "no-store", signal: controller.signal });
      if (!response.ok) throw new Error();
      const value = await response.json() as T;
      if (controller.signal.aborted) return;
      freshUntil.current = Date.now() + FRESH_FOR_MS;
      setData(value);
      setStatus("ready");
    } catch {
      if (!controller.signal.aborted) {
        setData(null);
        setStatus("error");
      }
    } finally {
      if (request.current === controller) request.current = null;
    }
  }

  return { data, status, load, invalidate };
}

const MenuDataContext = createContext<{
  search: ReturnType<typeof useMenuResource<SearchData>>;
  links: ReturnType<typeof useMenuResource<{ links: CommonLink[] }>>;
} | null>(null);

export function MenuDataProvider({ children }: { children: ReactNode }) {
  const search = useMenuResource<SearchData>("/api/dashboard/global-search");
  const links = useMenuResource<{ links: CommonLink[] }>("/api/common-links");
  return <MenuDataContext.Provider value={{ search, links }}>{children}</MenuDataContext.Provider>;
}

export function useMenuData() {
  const value = useContext(MenuDataContext);
  if (!value) throw new Error("MenuDataProvider is required");
  return value;
}
