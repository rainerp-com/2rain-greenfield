/** BANK-RULES-1: the list of what was made from rows, apart from its declaration
 * so that the step catalogue can name it. */
export const ROW_MAKES_PROVIDER = 'northstar.rows';
export const ROW_MAKES_SOURCE = `${ROW_MAKES_PROVIDER}:source.made`;
/** The rows of every list a rule stands on, each with the rules that fit it. */
export const ROW_FITS_SOURCE = `${ROW_MAKES_PROVIDER}:source.fits`;

/** Of what sort a row is and its own key, as one name for a row of that list. */
const sortOf = (thing: string): string => {
  let mark = 0x811c9dc5;
  for (const one of thing)
    mark = Math.imul(mark ^ one.codePointAt(0)!, 0x01000193) >>> 0;
  return mark.toString(36);
};
export const fitRowId = (thing: string, key: string): string =>
  `${sortOf(thing)}.${key}`;
/** The way back, among the things the rules of a company are for. */
export function ofFitRow(
  rowId: string,
  things: readonly string[],
): { readonly thing: string; readonly key: string } | null {
  const at = rowId.indexOf('.');
  const thing = things.find((one) => sortOf(one) === rowId.slice(0, at));
  return thing === undefined ? null : { thing, key: rowId.slice(at + 1) };
}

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
