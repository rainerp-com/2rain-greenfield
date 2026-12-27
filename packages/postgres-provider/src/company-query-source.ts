/**
 * CODE-READ-1: the answer of a company's own query as rows of the shared
 * catalogue, the way every engine's rows are read (`engine-source-reads.ts`).
 *
 * A query runs BEFORE the block that shows it opens its snapshot (security read,
 * point 5), so it can only be registered with the step that asks for it then.
 * SMART-LIST-1 builds that step (`prepare`); until it is here a query is offered
 * to no list and no report, and nothing can choose what nobody could answer.
 */
import type { CompanyAnswer } from '../../canonical-model/src/company-code.js';
import type { CompanyQueryPlan } from '../../canonical-model/src/company-query.js';
import {
  companyQueryColumnId,
  companyQueryTitleId,
} from '../../canonical-model/src/company-query.js';
import type { EngineRelation, EngineRow } from './engine-source-reads.js';

type Done = Extract<CompanyAnswer, { outcome: 'done' }>;

/** The rows of an answer, each value as its declared kind is written. */
export function companyQueryRelation(
  { block }: CompanyQueryPlan,
  answer: Done,
): Extract<EngineRelation, { kind: 'rows' }> {
  const id = block.logicBlockId;
  return {
    kind: 'rows',
    rows: answer.rows.map(({ rowId, values, titles }) => {
      const row: Record<string, string | null> = {};
      for (const { key, value } of answer.columns) {
        const one = values[key] ?? null;
        const columnId = companyQueryColumnId(id, key);
        if (value.kind === 'record') {
          row[columnId] =
            one === null ? null : `${value.typeId} ${String(one)}`;
          row[companyQueryTitleId(id, key)] = titles[key] ?? null;
        } else row[columnId] = one === null ? null : String(one);
      }
      return { rowId, values: row satisfies EngineRow };
    }),
  };
}
