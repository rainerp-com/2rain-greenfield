/**
 * The reading half of `erasing-source.ts`. The database tells each row to whom it
 * may be told (`erasing_listed`, migration `erasing_rules`); nothing here decides
 * that again. A record is called and kept to its own people as in every list.
 */
import {
  DUE_TO_GO,
  DUE_TO_GO_STATES,
  ERASING_PROVIDER,
} from '../../canonical-model/src/erasing-source.js';
import {
  registerEngineSourceReader,
  type EngineRelation,
} from './engine-source-reads.js';
import { recordsAsked, sqlText, typedRecords } from './engine-typed-rows.js';

const PAGE = '/?kept=record&entity=';

registerEngineSourceReader({
  provider: ERASING_PROVIDER,
  source: async (at, sourceId, partIds, only): Promise<EngineRelation> => {
    const values: unknown[] = [at.companies[0]!.company];
    const bind = (value: unknown) => `$${String(values.push(value))}`;
    const types = typedRecords(at, sourceId, partIds, ERASING_PROVIDER, values);
    if (types.length === 0) return { kind: 'rows', rows: [] };
    const records = recordsAsked(only);
    const asked = records ? bind(records) : null;
    const these = only?.rowIds ? bind(only.rowIds) : null;
    return {
      kind: 'statement',
      steps: `due AS MATERIALIZED (SELECT * FROM north_star_internal.erasing_due_rows($1::uuid))`,
      // An archived record keeps its words, so it is told as well.
      text: types
        .map(
          ({ entityId, at: of, title, from, where }) => `
          SELECT d.rule::text || ' ' || d.item::text AS row_id, d.entity || ' ' || d.item::text AS of_record,
                 ${title} AS title, d.entity AS type, d.design_rule AS rule, d.due_at AS due, least(d.nights, 7) AS nights,
                 CASE WHEN d.ready_on IS NOT NULL THEN ${sqlText(DUE_TO_GO_STATES.would)}
                   WHEN d.waits IS NOT NULL THEN ${sqlText(DUE_TO_GO_STATES.waits)}
                   WHEN d.rests IS NOT NULL THEN ${sqlText(DUE_TO_GO_STATES.stays)}
                   ELSE ${sqlText(DUE_TO_GO_STATES.stands)} END AS state,
                 nullif(concat_ws(': ', coalesce(d.waits, d.rests), d.why), '') AS why,
                 CASE WHEN d.may_hold THEN ${sqlText(PAGE)} || d.entity || '&record=' || d.item::text END AS keep
            FROM due d JOIN ${from} ON r.${of.id} = d.item
           WHERE d.entity = ${sqlText(entityId)} AND ${where}
             ${asked ? `AND d.item = ANY(${asked}::uuid[])` : ''}
             ${these ? `AND (d.rule::text || ' ' || d.item::text) = ANY(${these}::text[])` : ''}`,
        )
        .join('\nUNION ALL\n'),
      values,
      columns: {
        of_record: DUE_TO_GO.record,
        title: DUE_TO_GO.title,
        type: DUE_TO_GO.type,
        rule: DUE_TO_GO.rule,
        due: DUE_TO_GO.due,
        nights: DUE_TO_GO.nights,
        state: DUE_TO_GO.state,
        why: DUE_TO_GO.why,
        keep: DUE_TO_GO.keep,
      },
    };
  },
});
