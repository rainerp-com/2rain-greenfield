import type { EngineValue } from '../../../../packages/canonical-model/src/engine-sources.js';
import {
  WORKFLOW_COLUMN,
  WORKFLOW_OPEN_SOURCE,
  WORKFLOW_RUNS_SOURCE,
  WORKFLOW_SOURCE_PROVIDER,
  workflowColumns,
} from '../../../../packages/canonical-model/src/workflow-sources.js';
import type {
  PartCell,
  RecordPartAnswer,
} from '../../../../packages/canonical-model/src/record-parts.js';
import { registerEngineSourceReader } from '../../../../packages/postgres-provider/src/engine-source-reads.js';
import { workflowSourceRows } from '../../../../packages/postgres-provider/src/workflow-source-reads.js';
import { displayInstant } from '../date-time-field.js';
import { composed } from './composed.js';
import { named } from './rows.js';

const cell = (value: EngineValue, raw: string): PartCell =>
  value.kind === 'instant'
    ? { text: `${displayInstant(raw, 'UTC')} UTC`, value: raw }
    : {
        text:
          value.kind === 'choice'
            ? (value.options.find(({ optionId }) => optionId === raw)?.label ??
              raw)
            : raw,
      };

/** CODE-FLOW-1: what a company's own workflows propose about this record, and
 * what the runs it started did: the very rows a list of them shows. */
registerEngineSourceReader({
  provider: WORKFLOW_SOURCE_PROVIDER,
  recordSources: [WORKFLOW_OPEN_SOURCE, WORKFLOW_RUNS_SOURCE],
  record: async (at, wants) => {
    const { view, company } = at;
    const { entityId, recordId } = at.record;
    const { workflowAnswers } = composed(at);
    if (!workflowAnswers || !company) return [];
    const answers: RecordPartAnswer[] = [];
    for (const sourceId of [WORKFLOW_OPEN_SOURCE, WORKFLOW_RUNS_SOURCE]) {
      if (!wants(sourceId)) continue;
      const columns = workflowColumns(sourceId, [entityId]).filter(
        // The page is that record, and says its name itself.
        ({ columnId }) =>
          columnId !== WORKFLOW_COLUMN.record &&
          columnId !== WORKFLOW_COLUMN.title,
      );
      const found = await workflowSourceRows(workflowAnswers, {
        view,
        company,
        sourceId,
        partIds: [entityId],
        only: {
          by: {
            columnId: WORKFLOW_COLUMN.record,
            values: [`${entityId} ${recordId}`],
          },
        },
      });
      const base = { source: sourceId, columns: named(columns) };
      if (found.kind !== 'rows')
        answers.push({
          ...base,
          rows: [],
          say: ['There are more of them than a part of a page shows.'],
        });
      else if (found.rows.length)
        answers.push({
          ...base,
          rows: found.rows.map(({ rowId, values }) => ({
            rowId,
            called:
              values[WORKFLOW_COLUMN.act] ??
              `step ${values[WORKFLOW_COLUMN.step] ?? ''}`,
            cells: Object.fromEntries(
              columns.flatMap(({ columnId, value }) => {
                const raw = values[columnId];
                return raw ? [[columnId, cell(value, raw)] as const] : [];
              }),
            ),
          })),
          say: [],
        });
    }
    return answers;
  },
});
