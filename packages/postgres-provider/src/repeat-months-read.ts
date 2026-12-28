/**
 * The reading half of `repeat-months-source.ts`: the months the engine of the
 * journals that repeat works out, each with its state and why.
 */
import {
  monthWords,
  repeatDayWords,
  repeatDebit,
  repeatLineWords,
  repeatNameOf,
  repeatRefusalWords,
  type RepeatMonth,
} from '../../canonical-model/src/monthly-books.js';
import {
  REPEAT_STATES,
  REPEATS,
  REPEATS_LIMIT,
  REPEATS_PROVIDER,
} from '../../canonical-model/src/repeat-months-source.js';
import {
  registerEngineSourceReader,
  type EngineRelation,
} from './engine-source-reads.js';
import {
  repeatsOf,
  type RepeatingJournal,
  type RepeatingJournals,
} from './repeating-journals.js';

type Rows = Extract<EngineRelation, { readonly kind: 'rows' }>['rows'];

function standing(
  all: RepeatingJournals,
  { repeatId, removed }: RepeatingJournal,
  { month, state, waits, draftId }: RepeatMonth,
): {
  readonly state: keyof typeof REPEAT_STATES;
  readonly note: string | null;
} {
  if (state === 'made')
    return draftId !== undefined && removed.includes(draftId)
      ? { state: 'removed', note: 'The month is not made again.' }
      : { state: 'made', note: null };
  if (state === 'closed')
    return {
      state: 'closed',
      note: `The books are closed through ${repeatDayWords(all.closedThrough!)}, so its journal is not made. It stands ready again if the books are reopened.`,
    };
  if (state === 'before')
    return {
      state: 'before',
      note: `${all.booksStart ? `The books start on ${repeatDayWords(all.booksStart)}` : 'The books have not started yet'}, so no journal is made.`,
    };
  if (waits !== undefined)
    return {
      state: 'waits',
      note:
        repeatRefusalWords(new Error(waits), month) ??
        'Make the journal on its own form to see why.',
    };
  const left = all.run.left.find(
    (one) => one.repeatId === repeatId && one.month === month,
  );
  return {
    state: 'ready',
    note: left ? `The daily run could not prepare it. ${left.reason}` : null,
  };
}

/** Every month whose day has come, of every journal that repeats. */
export const repeatRows = (
  all: RepeatingJournals,
  draftEntityId: string,
): Rows =>
  all.repeats.flatMap((repeat) =>
    repeat.months.map((month) => {
      const { state, note } = standing(all, repeat, month);
      return {
        rowId: `${repeat.repeatId} ${month.month}`,
        version: String(month.version),
        values: {
          [REPEATS.draft]:
            month.draftId === undefined
              ? null
              : `${draftEntityId} ${month.draftId}`,
          [REPEATS.name]: month.journal.memo || repeatNameOf(repeat.versions),
          [REPEATS.month]: monthWords(month.month),
          [REPEATS.day]: month.day,
          [REPEATS.amount]: repeatDebit(month.journal),
          [REPEATS.currency]: month.journal.currency,
          [REPEATS.lines]: repeatLineWords(month.journal).join(', '),
          [REPEATS.state]: REPEAT_STATES[state],
          [REPEATS.byRun]: String(
            month.draftId !== undefined && month.draftId in repeat.prepared,
          ),
          [REPEATS.note]: note,
        },
      };
    }),
  );

registerEngineSourceReader({
  provider: REPEATS_PROVIDER,
  prepare: async ({ view, company, pool }) => {
    const found = await repeatsOf(pool, view, company);
    if (!found) return { kind: 'rows', rows: [] };
    const { all, entityId } = found;
    // The engine reads the newest ones; a part is never told as the whole.
    if (all.total > all.repeats.length) return { kind: 'tooMany' };
    const rows = repeatRows(all, entityId);
    return rows.length > REPEATS_LIMIT
      ? { kind: 'tooMany' }
      : { kind: 'rows', rows };
  },
});
