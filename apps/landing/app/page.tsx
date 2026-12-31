import localFont from "next/font/local";
import { CompanyFooter } from "@/components/course-operations/company-footer";
import { sortByNearestWebinar } from "@/lib/course-operations/webinar-proximity";
import content from "./home-content.json";
import { Storefront } from "./storefront";
import styles from "./home.module.css";

const font = localFont({
  src: "../../../public/editor/assets/PretendardVariable-CJuje-Rk.woff2",
  weight: "100 900",
});
export default function Home() {
  const data = { ...content, courses: sortByNearestWebinar(content.courses) };
  return (
    <div className={font.className + " " + styles.home}>
      <Storefront data={data} origin="https://www.bizupclass.com" />
      <CompanyFooter />
    </div>
  );
}
