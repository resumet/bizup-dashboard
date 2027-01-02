import styles from "./panel.module.css";
import { SummaryLoading } from "./summary-loading";

export default function Loading() {
  return <main className={styles.panel}>
    <h1 className="text-xl font-bold">이메일 육성</h1>
    <SummaryLoading />
  </main>;
}
