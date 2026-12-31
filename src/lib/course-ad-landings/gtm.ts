const container = /^GTM-[A-Z0-9]{4,32}$/;

export function parseGtmInput(input:string): string | null {
  const value = input.trim();
  if (!value) return "";
  if (container.test(value.toUpperCase())) return value.toUpperCase();
  if (value.length > 8192 || !/https:\/\/www\.googletagmanager\.com\/(?:gtm\.js|ns\.html)\?/i.test(value)) return null;
  const ids = new Set(value.match(/\bGTM-[A-Z0-9]{4,32}\b/gi)?.map(id=>id.toUpperCase()));
  return ids.size === 1 ? [...ids][0] : null;
}

// Never render operator HTML. Both snippets are built from a validated container ID.
export function landingTags(id?:string) {
  if (!id || !container.test(id)) return null;
  return {
    fallback: '<iframe src="https://www.googletagmanager.com/ns.html?id='+id+'" height="0" width="0" style="display:none;visibility:hidden"></iframe>',
    loader: "(function(w,d){w.dataLayer=w.dataLayer||[];w.dataLayer.push({'gtm.start':Date.now(),event:'gtm.js'});var s=d.createElement('script');s.async=true;s.src='https://www.googletagmanager.com/gtm.js?id="+id+"';d.head.appendChild(s);})(window,document);",
  };
}
