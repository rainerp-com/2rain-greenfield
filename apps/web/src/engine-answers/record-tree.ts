import {
  OLDER_STAYS_WAY,
  STOOD_HERE_COLUMNS,
  STOOD_HERE_SOURCE,
  WHERE_IT_WAS_COLUMNS,
  WHERE_IT_WAS_SOURCE,
} from '../../../../packages/canonical-model/src/record-tree-source.js';
import type {
  RecordStays,
  Stay,
} from '../../../../packages/canonical-model/src/record-tree-stays.js';
import type {
  PartCell,
  RecordPartAnswer,
} from '../../../../packages/canonical-model/src/record-parts.js';
import { registerEngineSourceReader } from '../../../../packages/postgres-provider/src/engine-source-reads.js';
import { displayInstant } from '../date-time-field.js';
import { composed } from './composed.js';
import { named, notTold, row, toldOr } from './rows.js';

/** `?stays=all` on a record's page lists more than the newest. */
export const STAYS_PARAMETER = 'stays';

/** RECORD-TREE-4: what stood in this record, or where it stood, in words. */
export function staysAnswer(
  source: string,
  found: RecordStays | 'withheld',
  typeLabel: (entityId: string) => string,
  all: boolean,
): RecordPartAnswer {
  if (found === 'withheld') return notTold(source, 'withheld');
  const here = source === STOOD_HERE_SOURCE;
  const columns = here ? STOOD_HERE_COLUMNS : WHERE_IT_WAS_COLUMNS;
  const moment = (at: Stay['until']): PartCell =>
    at === null
      ? { text: 'Not recorded' }
      : at === 'now'
        ? { text: 'Now' }
        : {
            text:
              displayInstant(at, found.zone) +
              (found.zone === 'UTC' ? ' UTC' : ''),
            value: at,
          };
  return {
    source,
    columns: named(columns),
    rows: found.stays.map((stay, at) =>
      row(
        columns,
        `${stay.name === null ? 'unnamed' : stay.place}/${String(at)}`,
        [
          stay.name === null
            ? { text: 'A record you may not open' }
            : {
                text: stay.name,
                record: { entityId: stay.entityId, recordId: stay.place },
              },
          // Of a place that may not be opened not even the kind is told.
          stay.name === null ? null : typeLabel(stay.entityId),
          moment(stay.from),
          moment(stay.until),
          stay.trees.join(', '),
        ],
      ),
    ),
    say: [
      ...(found.stays.length
        ? []
        : [
            here
              ? 'Nothing that you may open is known to have stood in it.'
              : 'It is not known to have stood in anything.',
          ]),
      // Said always, so that it tells nobody whether there are any.
      ...(here ? ['There may be others you may not open.'] : []),
      ...(found.passed
        ? ['Some links of these record types are not shown to you.']
        : []),
      ...(found.stopped
        ? ['There is too much here to look through all of it.']
        : []),
      ...(found.older && all
        ? ['There are older ones than those listed here.']
        : []),
    ],
    ...(found.older &&
      !all && {
        ways: [
          {
            wayId: OLDER_STAYS_WAY,
            label: 'Show older ones',
            opens: 'thisPage' as const,
            with: { [STAYS_PARAMETER]: 'all' },
          },
        ],
      }),
  };
}

registerEngineSourceReader({
  provider: 'northstar.recordtree',
  recordSources: [STOOD_HERE_SOURCE, WHERE_IT_WAS_SOURCE],
  record: async (at, wants) => {
    const { recordStays } = composed(at);
    if (!recordStays) return [];
    const { entityId, recordId } = at.record;
    const all = at.query.get(STAYS_PARAMETER) === 'all';
    const answers: RecordPartAnswer[] = [];
    for (const source of [STOOD_HERE_SOURCE, WHERE_IT_WAS_SOURCE]) {
      if (!wants(source)) continue;
      const answer = await toldOr(source, async () => {
        const found = await recordStays(at.view, {
          entityId,
          recordId,
          company: at.company,
          which: source === STOOD_HERE_SOURCE ? 'here' : 'there',
          all,
        });
        return found && staysAnswer(source, found, at.page.typeLabel, all);
      });
      if (answer) answers.push(answer);
    }
    return answers;
  },
});
