/** BANK-RULES-1: the list of what was made from rows, apart from its declaration
 * so that the step catalogue can name it. */
export const ROW_MAKES_PROVIDER = 'northstar.rows';
export const ROW_MAKES_SOURCE = `${ROW_MAKES_PROVIDER}:source.made`;

/** Whether a page of a design shows that list. */
export const rowMakesListed = (
  surfaces: readonly Readonly<Record<string, unknown>>[],
): boolean =>
  surfaces.some(
    ({ lifecycle, list }) =>
      lifecycle !== 'retired' &&
      (list as { readonly source?: { readonly sourceId?: string } } | undefined)
        ?.source?.sourceId === ROW_MAKES_SOURCE,
  );
