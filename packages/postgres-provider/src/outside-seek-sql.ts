import type {
  BoundOutsideSeek,
  OutsideCompared,
} from '../../canonical-model/src/outside-seek.js';
import { LOOKS_LIKE_ID } from '../../canonical-model/src/outside-view.js';

/**
 * OUTSIDE-1: the order of a view of “Show outside” and what somebody asks of
 * it, for the preview of staff, by the rules of the reader for people outside
 * (`outside_read`, migration `outside_more`): a value that does not go out is
 * null here, so it stands at the end with the empty ones and is not found.
 * `test/postgres/outside-more-preview.test.ts` compares the two.
 */
/** As that migration writes it. */
const LIKE_ID = LOOKS_LIKE_ID.source.replaceAll('(?:', '(');

/** What was asked, by what the preview may let this person ask. */
export interface PreviewAsked {
  readonly search?: string;
  readonly by?: Readonly<Record<string, string>>;
  /** Where it goes on. */
  readonly after?: string | null;
  /** Fields that this person does not see: nothing is ordered, narrowed or
   * found by them, for that would tell what they hold. */
  readonly hidden?: ReadonlySet<string>;
}

const jsonText = (value: unknown) => JSON.stringify(value);
export function outsideSeekSql(
  seek: BoundOutsideSeek | undefined,
  asked: PreviewAsked,
  at: {
    /** The record is `r`. */
    readonly id: string;
    readonly column: (fieldId: string) => string;
    readonly bound: (value: unknown) => string;
    /** The records that the view shows, from the table on. */
    readonly shown: string;
  },
): { readonly conditions: readonly string[]; readonly order: string } {
  const { hidden = new Set<string>(), search = '', by = {}, after } = asked;
  const { column, bound } = at;
  const said = (fieldId: string, one: OutsideCompared): string => {
    const value = `r.${column(fieldId)}`;
    if (one.as === 'text')
      return `CASE WHEN ${value}::text !~ ${bound(LIKE_ID)} THEN ${
        one.words
          ? `${bound(jsonText(one.words))}::jsonb->>(${value}::text)`
          : `${value}::text`
      } END`;
    if (one.as === 'plain' && one.currencyIn)
      return `CASE WHEN r.${column(one.currencyIn)}::text ~ '^[A-Z]{3}$' THEN ${value} END`;
    if (one.as === 'moment' && one.day)
      return `(${value} AT TIME ZONE 'UTC')::date`;
    if (one.as === 'moment' && one.local)
      return `CASE WHEN ${value} IS NOT NULL THEN r.${column(one.local)} END`;
    return value;
  };
  const conditions: string[] = [];
  const words = [...search.matchAll(/\S+/gu)]
    .slice(0, 5)
    .map(([word]) => word);
  const texts = (seek?.search ?? []).filter(
    ({ fieldId }) => !hidden.has(fieldId),
  );
  if (words.length && texts.length)
    conditions.push(
      `(SELECT bool_and(strpos(lower(concat_ws(E'\n', ${texts.map((one) => said(one.fieldId, one.by)).join(', ')})), lower(w)) > 0) FROM unnest(${bound(words)}::text[]) w)`,
    );
  for (const { fieldId, name, by: one } of seek?.narrow ?? []) {
    const chosen = by[name];
    if (chosen === undefined || hidden.has(fieldId)) continue;
    const value = `r.${column(fieldId)}`;
    if (one.as === 'yesNo')
      conditions.push(`${value} IS ${chosen === 'yes' ? 'TRUE' : 'FALSE'}`);
    else if ('words' in one && one.words) {
      const codes = Object.entries(one.words)
        .filter(([, word]) => word === chosen)
        .map(([code]) => code);
      conditions.push(`${value}::text = ANY(${bound(codes)}::text[])`);
      if (one.as === 'text')
        conditions.push(`${value}::text !~ ${bound(LIKE_ID)}`);
    }
  }
  const order =
    seek?.order && !hidden.has(seek.order.fieldId) ? seek.order : undefined;
  const value = order && said(order.fieldId, order.by);
  if (after) {
    const last = `${bound(after)}::uuid`;
    const place = `(SELECT ${value ?? 'NULL'} ${at.shown} AND r.${at.id} = ${last})`;
    conditions.push(
      value
        ? `CASE WHEN ${place} IS NULL THEN ${value} IS NULL AND r.${at.id} > ${last} ELSE ${value} IS NULL OR ${value} ${order.down ? '<' : '>'} ${place} OR ${value} = ${place} AND r.${at.id} > ${last} END`
        : `r.${at.id} > ${last}`,
    );
  }
  return {
    conditions,
    order: `${value ? `${value}${order.down ? ' DESC' : ''} NULLS LAST, ` : ''}r.${at.id}`,
  };
}
