/** TOGETHER-1: names of companies in a sentence. */
export const joinedWords = (words: readonly string[]): string =>
  words.length < 2
    ? (words[0] ?? '')
    : `${words.slice(0, -1).join(', ')} and ${words.at(-1)!}`;

/** Each company by its name; two of one name are told apart by their codes. */
export function companyNamesAnd(
  companies: readonly {
    readonly id: string;
    readonly name: string;
    readonly code: string;
  }[],
): ReadonlyMap<string, string> {
  const count = Map.groupBy(companies, ({ name }) => name);
  return new Map(
    companies.map(({ id, name, code }) => [
      id,
      count.get(name)!.length > 1 ? `${name} (${code})` : name,
    ]),
  );
}
