import { ArrowUpRight, BookOpen, ChevronDown, Info, List, MessageCircle } from "lucide-react";
import { webLink } from "@/lib/post-sales/model";
import type { ReplayGuide } from "@/lib/replay-guide/model";
import styles from "./guide.module.css";

function sectionAnchor(id: string) {
  return `guide-section-${id}`;
}

type ViewProps = { draft: ReplayGuide; activeSectionId?: string | null };

function GuideHeading({ title, active }: { title: string; active?: boolean }) {
  return <header className={styles.cover} aria-current={active || undefined}>
    <BookOpen aria-hidden="true" className={styles.coverIcon} strokeWidth={1.4} />
    <h1>{title}</h1>
  </header>;
}

function GuideLink({ url }: { url: string }) {
  if (!webLink(url)) return null;
  return <a className={styles.resource} href={url} target="_blank" rel="noopener noreferrer">
    <span>{url}</span><ArrowUpRight size={16} aria-hidden="true" />
  </a>;
}

function GuideImages({ urls, alt }: { urls: string[]; alt: string }) {
  if (!urls.length) return null;
  return <div className={styles.images}>
    {urls.map((src, i) => (
      // Uploaded screenshots can come from external hosts and must retain their intrinsic proportions.
      // eslint-disable-next-line @next/next/no-img-element
      <img key={`${i}-${src}`} src={src} alt={`${alt} ${i + 1}`} loading="lazy" />
    ))}
  </div>;
}

function GuideSections({ draft, activeSectionId }: ViewProps) {
  return <div className={styles.sections}>
    {draft.sections.map((section, index) => <section key={section.id} className={styles.section}
      aria-current={activeSectionId === section.id || undefined}>
      <h2 id={sectionAnchor(section.id)} tabIndex={-1} className={styles.heading}>
        <span className={styles.number}>{String(index + 1).padStart(2, "0")}</span>
        <span>{section.heading}</span>
      </h2>
      <div className={styles.content}>
        {section.body && <p>{section.body}</p>}
        <GuideLink url={section.link} />
        <GuideImages urls={section.images} alt={`${section.heading} 화면`} />
        {section.note && <aside className={styles.note}><Info size={17} aria-hidden="true" />{section.note}</aside>}
        {!!section.questions?.length && <div className={styles.faq}>
          {section.questions.map(question => <div key={question.id} className={styles.answer}>
            <h3>{question.heading}</h3>
            {question.body && <p>{question.body}</p>}
            <GuideImages urls={question.images} alt={`${question.heading} 답변 이미지`} />
            <GuideLink url={question.link} />
          </div>)}
        </div>}
      </div>
    </section>)}
  </div>;
}

export function PublicGuideView({ draft }: { draft: ReplayGuide }) {
  const links = <ol className={styles.tocList}>
    {draft.sections.map((section, i) => <li key={section.id}>
      <a href={`#${encodeURIComponent(sectionAnchor(section.id))}`}>
        <span aria-hidden="true">{String(i + 1).padStart(2, "0")}</span>{section.heading}
      </a>
    </li>)}
  </ol>;
  return <article className={styles.layout}>
    <GuideHeading title={draft.title} />
    <aside className={styles.rail}>
      <nav aria-label="안내문 목차" className={styles.toc}>
        <details className="lg:hidden">
          <summary><List size={17} aria-hidden="true" />목차<ChevronDown size={16} aria-hidden="true" /></summary>
          {links}
        </details>
        <div className="hidden lg:block"><h2><List size={17} aria-hidden="true" />목차</h2>{links}</div>
      </nav>
      <a href="https://pf.kakao.com/_xomzxgn/chat" target="_blank" rel="noopener noreferrer" className={styles.contact}>
        <MessageCircle size={17} aria-hidden="true" />비즈업클래스 문의하기<ArrowUpRight size={16} aria-hidden="true" />
      </a>
    </aside>
    <GuideSections draft={draft} />
  </article>;
}

export function GuideView({ draft, activeSectionId }: ViewProps) {
  return <article className={styles.preview}>
    <GuideHeading title={draft.title} active={activeSectionId === null} />
    <GuideSections draft={draft} activeSectionId={activeSectionId} />
  </article>;
}
