import localFont from "next/font/local";
import { CompanyFooter } from "@/components/course-operations/company-footer";
import { sortByNearestWebinar } from "@/lib/course-operations/webinar-proximity";
import { getPublicData } from "../backend";
import content from "./home-content.json";
import { Storefront } from "./storefront";
import styles from "./home.module.css";

export const dynamic = "force-dynamic";

const font = localFont({
  src: "../../../public/editor/assets/PretendardVariable-CJuje-Rk.woff2",
  weight: "100 900",
});

async function publishedCard(course: (typeof content.courses)[number]) {
  try {
    const landing = await getPublicData<{
      name: string;
      webinarAt: string | null;
    }>("ad-landings/" + course.id + "/domestic");
    if (!landing?.name) return null;
    return {
      ...course,
      title: landing.name,
      webinarAt: landing.webinarAt ?? course.webinarAt,
    };
  } catch {
    console.warn("국내매체용 랜딩 조회 실패", course.id);
    return null;
  }
}

export default async function Home() {
  const cards = await Promise.all(content.courses.map(publishedCard));
  const data = {
    ...content,
    courses: sortByNearestWebinar(cards.filter((card) => card !== null)),
  };
  return (
    <div className={font.className + " " + styles.home}>
      <Storefront data={data} origin="https://www.bizupclass.com" />
      <CompanyFooter />
    </div>
  );
}
