import type { Dashboard } from "./dashboard";

// Only keep the most recent navigation intent, never persist recipient data.
let pending: { id: string; request: Promise<Dashboard | null> } | undefined;

export function preloadEmailDashboard(id: string) {
  if (pending?.id === id) return;
  const request = fetch("/api/email-nurturing/" + encodeURIComponent(id), { cache: "no-store" })
    .then(response => response.ok ? response.json() as Promise<Dashboard> : null)
    .catch(() => null);
  pending = { id, request };
  setTimeout(() => {
    if (pending?.request === request) pending = undefined;
  }, 8000);
}

export async function takeEmailDashboard(id: string, viewer: string) {
  if (!viewer || pending?.id !== id) return null;
  const { request } = pending;
  pending = undefined;
  const data = await request;
  return data?.course.id === id && data.testEmail === viewer ? data : null;
}
