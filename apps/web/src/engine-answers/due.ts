import type { DueAnswer } from '../../../../packages/canonical-model/src/due-again.js';
import {
  DUE_COLUMNS,
  DUE_SOURCE,
} from '../../../../packages/canonical-model/src/due-again-source.js';
import type { RecordPartAnswer } from '../../../../packages/canonical-model/src/record-parts.js';
import { DUE_REFUSALS, dueWords } from '../due-again.js';
import { registerEngineSourceReader } from '../../../../packages/postgres-provider/src/engine-source-reads.js';
import { composed } from './composed.js';
import { named, row } from './rows.js';
import { dueAgainOf } from '../../../../packages/canonical-model/src/due-again.js';

/** SERVICE-DUE-1: what is due on this record, or about it. */
export function dueAnswer(due: DueAnswer, own: string): RecordPartAnswer {
  const base = { source: DUE_SOURCE, columns: named(DUE_COLUMNS), rows: [] };
  if (due.kind !== 'due')
    return {
      ...base,
      say: [
        due.kind === 'unavailable'
          ? 'Not shown: you may not open every list this is worked out from.'
          : DUE_REFUSALS[due.kind],
      ],
    };
  const link = (entityId: string, recordId: string, title: string) => ({
    text: title || 'Open',
    record: { entityId, recordId },
  });
  return {
    ...base,
    ...(due.rows.length && { caption: `Worked out for ${due.today}` }),
    rows: due.rows.map((one, at) => {
      const words = dueWords(one);
      return row(
        DUE_COLUMNS,
        `${one.record.id}/${String(at)}`,
        [
          one.label,
          one.record.id === own
            ? null
            : link(one.record.entityId, one.record.id, one.title),
          one.about && one.about.id !== own
            ? link(one.about.entityId, one.about.id, one.about.title)
            : null,
          words.status,
          words.next,
          words.last,
          one.open
            ? link(one.open.entityId, one.open.id, one.open.title)
            : { text: '' },
        ],
        words.notes,
      );
    }),
    say: [
      ...(due.rows.length ? [] : ['Nothing is due again on this record.']),
      ...(due.more
        ? [
            `${String(due.more)} more are not on this page. Finish or narrow what is shown to see them.`,
          ]
        : []),
      ...(due.withheld
        ? [
            `${String(due.withheld)} other kinds of due work are not shown: you may not open every list they are worked out from.`,
          ]
        : []),
    ],
  };
}

registerEngineSourceReader({
  provider: 'northstar.due',
  recordSources: [DUE_SOURCE],
  record: async (at) => {
    const { view, record, company } = at;
    const { dueAgain } = composed(at);
    if (!company || record.archived || !dueAgain) return [];
    const { rules } = dueAgainOf(view.projections.surface.payload);
    if (
      !rules.some(
        (rule) =>
          rule.entityId === record.entityId ||
          rule.about?.entityId === record.entityId,
      )
    )
      return [];
    const due = await dueAgain.read(view as never, {
      company,
      record: { entityId: record.entityId, id: record.recordId },
    });
    return due.kind === 'undeclared' ? [] : [dueAnswer(due, record.recordId)];
  },
});
