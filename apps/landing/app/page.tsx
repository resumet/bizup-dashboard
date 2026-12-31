import localFont from "next/font/local";
import { CompanyFooter } from "@/components/course-operations/company-footer";
import { origin, parseHome } from "./home-data";
import fallback from "./home-fallback.json";
import { Storefront } from "./storefront";
import styles from "./home.module.css";

const font = localFont({
  src: "../../../public/editor/assets/PretendardVariable-CJuje-Rk.woff2",
  weight: "100 900",
});
export const revalidate = 300;

async function homeData() {
  try {
    const res = await fetch(origin + "/", {
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(7000),
    });
    if (!res.ok) throw new Error(String(res.status));
    const data = parseHome(await res.text());
    if (data.teachers.length && data.reviews.length) return data;
  } catch {
    /* Keep the public homepage available during source outages. */
  }
  console.warn(
    "비즈업클래스 메인 데이터를 불러오지 못해 저장된 화면을 사용합니다.",
  );
  return fallback;
}

export default async function Home() {
  return (
    <div className={font.className + " " + styles.home}>
      <Storefront data={await homeData()} origin={origin} />
      <CompanyFooter />
    </div>
  );
}
