/** One fact of the company record the page shows, declared by its owner. */
export interface BookkeepingCompanyColumn {
  readonly field: string;
  readonly label: string;
}

/**
 * The company's record page: the facts its owner names, and nothing of the
 * books. What a company does with its books are acts of the catalogue
 * (`books-acts.ts`), which it puts on this page or on another by adding a part.
 */
export function bookkeepingCompanyWorkspace(
  namespace: string,
  company: {
    readonly title: BookkeepingCompanyColumn;
    readonly facts: readonly BookkeepingCompanyColumn[];
  },
): Record<string, unknown> {
  const id = (kind: string, name: string) => `${namespace}:${kind}.${name}`;
  const column = (index: number) =>
    id('column', `bookkeeping_books_company_${index}`);
  const columns = [company.title, ...company.facts].map((fact, index) => ({
    columnId: column(index),
    label: fact.label,
    orderKey: (index + 1) * 10,
    field: fact.field,
  }));
  return {
    kind: 'surfaceComposition',
    schemaVersion: 'v6',
    presentation: {
      header: {
        title: column(0),
        subtitle: [],
        facts: columns.slice(1).map((value) => value.columnId),
      },
      recordActions: 'progressive',
      technicalDetails: 'progressive',
    },
    fields: columns,
    children: [],
    actions: [],
  };
}
