import {
  pinnedReadyBefore,
  standingWords,
} from '../../../../packages/canonical-model/src/ready-before.js';
import {
  GONE_PAST_PROVIDER,
  OPEN_BEFORE_COLUMNS,
  OPEN_BEFORE_SOURCE,
} from '../../../../packages/canonical-model/src/ready-before-source.js';
import type { RecordPartAnswer } from '../../../../packages/canonical-model/src/record-parts.js';
import {
  registerEngineSourceReader,
  type EngineRecordAt,
} from '../../../../packages/postgres-provider/src/engine-source-reads.js';
import { composed } from './composed.js';
import { named, row } from './rows.js';

/** Rows of one list on a page; the list itself has them all. */
const MOST_SHOWN = 10;

/** CLOSE-LIST-1: what the steps of this record still wait for, as this person may
 * read it. A step asks everything again when it is pressed. */
async function openBefore(at: EngineRecordAt): Promise<RecordPartAnswer[]> {
  const { view, record, company } = at;
  const { readyBefore } = composed(at);
  const waits = pinnedReadyBefore(view.projections.surface.payload).filter(
    ({ entityId }) => entityId === record.entityId,
  );
  if (!company || record.archived || !readyBefore || !waits.length) return [];
  const rows: RecordPartAnswer['rows'][number][] = [];
  const say: string[] = [];
  // One at a time: each read takes a database connection of its own.
  for (const { operationId } of waits) {
    const ready = await readyBefore.standing(view, {
      operationId,
      recordId: record.recordId,
      company,
    });
    for (const { key, label, standing } of ready?.checks ?? []) {
      if (standing.state === 'empty') continue;
      if (standing.state !== 'open') {
        say.push(`${ready!.label}: ${standingWords(label, standing)}`);
        continue;
      }
      const shown = standing.rows.slice(0, MOST_SHOWN);
      shown.forEach(({ name, who, due }, index) =>
        rows.push(
          row(OPEN_BEFORE_COLUMNS, `${operationId}/${key}/${String(index)}`, [
            ready!.label,
            label,
            name ?? 'One without a name',
            who,
            due,
          ]),
        ),
      );
      if (standing.count > shown.length)
        say.push(
          `${label}: ${String(standing.count - shown.length)} more. Open the list to see them.`,
        );
    }
  }
  return [
    {
      source: OPEN_BEFORE_SOURCE,
      columns: named(OPEN_BEFORE_COLUMNS),
      rows,
      say: rows.length || say.length ? say : ['Nothing holds this back.'],
    },
  ];
}

registerEngineSourceReader({
  provider: GONE_PAST_PROVIDER,
  recordSources: [OPEN_BEFORE_SOURCE],
  record: async (at, wants) =>
    wants(OPEN_BEFORE_SOURCE) ? openBefore(at) : [],
});
