/**
 * BANK-RULES-1: what was made from the rows of any source, as rows others may
 * list. The row stands for the record that was made; who may not read its type
 * is not told of it, which the reader itself asks.
 */
import { listsOf } from './books-sources.js';
import {
  engineCatalogue,
  type EngineSourceDeclaration,
  registerEngineSourceProvider,
  wholeLists,
} from './engine-sources.js';
import { active, rows } from './record-fact.js';
import { recordSource, recordSourceList } from './record-sources.js';
import {
  ROW_FITS_SOURCE,
  ROW_MAKES_PROVIDER,
  ROW_MAKES_SOURCE,
  rowMakesListed,
} from './row-make-ids.js';
import {
  archiveOf,
  createOf,
  declaresRowRules,
  fitsRows,
  rowActsIn,
  rowRulesIn,
} from './row-rule.js';

export { ROW_FITS_SOURCE, ROW_MAKES_PROVIDER, ROW_MAKES_SOURCE };
const column = (name: string) => `${ROW_MAKES_PROVIDER}:column.${name}`;
export const ROW_MAKES = {
  record: column('record'),
  kind: column('kind'),
  rule: column('rule'),
  books: column('books'),
  alone: column('by_itself'),
  made: column('made_on'),
  by: column('made_by'),
  stands: column('stands'),
  undone: column('undone_on'),
  undoneBy: column('undone_by'),
  /** Of what a person booked by hand twice: the rule it could be. */
  again: column('could_be_a_rule'),
} as const;
export const ROW_FITS = {
  day: column('fits_day'),
  list: column('fits_list'),
  what: column('fits_what'),
  amount: column('fits_amount'),
  currency: column('fits_currency'),
  stands: column('fits_stands'),
  rule: column('fits_rule'),
  why: column('fits_why'),
} as const;
export const ROW_FIT_STANDS = {
  one: 'One rule fits',
  several: 'Several rules fit',
  almost: 'A rule almost fits',
  none: 'No rule fits',
} as const;
/** How far back rows with a day are looked at. */
export const ROW_FITS_DAYS = 92;
export interface RowFitsDetail {
  /** Which part is which source, whose rights the part has. */
  readonly parts: Readonly<Record<string, string>>;
}
export const ROW_MAKE_STANDS = { stands: 'Stands', undone: 'Undone' } as const;

/** The part of the list that is of one type. */
export const rowMakesPart = (entityId: string) =>
  `${ROW_MAKES_PROVIDER}:part.${entityId.split(':')[1]!.replaceAll('.', '_')}`;

const choice = (options: Readonly<Record<string, string>>) => ({
  kind: 'choice' as const,
  options: Object.entries(options).map(([optionId, label]) => ({
    optionId,
    label,
  })),
});
const YES_NO = choice({ yes: 'Yes', no: 'No' });

/** The rows of the lists the rules stand on. A list of another engine is found in
 * its own declaration, one of the company in its list: this names neither. */
function fitsOf(definition: unknown): EngineSourceDeclaration[] {
  const ids = [
    ...new Set(
      rowRulesIn(definition)
        .filter(fitsRows)
        .map(({ sourceId }) => sourceId),
    ),
  ].sort();
  if (!ids.length) return [];
  let others: ReturnType<typeof engineCatalogue>['sources'] | undefined;
  const read = ids.flatMap((id) => {
    const one =
      recordSourceList(id) === null
        ? (others ??= engineCatalogue(
            definition,
            ROW_MAKES_PROVIDER,
          ).sources).get(id)
        : recordSource(definition, id);
    return one?.carries ? [one] : [];
  });
  if (!read.length) return [];
  const parts = read.flatMap((one, at) =>
    one.parts.map((part, of) => ({
      partId: `${ROW_MAKES_PROVIDER}:part.fits_${String(at)}_${String(of)}`,
      label: one.parts.length > 1 ? `${one.label}: ${part.label}` : one.label,
      rests: part.rests,
      sourceId: one.sourceId,
    })),
  );
  const F = ROW_FITS;
  return [
    {
      sourceId: ROW_FITS_SOURCE,
      label: 'Rows and their rules',
      row: 'One row of a list your rules are for that is not done yet, and the rules that fit it.',
      explains: `Rows with a day are those of the last ${String(ROW_FITS_DAYS)} days. A row that is done, or that something was made of already, is not here. Nothing is made by looking: a person presses “Book” at the row, or “Book what the rules know” for all of them.`,
      columns: [
        {
          columnId: F.day,
          label: 'Day',
          value: { kind: 'date' },
          empty: true,
        },
        {
          columnId: F.list,
          label: 'List',
          value: choice(
            Object.fromEntries(
              read.map(({ sourceId, label }) => [sourceId, label]),
            ),
          ),
        },
        {
          columnId: F.what,
          label: 'Words',
          value: { kind: 'text' },
          empty: true,
        },
        {
          columnId: F.amount,
          label: 'Amount',
          value: { kind: 'money', currency: { columnId: F.currency } },
          empty: true,
        },
        {
          columnId: F.currency,
          label: 'Currency',
          value: { kind: 'text' },
          empty: true,
        },
        {
          columnId: F.stands,
          label: 'State',
          value: choice(ROW_FIT_STANDS),
        },
        {
          columnId: F.rule,
          label: 'Rule',
          value: { kind: 'text' },
          empty: true,
        },
        {
          columnId: F.why,
          label: 'Why',
          value: { kind: 'text' },
          empty: true,
        },
      ],
      parts: parts.map(({ partId, label, rests }) => ({
        partId,
        label,
        rests,
      })),
      judged: true,
      ownStep: true,
      speaksOf: 'now',
      companies: 'one',
      order: [{ columnId: F.day, direction: 'descending' }],
      limits: { rows: 20_000 },
      detail: {
        parts: Object.fromEntries(
          parts.map(({ partId, sourceId }) => [partId, sourceId]),
        ),
      } satisfies RowFitsDetail,
      ready: [
        {
          label: 'Rows and their rules',
          views: [
            {
              label: 'All',
              columns: [
                F.day,
                F.list,
                F.what,
                F.amount,
                F.stands,
                F.rule,
                F.why,
              ],
            },
          ],
          buttons: [
            { label: 'Book', does: 'makeFromRow' },
            { label: 'Book what the rules know', does: 'bookByRules' },
          ],
        },
      ],
    },
  ];
}

registerEngineSourceProvider({
  provider: ROW_MAKES_PROVIDER,
  sources: (definition) => {
    // Its history stays on a list that is there, also when every rule went.
    const listed = rowMakesListed(rows(definition, 'surfaces'));
    if (!listed && !declaresRowRules(definition)) return [];
    // Every type a rule can make, also when none does now.
    const operations = rows(definition, 'operations');
    const types = rows(definition, 'entities').flatMap((one) => {
      const entityId = String(one.entityId);
      const [list] = listsOf(definition, [entityId]);
      return active(one) &&
        list !== undefined &&
        createOf(operations, entityId) !== undefined &&
        (rowActsIn(definition, entityId).some(({ posts }) => posts) ||
          (/:entity\.custom_/u.test(entityId) &&
            archiveOf(operations, entityId) !== undefined))
        ? [{ entityId, label: String(one.label ?? entityId), list }]
        : [];
    });
    if (!types.length) return fitsOf(definition);
    const typeIds = types.map(({ entityId }) => entityId).sort();
    const M = ROW_MAKES;
    return [
      ...fitsOf(definition),
      {
        sourceId: ROW_MAKES_SOURCE,
        label: 'What was made from rows',
        row: 'One record that was made from a row, by a person at the row or by one of your rules.',
        explains:
          'What was undone stays here and says so. A rule that was changed later does not change what it made before.',
        columns: [
          { columnId: M.made, label: 'Made on', value: { kind: 'date' } },
          {
            columnId: M.kind,
            label: 'What was made',
            value: choice(
              Object.fromEntries(
                types.map(({ entityId, label }) => [entityId, label]),
              ),
            ),
          },
          { columnId: M.rule, label: 'By which rule', value: { kind: 'text' } },
          { columnId: M.books, label: 'Books the row', value: YES_NO },
          { columnId: M.alone, label: 'By itself', value: YES_NO },
          {
            columnId: M.by,
            label: 'For whom',
            value: { kind: 'text' },
            empty: true,
          },
          {
            columnId: M.stands,
            label: 'State',
            value: choice(ROW_MAKE_STANDS),
          },
          {
            columnId: M.undone,
            label: 'Undone on',
            value: { kind: 'date' },
            empty: true,
          },
          {
            columnId: M.undoneBy,
            label: 'Undone by',
            value: { kind: 'text' },
            empty: true,
          },
          {
            columnId: M.again,
            label: 'Could be a rule',
            value: { kind: 'text' },
            empty: true,
            known: 'shown',
          },
          {
            columnId: M.record,
            label: 'Record',
            value: { kind: 'record', typeIds },
          },
        ],
        standsFor: { columnId: M.record },
        parts: types.map(({ entityId, label, list }) => ({
          partId: rowMakesPart(entityId),
          label,
          rests: wholeLists([list]),
        })),
        judged: true,
        speaksOf: 'now',
        companies: 'one',
        order: [{ columnId: M.made, direction: 'descending' }],
        limits: { rows: 50_000 },
        ready: [
          {
            label: 'What was made from rows',
            views: [
              {
                label: 'All',
                columns: [
                  M.made,
                  M.kind,
                  M.rule,
                  M.alone,
                  M.by,
                  M.stands,
                  M.again,
                ],
              },
            ],
            buttons: [{ label: 'Undo the booking', does: 'undoMake' }],
          },
        ],
      },
    ];
  },
});
