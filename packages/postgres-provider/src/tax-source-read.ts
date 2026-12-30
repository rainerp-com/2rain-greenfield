/**
 * TAX-BOXES-1: the reading half of `tax-sources.ts` (0408). The database asks
 * the gate of the tax report again; this only names the papers. The wear table is
 * data of the program, the same for every company.
 */
import {
  BOOKS_COLUMNS,
  OTHER_RECORD,
} from '../../canonical-model/src/books-sources.js';
import {
  TAX_COLUMNS as C,
  TAX_PROVIDER,
  TAX_RETURN_BOXES_SOURCE,
  TAX_RETURNS_SOURCE,
  TAX_ROWS_SOURCE,
  TAX_WEAR_SOURCE,
} from '../../canonical-model/src/tax-sources.js';
import {
  CCA_CATALOG_VERSION,
  CCA_CLASS_ROWS_OF,
  CCA_LAW,
  CCA_PROPOSAL,
  CCA_PROPOSED_VERSION,
} from '../../domain/src/bookkeeping/cca-catalog.js';
import { nameColumn, paperJoins, partyJoins } from './books-source-read.js';
import {
  registerEngineSourceReader,
  type EngineReadAt,
  type EngineRelation,
} from './engine-source-reads.js';

const gate = ({ companies, view }: EngineReadAt) => [
  companies[0]!.company,
  view.release.releaseId,
  view.pointer.fence,
  view.entryPolicyVersion,
];
/** Decimals of the catalogue multiplied, in percent and exact: 0.055 is 5.5. */
function percent(...factors: readonly string[]): string {
  let whole = 100n;
  let places = 0;
  for (const one of factors) {
    const [units = '0', rest = ''] = one.split('.');
    whole *= BigInt(units + rest);
    places += rest.length;
  }
  const digits = String(whole).padStart(places + 1, '0');
  const at = digits.length - places;
  let rest = digits.slice(at);
  while (rest.endsWith('0')) rest = rest.slice(0, -1);
  return rest ? `${digits.slice(0, at)}.${rest}` : digits.slice(0, at);
}

const wearRows = (): EngineRelation => ({
  kind: 'rows',
  rows: ([CCA_CATALOG_VERSION, CCA_PROPOSED_VERSION] as const).flatMap(
    (version) => {
      const proposed = version === CCA_PROPOSED_VERSION;
      return CCA_CLASS_ROWS_OF[version].flatMap((row) =>
        row.firstYearFactors.map((one, at) => ({
          rowId: `${String(version)}/${row.classId}/${String(at)}`,
          values: {
            [C.law]: CCA_LAW,
            [C.wearClass]: row.classId,
            [C.words]: row.description,
            [C.rate]: percent(row.rate),
            [C.acquiredFrom]: one.acquiredFrom ?? null,
            [C.acquiredBefore]: one.acquiredTo ?? null,
            [C.usedFrom]: one.from,
            [C.usedBefore]: one.to,
            [C.firstYear]: percent(row.rate, one.factor),
            [C.leftOut]: percent(row.rate, one.ineligibleFactor),
            [C.version]: `${String(version)}, ${proposed ? 'a proposal' : 'in use'}`,
            [C.confirmed]: proposed
              ? CCA_PROPOSAL.words
              : 'No, confirm with your accountant',
            [C.address]: proposed ? CCA_PROPOSAL.address : null,
            [C.lookedUp]: proposed ? CCA_PROPOSAL.lookedUpOn : null,
          },
        })),
      );
    },
  ),
});

const refusals = {
  'ledger.unavailable':
    'You need the right to read the posted books of this company.',
};
const OF_RETURN = {
  form: C.form,
  office: C.office,
  since: C.since,
  through: C.through,
  currency: C.currency,
  standing: C.standing,
};

registerEngineSourceReader({
  provider: TAX_PROVIDER,
  source(at, sourceId): Promise<EngineRelation> {
    if (sourceId === TAX_WEAR_SOURCE) return Promise.resolve(wearRows());
    const values: unknown[] = gate(at);
    const bind = (value: unknown) => `$${String(values.push(value))}`;
    const returns = 'north_star_internal.tax_source_returns($1,$2,$3,$4) r';
    if (sourceId === TAX_RETURNS_SOURCE)
      return Promise.resolve({
        kind: 'statement',
        text: `SELECT r.*,CASE WHEN r.may_undo THEN 'yes' ELSE 'no' END AS undoable FROM ${returns}`,
        values,
        columns: {
          ...OF_RETURN,
          owed: C.owed,
          entry: C.entry,
          filed_on: C.filedOn,
          filed_by: C.filedBy,
          undone_on: C.undoneOn,
          undoable: C.mayUndo,
        },
        refusals,
      });
    if (sourceId === TAX_RETURN_BOXES_SOURCE)
      return Promise.resolve({
        kind: 'statement',
        text: `SELECT r.row_id||'/'||b.n AS row_id,r.form,r.office,r.since,r.through,r.currency,r.standing,
            b.n AS place,b.one->>'label' AS box,(b.one->>'amount')::numeric AS amount
          FROM ${returns} CROSS JOIN LATERAL jsonb_array_elements(r.boxes) WITH ORDINALITY b(one,n)`,
        values,
        columns: {
          ...OF_RETURN,
          place: C.place,
          box: C.box,
          amount: C.amount,
        },
        refusals,
      });
    if (sourceId !== TAX_ROWS_SOURCE || !at.period)
      throw new Error(`The tax engine does not list ${sourceId}`);
    // The block asks for the columns it uses; without that, for all.
    const wanted = (columnId: string) =>
      !at.declared || at.declared.columns.some((c) => c.columnId === columnId);
    const named = (
      columnId: string,
      found: () => ReturnType<typeof partyJoins>,
    ) =>
      wanted(columnId)
        ? nameColumn(bind, found())
        : { joins: [], sql: 'NULL::text' };
    const party = named(BOOKS_COLUMNS.party, () => partyJoins(at));
    const paper = named(BOOKS_COLUMNS.paper, () => paperJoins(at, 'from', 'f'));
    const papers = at.declared?.columns.find(
      (c) => c.columnId === BOOKS_COLUMNS.from,
    )?.value;
    const known =
      papers?.kind === 'choice' ? papers.options.map((o) => o.optionId) : [];
    return Promise.resolve({
      kind: 'statement',
      text: `SELECT b.*,CASE WHEN b.from_type=ANY(${bind(known)}::text[]) THEN b.from_type WHEN b.from_type IS NOT NULL THEN ${bind(OTHER_RECORD)}::text END AS came_from,
          ${paper.sql} AS paper,${party.sql} AS party
        FROM north_star_internal.tax_source_rows($1,$2,$3,$4,${bind(at.period.from)}::date,${bind(at.period.to)}::date) b
        ${[...party.joins, ...paper.joins].join(' ')}`,
      values,
      columns: {
        day: C.day,
        entry_day: C.entryDay,
        late_for: C.late,
        held: C.held,
        what: C.what,
        tax: C.tax,
        office: C.office,
        code: C.code,
        rate: C.rate,
        account: C.account,
        amount: C.amount,
        currency: C.currency,
        entry: C.entry,
        came_from: BOOKS_COLUMNS.from,
        paper: BOOKS_COLUMNS.paper,
        party: BOOKS_COLUMNS.party,
      },
      refusals,
    });
  },
});
