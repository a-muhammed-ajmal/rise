/**
 * Keeps the rows that are not in the recycle bin.
 *
 * Wallets and categories are filtered here rather than with
 * `.is("deleted_at", null)`: their column arrives with migration
 * 20270101090000, and the whole Finance page would fail to load if the app were
 * deployed before that SQL is run. Both tables hold a handful of rows.
 */
export function liveRows<T extends { deleted_at?: string | null }>(rows: readonly T[] | null): T[] {
  return (rows ?? []).filter((row) => !row.deleted_at);
}
