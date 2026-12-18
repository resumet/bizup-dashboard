import { orderSearchHits, type SearchHit } from "./model";
import { prepareEmbeddingText } from "./privacy";

export type SemanticHit = Omit<SearchHit, "score"> & { similarity: number };
type Lookup = (sanitizedQuery: string) => Promise<SemanticHit[]>;

// Preserve exact and space-normalized hits. Corroboration may promote partial
// keyword hits; cosine similarity alone cannot outrank an exact keyword hit.
const weights = { semanticBase: 55, semanticRange: 35, corroboration: 8, exact: 100 };

const internalKeywordTypes = new Set<SearchHit["source_type"]>(["student", "teacher", "contact", "ledger", "supply", "workday", "template"]);

export async function hybridSearch(keywordHits: SearchHit[], query: string, limit: number, lookup?: Lookup) {
  const keywords = () => orderSearchHits([...keywordHits], limit);
  if (!lookup || keywordHits.some(hit => internalKeywordTypes.has(hit.source_type))) {
    return { results: keywords() };
  }
  const text = prepareEmbeddingText(query);
  if (!text || /^[가-힣]{2,4}$/u.test(text)) return { results: keywords() };

  try {
    const semantic = await lookup(text);
    const key = (hit: Pick<SearchHit, "source_type" | "source_id">) => hit.source_type + ":" + hit.source_id;
    const strengths = new Map<string, number>();
    const candidates: SearchHit[] = [];
    for (const { similarity, ...hit } of semantic) {
      if (!Number.isFinite(similarity) || similarity < 0 || similarity > 1.000001) continue;
      const strength = Math.min(1, similarity);
      strengths.set(key(hit), Math.max(strengths.get(key(hit)) ?? 0, strength));
      candidates.push({ ...hit, score: weights.semanticBase + weights.semanticRange * strength });
    }
    const keywordsWithScores = keywordHits.map(hit => {
      const strength = strengths.get(key(hit));
      return strength === undefined || hit.score >= weights.exact ? hit : {
        ...hit, score: Math.min(weights.exact - 1, Math.max(hit.score, weights.semanticBase + weights.semanticRange * strength) + weights.corroboration * strength),
      };
    });
    return { results: orderSearchHits([...keywordsWithScores, ...candidates], limit) };
  } catch {
    return { results: keywords(), degraded: true as const };
  }
}
