import { webLink } from "@/lib/post-sales/model";
import type { ReplayGuide } from "@/lib/replay-guide/model";

function sectionAnchor(id: string) {
  return `guide-section-${id}`;
}

export function PublicGuideView({ draft }: { draft: ReplayGuide }) {
  const links = <ol className="list-decimal space-y-1 pl-5 marker:text-muted-foreground">
    {draft.sections.map(section => <li key={section.id}>
      <a href={`#${encodeURIComponent(sectionAnchor(section.id))}`}
        className="block rounded px-1 py-1.5 text-sm leading-5 [overflow-wrap:anywhere] hover:bg-muted hover:underline focus-visible:outline-2">
        {section.heading}
      </a>
    </li>)}
  </ol>;

  return <div className="mx-auto grid max-w-3xl gap-4 lg:max-w-5xl lg:grid-cols-[minmax(0,1fr)_14rem] lg:items-start lg:gap-6">
    <aside className="grid gap-3 lg:sticky lg:top-6 lg:col-start-2 lg:row-start-1 lg:max-h-[calc(100dvh-3rem)] lg:grid-rows-[minmax(0,1fr)_auto]">
      <nav aria-label="안내문 목차" className="rounded-xl border bg-card p-4 text-card-foreground lg:overflow-y-auto">
        <details className="lg:hidden">
          <summary className="cursor-pointer font-semibold">목차</summary>
          <div className="mt-2">{links}</div>
        </details>
        <div className="hidden lg:block">
          <h2 className="mb-2 font-semibold">목차</h2>
          {links}
        </div>
      </nav>
      <a href="https://pf.kakao.com/_xomzxgn/chat" target="_blank" rel="noopener noreferrer"
        className="rounded-lg bg-blue-600 px-4 py-3 text-center text-sm font-semibold text-white hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-blue-700">
        비즈업클래스 문의하기
      </a>
    </aside>
    <div className="min-w-0 lg:col-start-1 lg:row-start-1"><GuideView draft={draft} /></div>
  </div>;
}

export function GuideView({ draft, activeSectionId }: { draft: ReplayGuide; activeSectionId?: string | null }) {
  const highlight = "rounded-md bg-blue-50 outline-2 outline-offset-4 outline-blue-500 dark:bg-blue-950";
  return <article className="mx-auto max-w-3xl space-y-8 rounded-xl border bg-card p-5 text-card-foreground sm:p-9">
    <h1 aria-current={activeSectionId === null || undefined} className={`break-words text-3xl font-bold ${activeSectionId === null ? highlight : ""}`}>{draft.title}</h1>
    {draft.sections.map((section, index) => <section key={section.id} aria-current={activeSectionId === section.id || undefined}
      className={`space-y-3 ${activeSectionId === section.id ? highlight : ""}`}>
      <h2 id={sectionAnchor(section.id)} tabIndex={-1} className={`scroll-mt-6 break-words rounded-md px-3 py-2 text-2xl font-semibold text-stone-900 ${activeSectionId === section.id ? "bg-blue-100" : "bg-amber-100"}`}>{index + 1}. {section.heading}</h2>
      {section.body && <p className="whitespace-pre-wrap break-words leading-7">{section.body}</p>}
      {webLink(section.link) && <a className="block break-all text-primary underline" href={section.link} target="_blank" rel="noopener noreferrer">{section.link}</a>}
      {section.images.map((image, i) =>
        // Uploaded screenshots retain their aspect ratio at mobile and desktop widths.
        // eslint-disable-next-line @next/next/no-img-element
        <img key={image} src={image} alt={`${section.heading} 화면 ${i + 1}`} loading="lazy" className="h-auto max-w-full rounded-md border" />)}
      {section.note && <aside className="whitespace-pre-wrap break-words rounded-md bg-muted p-4">{section.note}</aside>}
      {section.questions?.map(question => <div key={question.id} className="space-y-2 border-t pt-4">
        <h3 className="break-words text-lg font-semibold">{question.heading}</h3>
        {question.body && <p className="whitespace-pre-wrap break-words leading-7">{question.body}</p>}
        {question.images.map((src, i) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={src} src={src} alt={`${question.heading} 답변 이미지 ${i + 1}`} loading="lazy" className="h-auto max-w-full rounded-md border" />
        ))}
        {webLink(question.link) && <a className="block break-all text-primary underline" href={question.link} target="_blank" rel="noopener noreferrer">{question.link}</a>}
      </div>)}
    </section>)}
  </article>;
}
