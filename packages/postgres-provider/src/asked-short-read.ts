/**
 * The reading half of `asked-short-source.ts` (ASKED-SHORT-1): the asks come from
 * the one function that tells them (0466), each on a record this person may see;
 * names are read beside them, and the list has asked for each kind of name.
 */
import {
  ASKED_BY,
  ASKED_SHORT as A,
  ASKED_SHORT_DAYS,
  ASKED_SHORT_PROVIDER,
  type AskedShortNames,
} from '../../canonical-model/src/asked-short-source.js';
import {
  registerEngineSourceReader,
  type EngineRelation,
} from './engine-source-reads.js';
import { sqlText, typedRecords } from './engine-typed-rows.js';
import { dueStorage } from './meter-readings.js';

const MORE =
  'The last one kept of this day: more was asked for than is written down.';
/** The columns that hold the type and the ID of what a row is narrowed by. */
const NARROWED: Readonly<Record<string, string>> = {
  [A.record]: 'asking',
  [A.thing]: 'thing',
  [A.forRecord]: 'for',
};

registerEngineSourceReader({
  provider: ASKED_SHORT_PROVIDER,
  source: async (at, sourceId, partIds, only): Promise<EngineRelation> => {
    const values: unknown[] = [at.companies[0]!.company];
    const bind = (value: unknown) => `$${String(values.push(value))}`;
    const types = typedRecords(
      at,
      sourceId,
      partIds,
      ASKED_SHORT_PROVIDER,
      values,
    );
    if (!types.length) return { kind: 'rows', rows: [] };
    const { storage, view } = at;
    const { names } = view.engines!.sources.find(
      (one) => one.sourceId === sourceId,
    )!.detail as unknown as AskedShortNames;
    // What each record is called, by its type: one join for each type and use.
    const joins: string[] = [];
    const named = (as: keyof AskedShortNames['names']) => {
      const called = Object.entries(names[as]).map(
        ([entityId, fieldIds], k) => {
          const of = dueStorage(storage, entityId, 'shared');
          const alias = `${as}_${String(k)}`;
          joins.push(
            `LEFT JOIN ${of.table} ${alias} ON a.${as}_type = ${sqlText(entityId)} AND (${alias}.tenant_id, ${alias}.environment_id, ${alias}.${of.id}) =
             (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), a.${as}_id)`,
          );
          return fieldIds.map(
            (id) => `nullif(${alias}.${of.column(id)}::text, '')`,
          );
        },
      );
      return called.length ? `COALESCE(${called.flat().join(', ')})` : 'NULL';
    };
    const [what, place, customer] = (['thing', 'place', 'for'] as const).map(
      named,
    );
    const released = bind(view.release.releaseId);
    const asked = bind(types.map(({ entityId }) => entityId));
    const by = only?.by && NARROWED[only.by.columnId];
    const narrowed = [
      ...(only?.rowIds ? [`a.row_id = ANY(${bind(only.rowIds)}::text[])`] : []),
      ...(by
        ? [
            `a.${by}_type || ' ' || a.${by}_id::text = ANY(${bind(only!.by!.values)}::text[])`,
          ]
        : []),
    ];
    const text = types
      .map(
        ({ entityId, at: of, title, from, where }) => `
        SELECT a.row_id, a.asking_type || ' ' || a.asking_id::text AS record, ${title} AS title, a.asking_type AS type,
               ${what} AS what, a.thing_type || ' ' || a.thing_id::text AS thing,
               ${place} AS "where", a.place_type || ' ' || a.place_id::text AS place,
               a.day, a.from_at, a.until_at, a.asked, a.short, COALESCE(a.unit, 'each') AS unit,
               ${customer} AS for_whom, a.for_type || ' ' || a.for_id::text AS for_record,
               a.worth, a.currency, COALESCE(a.who, 'Somebody without a name here') AS who,
               CASE WHEN a.mine THEN ${sqlText(ASKED_BY.you)} ELSE ${sqlText(ASKED_BY.others)} END AS asked_by, a.asked_at, a.times, a.met, CASE WHEN a.more THEN ${sqlText(MORE)} END AS note
          FROM north_star_internal.asked_short_rows($1::uuid, ${released}::uuid, ${asked}::text[], ${String(ASKED_SHORT_DAYS)}) a
          JOIN ${from} ON r.${of.id} = a.asking_id
          ${joins.join('\n          ')}
         WHERE a.asking_type = ${sqlText(entityId)} AND ${[where, ...narrowed].join(' AND ')}`,
      )
      .join('\nUNION ALL\n');
    const has = new Set(
      view
        .engines!.sources.find((one) => one.sourceId === sourceId)!
        .columns.map(({ columnId }) => columnId),
    );
    return {
      kind: 'statement',
      text,
      values,
      columns: Object.fromEntries(
        Object.entries({
          record: A.record,
          title: A.title,
          type: A.type,
          what: A.what,
          thing: A.thing,
          where: A.where,
          place: A.place,
          day: A.day,
          from_at: A.from,
          until_at: A.until,
          asked: A.asked,
          short: A.short,
          unit: A.unit,
          for_whom: A.forWhom,
          for_record: A.forRecord,
          worth: A.worth,
          currency: A.currency,
          who: A.who,
          asked_by: A.by,
          asked_at: A.at,
          times: A.times,
          met: A.met,
          note: A.note,
        }).filter(([, columnId]) => has.has(columnId)),
      ),
    };
  },
});
