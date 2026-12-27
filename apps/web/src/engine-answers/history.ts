import {
  CHANGES_COLUMNS,
  CHANGES_SOURCE,
  OLDER_WAY,
} from '../../../../packages/canonical-model/src/change-history-source.js';
import type { RecordChanges } from '../../../../packages/canonical-model/src/change-history.js';
import type { RecordPartAnswer } from '../../../../packages/canonical-model/src/record-parts.js';
import { CHANGES_PARAMETER, type ChangeWords } from '../record-changes.js';
import { registerEngineSourceReader } from '../../../../packages/postgres-provider/src/engine-source-reads.js';
import { composed } from './composed.js';
import { named, row } from './rows.js';
import { changeHistoryOf } from '../../../../packages/canonical-model/src/change-history.js';
import { changeWords } from '../record-changes.js';
import { displayFieldValue, resourceLabel } from '../surface-composition.js';

/** HISTORY-1: who changed what on this record, newest first. */
export function changesAnswer(
  changes: RecordChanges | 'withheld',
  wordsOf: (found: RecordChanges) => ChangeWords,
  all: boolean,
): RecordPartAnswer {
  const base = {
    source: CHANGES_SOURCE,
    columns: named(CHANGES_COLUMNS),
    rows: [],
  };
  if (changes === 'withheld')
    return {
      ...base,
      say: [
        'Not shown: you may not read all this rests on, or it could not be read just now.',
      ],
    };
  const { rows, notes } = wordsOf(changes);
  return {
    ...base,
    rows: rows.map(({ at, cells }, k) =>
      row(CHANGES_COLUMNS, `${at}/${String(k)}`, [
        { text: cells[0] ?? '', value: at },
        ...cells.slice(1),
      ]),
    ),
    say: [
      ...notes,
      ...(changes.older && all
        ? ['There are older changes than the ones listed here.']
        : []),
    ],
    ...(changes.older &&
      !all && {
        ways: [
          {
            wayId: OLDER_WAY,
            label: 'Show older changes',
            opens: 'thisPage' as const,
            with: { [CHANGES_PARAMETER]: 'all' },
          },
        ],
      }),
  };
}

registerEngineSourceReader({
  provider: 'northstar.history',
  recordSources: [CHANGES_SOURCE],
  record: async (at) => {
    const { view, company, companies, working, query } = at;
    const { entityId, recordId } = at.record;
    const { recordChanges } = composed(at);
    if (
      !recordChanges ||
      !changeHistoryOf(view.projections.surface.payload, entityId)
    )
      return [];
    const all = query.get(CHANGES_PARAMETER) === 'all';
    const changes = await recordChanges(
      view,
      company ?? companies[0] ?? working,
      { entityId, recordId },
      all,
    ).catch(() => 'withheld' as const);
    return changes
      ? [
          changesAnswer(
            changes,
            (found) =>
              changeWords(view, found, displayFieldValue, (id) =>
                resourceLabel(view, id),
              ),
            all,
          ),
        ]
      : [];
  },
});
