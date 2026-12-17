import "server-only";
import { DEFAULT_COMMON_LINKS, type CommonLink } from "@/lib/admin/common-links";
import { withCommonLinkAnchors } from "@/lib/admin/common-link-anchors";
import { loadCommonLinks } from "@/lib/admin/common-links-storage";
import { normalizeDashboardSearchText } from "@/lib/dashboard/menu-search";
import { redactSearchText } from "./privacy";
import type { SearchHit } from "./model";

async function projection(links: CommonLink[]) {
  const anchored = await withCommonLinkAnchors(links);
  return anchored.map(({ label, anchor }) => {
    const title = redactSearchText(label);
    return { title, anchor, term: normalizeDashboardSearchText(title) };
  });
}

let cached: { revision: string; rows: ReturnType<typeof projection> } | undefined;

export async function searchCommonLinks(query: string, revision: string, loadLinks = loadCommonLinks): Promise<SearchHit[]> {
  const term = normalizeDashboardSearchText(query);
  if (!term) return [];
  if (cached?.revision !== revision) {
    const rows = revision === "default" ? projection(DEFAULT_COMMON_LINKS) : loadLinks().then(projection);
    cached = { revision, rows };
  }
  const entry = cached;
  try {
    return (await entry.rows).filter(row => ("공통링크" + row.term).includes(term)).map(row => ({
      source_type: "link", source_id: row.anchor, title: row.title, snippet: "공통 링크",
      url: "/services/tools/links#" + row.anchor,
      score: row.title.toLocaleLowerCase("ko-KR") === query.trim().toLocaleLowerCase("ko-KR") ? 110
        : row.term === term ? 105 : row.term.includes(term) ? 85 : 65,
    }));
  } catch (error) {
    if (cached === entry) cached = undefined;
    throw error;
  }
}
