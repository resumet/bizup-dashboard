import "server-only";
import { DEFAULT_COMMON_LINKS, type CommonLink } from "@/lib/admin/common-links";
import { withCommonLinkAnchors } from "@/lib/admin/common-link-anchors";
import { loadCommonLinks } from "@/lib/admin/common-links-storage";
import { normalizeDashboardSearchText } from "@/lib/dashboard/menu-search";
import { redactSearchText } from "./privacy";
import type { SearchHit } from "./model";

type Entry = { title: string; anchor: string };
type Catalog = { entries?: Entry[]; onLoad?: (entries: Entry[]) => void };

async function projection(links: CommonLink[]): Promise<Entry[]> {
  const anchored = await withCommonLinkAnchors(links);
  return anchored.map(({ label, anchor }) => ({ title: redactSearchText(label), anchor }));
}

let cached: { revision: string; rows: Promise<Entry[]> } | undefined;

export async function searchCommonLinks(query: string, revision: string, loadLinks: () => Promise<CommonLink[]> = () => loadCommonLinks(undefined, revision), catalog: Catalog = {}): Promise<SearchHit[]> {
  const term = normalizeDashboardSearchText(query);
  if (!term) return [];
  let rows = catalog.entries;
  if (!rows) {
    if (cached?.revision !== revision) {
      const source = revision === "default" ? projection(DEFAULT_COMMON_LINKS) : loadLinks().then(projection).then(entries => {
        try {
          catalog.onLoad?.(entries);
        } catch {
          // The link results remain available if post-response work cannot be scheduled.
        }
        return entries;
      });
      cached = { revision, rows: source };
    }
    const entry = cached;
    try {
      rows = await entry.rows;
    } catch (error) {
      if (cached === entry) cached = undefined;
      throw error;
    }
  }
  return rows.flatMap(({ title, anchor }) => {
    const normalized = normalizeDashboardSearchText(title);
    if (!("공통링크" + normalized).includes(term)) return [];
    return [{
      source_type: "link", source_id: anchor, title, snippet: "공통 링크", url: "/services/tools/links#" + anchor,
      score: title.toLocaleLowerCase("ko-KR") === query.trim().toLocaleLowerCase("ko-KR") ? 110
        : normalized === term ? 105 : normalized.includes(term) ? 85 : 65,
    }];
  });
}
