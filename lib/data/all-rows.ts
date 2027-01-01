/** Below the 1,000 rows the API returns at most, whatever a query asks for. */
export const PAGE_SIZE = 500;

type Page<Row> = PromiseLike<{ data: Row[] | null; error: { message: string } | null }>;

/**
 * Every row of a query, page by page. Without this a long list is cut off
 * silently and the figures made from it are wrong.
 *
 * `page` must sort by a unique column last: rows that compare equal may come
 * back in another order for each page, which skips some and repeats others.
 */
export async function allRows<Row>(page: (from: number, to: number) => Page<Row>): Promise<Row[]> {
  const rows: Row[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await page(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE_SIZE) return rows;
  }
}
