/**
 * STANDING-YES-1: what history says of an act that nobody read before it was
 * done. It names the program, whose signature stood for it and the figures, and
 * never that somebody confirmed it.
 */
export interface StandingYesTold {
  readonly document_id: string;
  readonly program: string;
  readonly holder: string;
  readonly signed_at: Date;
  readonly measure: string;
  /** Of which type and field its figure is; null: nothing is counted by one. */
  readonly counted_type: string | null;
  readonly counted_field: string | null;
  readonly called_in: string | null;
  readonly most_count: number;
  readonly most_one: string | null;
  readonly most_day: string | null;
  readonly figure: string;
  readonly day_n: number;
  readonly day_sum: string;
}

/** Whole hundredths, as a person reads them. */
export const hundredths = (value: string | number | bigint): string => {
  const digits = String(value).padStart(3, '0');
  return `${digits.slice(0, -2).replace(/\B(?=(\d{3})+$)/gu, ',')}.${digits.slice(-2)}`;
};

/** Quantities are signed to a millionth of their unit. */
export const QUANTITY_SCALE = 6;
/** A figure as it is counted: money in its currency, a quantity in its unit. */
export const saidOfTerms = (
  value: string | number,
  terms: {
    readonly currency?: string | undefined;
    readonly unit?: string | undefined;
  },
): string => {
  if (!terms.unit)
    return `${terms.currency ? `${terms.currency} ` : ''}${hundredths(value)}`;
  const digits = String(value).padStart(QUANTITY_SCALE + 1, '0');
  const part = digits.slice(-QUANTITY_SCALE).replace(/0+$/u, '');
  return `${digits.slice(0, -QUANTITY_SCALE).replace(/\B(?=(\d{3})+$)/gu, ',')}${part ? `.${part}` : ''} ${terms.unit}`;
};

/** `readsFigure`: this reader may read the field that is counted; to anybody else
 * neither this amount nor the limits and the sum of that day are told. `readsAll`:
 * of every record, for the sum of a day tells of the others as well. */
export function standingYesWords(
  told: StandingYesTold,
  zone: string,
  readsFigure: boolean,
  readsAll: boolean,
  /** What the act itself had to say of its work, as this reader may read it. */
  notes: readonly string[] = [],
): string {
  const { called_in, day_n, day_sum, figure, holder, most_count, program } =
    told;
  const day = told.signed_at.toLocaleDateString('en-CA', { timeZone: zone });
  const some = (value: string) =>
    saidOfTerms(
      value,
      told.measure === 'quantity'
        ? { unit: called_in ?? '' }
        : { currency: called_in ?? undefined },
    );
  const limits =
    told.most_one === null || told.most_day === null || !readsFigure
      ? `${String(most_count)} a day${told.most_one === null || told.most_day === null ? '' : ', and up to an amount that you may not read'}. This was number ${String(day_n)} of that day.`
      : `${some(told.most_one)} each, and ${some(told.most_day)} and ${String(most_count)} a day. This one: ${some(figure)}. ${readsAll ? `That day so far: ${some(day_sum)}, ${String(day_n)} in all.` : `This was number ${String(day_n)} of that day.`}`;
  return `Done by the program “${program}” by itself, under the standing yes that ${holder} signed on ${day}: up to ${limits} Nobody read this one before it was done. ${holder} answers for the standing yes.${notes.length ? ` The act said of it: ${notes.join(' ')}` : ''}`;
}
