/** The reading half of `money-out-engine.ts`: one statement, no rights asked. */
import { dueStorage } from '../../packages/postgres-provider/src/meter-readings.js';
import { registerEngineSourceReader } from '../../packages/postgres-provider/src/engine-source-reads.js';
import {
  MONEY_OUT_PROVIDER,
  OUT,
  OUT_FIELDS,
  OUT_PARTS,
  OUT_TYPES,
} from './money-out-engine.js';

/** How often the reader was asked, for the test that counts. */
export const moneyOutAsked = { source: 0, shown: 0 };

registerEngineSourceReader({
  provider: MONEY_OUT_PROVIDER,
  source: async ({ storage, companies, hidden }, _sourceId, partIds, only) => {
    moneyOutAsked.source += 1;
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
