export function GuideHtmlFrame({ html, title, className }: { html: string; title: string; className: string }) {
  return <iframe title={title} srcDoc={html} sandbox="allow-popups allow-popups-to-escape-sandbox"
    referrerPolicy="no-referrer" className={className} />;
}
