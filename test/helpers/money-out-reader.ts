/** The reading half of `money-out-engine.ts`: one statement, no rights asked. */
import { dueStorage } from '../../packages/postgres-provider/src/meter-readings.js';
import { registerEngineSourceReader } from '../../packages/postgres-provider/src/engine-source-reads.js';
import {
  BILL_LATE,
  BILL_SAID,
  BILL_TWICE,
  BILL_TWICE_IN,
  MONEY_OUT_PROVIDER,
  OUT,
  OUT_FIELDS,
  OUT_PARTS,
  OUT_TYPES,
} from './money-out-engine.js';

/** How often the reader was asked, for the test that counts. */
export const moneyOutAsked = { source: 0, shown: 0 };

/** What the engine refuses its whole list with: its own words, or without. */
export const moneyOutRefuses: { now: { readonly why?: string } | null } = {
  now: null,
};

registerEngineSourceReader({
  provider: MONEY_OUT_PROVIDER,
  figure: ({ storage, companies }, figureId) => {
    // As an engine that has no such half for it.
    if (figureId === BILL_SAID)
      throw new Error('It is known for shown records only.');
    const [{ company, day }] = companies as readonly [
      (typeof companies)[number],
    ];
    const at = dueStorage(storage, OUT_TYPES.bills);
    const fields = OUT_FIELDS.bills;
    return Promise.resolve(
      figureId === BILL_LATE
        ? {
            kind: 'statement',
            text: `SELECT r.${at.id} AS row_id, ($2::date - r.${at.column(fields.due)}::date) AS late
                     FROM ${at.table} r WHERE ${at.live('r')} AND r.${at.column(fields.due)} IS NOT NULL`,
            values: [company, day],
            columns: { late: BILL_LATE },
          }
        : {
            kind: 'statement',
            text: `SELECT r.${at.id} AS row_id, (r.${at.column(fields.left)}::numeric * 2)::text AS twice, 'CAD' AS currency
                     FROM ${at.table} r WHERE ${at.live('r')}`,
            values: [company],
            columns: { twice: BILL_TWICE, currency: BILL_TWICE_IN },
          },
    );
  },
  shownFigure: (_at, _figureId, records) =>
    Promise.resolve(
      new Map(
        records.map(({ recordId }) => [
          recordId,
          { [BILL_SAID]: `Bill ${recordId}` },
        ]),
      ),
    ),
  source: async ({ storage, companies, hidden }, _sourceId, partIds, only) => {
    moneyOutAsked.source += 1;
    if (moneyOutRefuses.now) return { kind: 'refused', ...moneyOutRefuses.now };
    const [{ company, day }] = companies as readonly [
      (typeof companies)[number],
    ];
    const values: unknown[] = [company, day];
    const ids = only?.by?.values.map((one) => one.split(' ')[1]!);
    if (ids) values.push(ids);
    const parts = (['bills', 'hires'] as const).filter((part) =>
      partIds.includes(OUT_PARTS[part]),
    );
    const text = parts
      .map((part) => {
        const at = dueStorage(storage, OUT_TYPES[part]);
        const fields = OUT_FIELDS[part];
        const due = `r.${at.column(fields.due)}::date`;
        return `SELECT r.${at.id}::text AS row_id, '${OUT_TYPES[part]} ' || r.${at.id}::text AS record,
            ${hidden.has(fields.name) ? 'NULL::text' : `r.${at.column(fields.name)}::text`} AS name,
            '${OUT_PARTS[part]}'::text AS kind, ${due} AS due, ($2::date - ${due}) AS late,
            r.${at.column(fields.left)}::text AS amount,
            ${'currency' in fields ? `r.${at.column(fields.currency)}::text` : `'CAD'::text`} AS currency,
            ${part === 'bills'} AS asked
       FROM ${at.table} r WHERE ${at.live('r')}${ids ? ` AND r.${at.id} = ANY($3::uuid[])` : ''}`;
      })
      .join('\nUNION ALL\n');
    return {
      kind: 'statement',
      text,
      values,
      columns: {
        record: OUT.record,
        name: OUT.name,
        kind: OUT.kind,
        due: OUT.due,
        late: OUT.late,
        amount: OUT.left,
        currency: OUT.currency,
        asked: OUT.asked,
      },
    };
  },
  shown: async (_at, _sourceId, rows) => {
    moneyOutAsked.shown += 1;
    return new Map(
      rows.map(({ rowId, values }) => [
        rowId,
        {
          [OUT.said]: `${values[OUT.name] ?? 'It'} is shown`,
          // Not a column of one page: it must not replace what was read.
          [OUT.due]: '1999-01-01',
        },
      ]),
    );
  },
});
