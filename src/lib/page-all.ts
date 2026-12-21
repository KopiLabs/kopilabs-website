// Supabase returns at most 1,000 rows per request whatever limit is asked for, so a query with .limit(5000) silently stops at 1,000.
// Totals (money owed, a month of payments) must count every row, so read in pages of 1,000 until a page comes back short.
// The query is built fresh for each page (a query builder is used up once it runs) and needs a stable .order() so pages never overlap.
export async function pageAll<T>(build: (from: number, to: number) => PromiseLike<{ data: unknown[] | null }>, cap = 100000): Promise<{ data: T[] }> {
  const out: T[] = [];
  for (let from = 0; from < cap; from += 1000) {
    const { data } = await build(from, from + 999);
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < 1000) break;
  }
  return { data: out };
}
