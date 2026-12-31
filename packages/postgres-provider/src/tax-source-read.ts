/**
 * TAX-BOXES-1: the reading half of `tax-sources.ts` (0455). The database asks
 * the gate of the tax report again; this only names the papers. The rows of
 * the wear table are brought by the module that owns them, the same for every company.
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
import { wearTableRows } from '../../canonical-model/src/wear-tables.js';
import {
  nameColumn,
  paperJoins,
  partyJoins,
  type PlacedNames,
} from './books-source-read.js';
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
const wearRows = (): EngineRelation => ({
  kind: 'rows',
  rows: wearTableRows().map((row) => ({
    rowId: row.rowId,
    values: {
      [C.law]: row.law,
      [C.wearClass]: row.wearClass,
      [C.words]: row.words,
      [C.rate]: row.rate,
      [C.acquiredFrom]: row.acquiredFrom,
      [C.acquiredBefore]: row.acquiredBefore,
      [C.usedFrom]: row.usedFrom,
      [C.usedBefore]: row.usedBefore,
      [C.firstYear]: row.firstYear,
      [C.leftOut]: row.leftOut,
      [C.version]: row.version,
      [C.confirmed]: row.confirmed,
      [C.address]: row.address,
      [C.lookedUp]: row.lookedUp,
    },
  })),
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
      columnId: string | readonly string[],
      found: () => PlacedNames,
    ) =>
      [columnId].flat().some(wanted)
        ? nameColumn(bind, found())
        : { joins: [], sql: 'NULL::text', record: 'NULL::text' };
    const party = named([BOOKS_COLUMNS.party, BOOKS_COLUMNS.partyRecord], () =>
      partyJoins(at),
    );
    const paper = named(BOOKS_COLUMNS.paper, () => paperJoins(at, 'from', 'f'));
    const papers = at.declared?.columns.find(
      (c) => c.columnId === BOOKS_COLUMNS.from,
    )?.value;
    const known =
      papers?.kind === 'choice' ? papers.options.map((o) => o.optionId) : [];
    return Promise.resolve({
      kind: 'statement',
      text: `SELECT b.*,CASE WHEN b.from_type=ANY(${bind(known)}::text[]) THEN b.from_type WHEN b.from_type IS NOT NULL THEN ${bind(OTHER_RECORD)}::text END AS came_from,
          ${paper.sql} AS paper,${party.sql} AS party,${party.record} AS party_record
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
        party_record: BOOKS_COLUMNS.partyRecord,
      },
      refusals,
    });
  },
});
