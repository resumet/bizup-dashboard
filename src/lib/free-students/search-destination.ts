const revisionFormat = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu;

export function resolveApplicantSearchRow(row: string | undefined, revision: string | undefined,
  snapshot: { rows: unknown[]; search_revision?: string } | null): number | null {
  if (typeof row !== "string" || !/^[1-9]\d*$/u.test(row) || typeof revision !== "string"
    || !revisionFormat.test(revision) || snapshot?.search_revision !== revision) return null;
  const position = Number(row);
  return Number.isSafeInteger(position) && position <= snapshot.rows.length ? position - 1 : null;
}
