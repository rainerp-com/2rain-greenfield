/**
 * CHAT-BLOCK-1: a harbour and an engine that no line of the program names. "The
 * harbour radio" is a talk about one mooring, between whoever may read it; "My
 * pumps" run and can be stopped; "My errands" are ticked off; "My logbook" is a talk
 * about the person alone. What was said is kept in this file: a block asks the
 * source and knows nothing of that.
 */
import {
  registerEngineSourceProvider,
  type EngineSourceDeclaration,
} from '../../packages/canonical-model/src/engine-sources.js';
import { rows } from '../../packages/canonical-model/src/record-fact.js';
import { registerEngineSourceReader } from '../../packages/postgres-provider/src/engine-source-reads.js';
import { registerFormActs } from '../../packages/postgres-provider/src/form-act-engines.js';

export const MOORINGS = 'custom_moorings';
const TYPE = `northstar.app:entity.${MOORINGS}`;
const P = 'test.harbour';
export const RADIO = `${P}:source.radio`;
export const PUMPS = `${P}:source.pumps`;
export const ERRANDS = `${P}:source.errands`;
export const LOGBOOK = `${P}:source.logbook`;
export const column = (local: string) => `${P}:column.${local}`;
const ref = (local: string) => ({ columnId: column(local) });
const text = (local: string, label: string) => ({
  columnId: column(local),
  label,
  value: { kind: 'text' as const },
});
const choice = (local: string, label: string, ...options: string[]) => ({
  columnId: column(local),
  label,
  value: {
    kind: 'choice' as const,
    options: options.map((optionId) => ({ optionId, label: optionId })),
  },
});
const moment = (local: string, label: string) => ({
  columnId: column(local),
  label,
  value: { kind: 'instant' as const },
});

registerEngineSourceProvider({
  provider: P,
  formed: true,
  sources: (revision): readonly EngineSourceDeclaration[] => {
    const list = rows(revision, 'queries').find(
      (query) => query.queryId === `northstar.app:query.${MOORINGS}_list`,
    );
    if (!list) return [];
    const common = (sourceId: string, label: string) => ({
      sourceId,
      label,
      companies: 'one' as const,
      speaksOf: 'now' as const,
      parts: [
        {
          partId: sourceId.replace(':source.', ':part.'),
          label,
          rests: { queryIds: [String(list.queryId)], fieldIds: [] },
        },
      ],
      limits: { rows: 100 },
    });
    return [
      {
        ...common(RADIO, 'Harbour radio'),
        limits: { rows: 2_000 },
        row: 'One call about a mooring.',
        columns: [
          {
            columnId: column('mooring'),
            label: 'Mooring',
            value: { kind: 'record', typeIds: [TYPE] },
          },
          text('who', 'Who'),
          moment('when', 'When'),
          text('words', 'Words'),
        ],
        narrowedBy: [column('mooring')],
        order: [{ columnId: column('when'), direction: 'ascending' }],
        form: {
          kind: 'talk',
          of: ref('mooring'),
          by: ref('who'),
          when: ref('when'),
          words: ref('words'),
          box: { label: 'Call the harbour', hint: 'Over' },
          takes: ['say'],
        },
      },
      {
        ...common(PUMPS, 'My pumps'),
        rows: 'mine',
        // It grows for good, so whoever shows it says how far back it goes.
        reaches: { column: ref('since'), days: 30, most: 90 },
        row: 'One pump that this person started.',
        columns: [
          text('pump', 'Pump'),
          choice('stands', 'Stands', 'working', 'done'),
          text('now', 'Now'),
          moment('since', 'Since'),
        ],
        order: [{ columnId: column('since'), direction: 'descending' }],
        form: {
          kind: 'standing',
          name: ref('pump'),
          group: ref('stands'),
          says: ref('now'),
          since: ref('since'),
          called: ['pump', 'pumps'],
          takes: ['stop'],
        },
      },
      {
        ...common(ERRANDS, 'My errands'),
        rows: 'mine',
        row: 'One errand of this person.',
        columns: [
          text('errand', 'Errand'),
          choice('state', 'State', 'open', 'done'),
          {
            columnId: column('place'),
            label: 'Place',
            value: { kind: 'count', unit: 'errands' },
          },
        ],
        order: [{ columnId: column('place'), direction: 'ascending' }],
        form: {
          kind: 'ticks',
          title: ref('errand'),
          state: ref('state'),
          takes: ['add', 'tick', 'reorder'],
        },
      },
      {
        ...common(LOGBOOK, 'My logbook'),
        rows: 'mine',
        row: 'One line this person wrote.',
        columns: [
          text('book', 'Book'),
          text('who', 'Who'),
          moment('when', 'When'),
          text('words', 'Words'),
          choice('entry', 'Entry', 'mine'),
        ],
        narrowedBy: [column('book')],
        order: [{ columnId: column('when'), direction: 'ascending' }],
        form: {
          kind: 'talk',
          of: ref('book'),
          by: ref('who'),
          when: ref('when'),
          words: ref('words'),
          entry: ref('entry'),
          box: { label: 'Write in the logbook', hint: 'A line' },
          takes: ['say'],
        },
      },
    ];
  },
});

export const said: { at: string; who: string; words: string }[] = [];
/** The lines of a logbook, by its person and company. */
export const logged = new Map<string, string[]>();
export const stopped = new Set<string>();
/** What came through the door to the half that puts one before another. */
export const asked: string[] = [];
const errands = new Map<
  string,
  { id: string; title: string; done: boolean }[]
>();
const errandsOf = (person: string, company: string) => {
  const key = `${person} ${company}`;
  const all = errands.get(key) ?? [];
  errands.set(key, all);
  return all;
};

registerEngineSourceReader({
  provider: P,
  source: ({ person, companies }, sourceId, _parts, only) => {
    const { company } = companies[0]!;
    const mine = `${person.principalId} ${company}`;
    const about = only?.by?.values[0];
    return Promise.resolve({
      kind: 'rows',
      rows:
        sourceId === RADIO
          ? said
              .map((one, no) => ({ ...one, no }))
              .filter(({ at }) => at === `${about ?? ''} ${company}`)
              .map(({ who, words, no }) => ({
                rowId: `call-${String(no)}`,
                values: {
                  [column('mooring')]: about!,
                  [column('who')]: who,
                  [column('when')]: new Date(
                    Date.parse('2026-12-10T08:00:00Z') + no * 60_000,
                  ).toISOString(),
                  [column('words')]: words,
                },
              }))
          : sourceId === PUMPS
            ? [
                {
                  rowId: `pump-${mine.replaceAll(' ', '-')}`,
                  values: {
                    [column('pump')]: 'North pump',
                    [column('stands')]: stopped.has(mine) ? 'done' : 'working',
                    [column('now')]: stopped.has(mine) ? 'Stopped' : 'Pumping',
                    [column('since')]: '2026-12-10T08:00:00.000Z',
                  },
                },
              ]
            : sourceId === LOGBOOK
              ? (logged.get(mine) ?? []).map((words, no) => ({
                  rowId: `line-${String(no)}`,
                  values: {
                    [column('book')]: 'mine',
                    [column('who')]: 'Me',
                    [column('when')]: new Date(
                      Date.parse('2026-12-10T08:00:00Z') + no * 60_000,
                    ).toISOString(),
                    [column('words')]: words,
                    [column('entry')]: 'mine',
                  },
                }))
              : errandsOf(person.principalId, company).map((one, place) => ({
                  rowId: one.id,
                  values: {
                    [column('errand')]: one.title,
                    [column('state')]: one.done ? 'done' : 'open',
                    [column('place')]: String(place + 1),
                  },
                })),
    });
  },
});
/** The name a call stands under: the test says who is who. */
export const callers = new Map<string, string>();
registerFormActs(P, {
  say: ({ view, company, record, sourceId }, { text: words }) => {
    if (sourceId === LOGBOOK) {
      const book = `${view.principalId} ${company}`;
      logged.set(book, [...(logged.get(book) ?? []), words!]);
      return Promise.resolve(null);
    }
    said.push({
      at: `${record!.entityId} ${record!.recordId} ${company}`,
      who: callers.get(view.principalId) ?? 'Somebody',
      words: words!,
    });
    return Promise.resolve(null);
  },
  stop: ({ view, company }, { rowId }) => {
    asked.push(`stop ${String(rowId)}`);
    stopped.add(`${view.principalId} ${company}`);
    return Promise.resolve(null);
  },
  add: ({ view, company }, { text: title }) => {
    const all = errandsOf(view.principalId, company);
    all.push({ id: `e${String(all.length + 1)}`, title: title!, done: false });
    return Promise.resolve(null);
  },
  tick: ({ view, company }, { rowId, done }) => {
    const one = errandsOf(view.principalId, company).find(
      ({ id }) => id === rowId,
    );
    if (!one || one.done === done) return Promise.resolve({ refused: 'over' });
    one.done = done === true;
    return Promise.resolve(null);
  },
  // It trusts what it is given: the door has proved both rows.
  reorder: ({ view, company }, { rowId, before }) => {
    asked.push(`${rowId!} before ${String(before)}`);
    const all = errandsOf(view.principalId, company);
    const [one] = all.splice(
      all.findIndex(({ id }) => id === rowId),
      1,
    );
    const at = all.findIndex(({ id }) => id === before);
    all.splice(at < 0 ? all.length : at, 0, one!);
    return Promise.resolve(null);
  },
});
