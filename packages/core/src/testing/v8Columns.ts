/** Test helper: rows as they were before migration v8 (drops the columns it added). */
export function withoutV8Columns(rows: Record<string, unknown>[]): Record<string, unknown>[] {
  return rows.map(({ authorId: _authorId, weekId: _weekId, ...rest }) => rest);
}

/** Test helper: workout rows as they were before migration v9 (drops onlyInAccount). */
export function withoutV9Columns(rows: Record<string, unknown>[]): Record<string, unknown>[] {
  return rows.map(({ onlyInAccount: _onlyInAccount, ...rest }) => rest);
}
