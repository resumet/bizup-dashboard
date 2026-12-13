export const dashboardOrigin = new URL(process.env.LANDING_BACKEND_ORIGIN || "https://bizup-dashboard.vercel.app").origin;

export async function getPublicData<T>(path: string): Promise<T | null> {
  const response = await fetch(dashboardOrigin + "/api/public/" + path, { cache: "no-store", redirect: "error" });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error("공개 페이지를 불러오지 못했습니다.");
  return response.json();
}
