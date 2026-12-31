/**
 * PARTNER-CODES-1: what a cell of a file names in a link column, by the record's
 * own name or code or by what the partner of the same row calls it. A small file
 * and a job of many rows (EXCEL-IN-1) ask it here, so they answer alike.
 */
import { pinnedPartnerCodes } from '../../canonical-model/src/partner-codes.js';
import {
  partnerCodesNamed,
  partnersNamed,
  thingsOf,
  type LinkedRecord,
} from '../../runtime/src/partner-codes.js';
import type { FileImportWhose } from '../../runtime/src/record-file-import.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import { recordNamed } from './record-by-name.js';

/** The columns of a file that name a partner, which are looked up before the
 * others: a row is read with the codes of the partner it names. */
export function partnerColumns<
  F extends { readonly linkTo?: string | undefined },
>(view: RequestRuntimeView, choices: readonly (F | null)[]) {
  const partners = new Set(
    pinnedPartnerCodes(view.projections.surface.payload)
      .filter(({ thing }) =>
        choices.some((field) => field?.linkTo === thing.entityId),
      )
      .map(({ partner }) => partner.entityId),
  );
  const names = (field: F | null) =>
    field?.linkTo !== undefined && partners.has(field.linkTo);
  return {
    order: [...choices.entries()].sort(
      ([, a], [, b]) => Number(names(b)) - Number(names(a)),
    ),
    /** The partners a row names in its other columns, as far as `known` found
     * them; none for a column that names a partner itself. */
    namedIn: (
      cells: readonly string[],
      but: number,
      known: (column: number, cell: string) => object | undefined,
    ): readonly LinkedRecord[] =>
      names(choices[but]!)
        ? []
        : choices.flatMap((field, column) => {
            const one =
              column !== but && names(field)
                ? known(column, cells[column]!.trim())
                : undefined;
            return one && 'id' in one
              ? [{ entityId: field!.linkTo!, recordId: String(one.id) }]
              : [];
          }),
    /** One lookup for all rows that have the same cell and name the same. */
    keyOf: (cell: string, named: readonly LinkedRecord[]) =>
      [...named.map(({ recordId }) => recordId), cell].join(' '),
  };
}

/** PARTNER-CODES-1: one of a link column by what the row's partner calls it,
 * by its own name or code, or by neither. Two answers are never guessed
 * between: the row says both. */
export async function linkNamed(
  queries: SemanticQueryGateway,
  view: RequestRuntimeView,
  company: string,
  field: Parameters<typeof recordNamed>[3],
  name: string,
  named: readonly LinkedRecord[],
  whose: FileImportWhose | null,
): ReturnType<typeof recordNamed> {
  const types = pinnedPartnerCodes(view.projections.surface.payload).filter(
    ({ thing }) => thing.entityId === field.entityId,
  );
  const shown = name.length > 40 ? name.slice(0, 40) + '…' : name;
  const theirs = whose === 'theirs' && types.length > 0;
  if (theirs && !types.some((type) => partnersNamed(type, named).length))
    return {
      reason: `"${shown}" is said to be the number of a partner, and the row names none. Fill in whose it is, or say that the column holds our own names and codes.`,
    };
  const own: Awaited<ReturnType<typeof recordNamed>> = theirs
    ? {
        reason: `"${shown}" is no code of the partner in this row that you may see. Add the code first, or write ours and say so of the column.`,
      }
    : await recordNamed(queries, view, company, field, name);
  // Nobody has the name: `none`. A code of theirs that is not there is never
  // a name to make a record of.
  const none = 'reason' in own && (theirs || own.none === true);
  if (!types.length || whose === 'ours') return own;
  let things: ReturnType<typeof thingsOf>;
  try {
    const { codes, more } = await partnerCodesNamed(
      {
        view,
        company,
        queries,
        thingType: field.entityId,
        named,
      },
      name,
    );
    if (more) throw new Error('more');
    things = thingsOf(codes);
  } catch {
    return {
      reason: `The codes of partners could not be read to their end. Write the name or code of the ${field.label} itself.`,
    };
  }
  const [one, ...others] = things;
  if (!one) return own;
  if (
    !others.length &&
    (none || ('id' in own && own.id === one.thing.recordId))
  )
    return { id: one.thing.recordId };
  return {
    reason: `"${shown}" is ${things
      .slice(0, 3)
      .map(
        ({ thing, said }) => `${thing.label ?? 'one without a name'} (${said})`,
      )
      .join(
        ' and ',
      )}${others.length > 2 ? ' and more' : ''}${none ? '' : `, and another ${field.label} has it as its own name or code`}. Write the name of the one you mean${none ? '' : ', or say of the column whose numbers it holds'}.`,
  };
}
