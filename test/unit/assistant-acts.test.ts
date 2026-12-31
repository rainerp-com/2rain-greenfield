/**
 * SAY-ENTRY-1: an act of the catalogue as the assistant does it, over an engine
 * made up here: only an act that is opened, only what the person read, once.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  STEP_CATALOG,
  type StepButtonEntry,
} from '../../packages/canonical-model/src/step-catalog.js';
import {
  assistantActs,
  assistantStands,
} from '../../packages/postgres-provider/src/assistant-acts.js';
import { journalRepeatEngine } from '../../packages/postgres-provider/src/journal-repeat-step.js';
import {
  stepEngines,
  type StepEngine,
} from '../../packages/postgres-provider/src/step-engines.js';
import {
  booksAuthored,
  NS,
  repeats,
} from '../helpers/monthly-books-designs.js';

const DRAFT = `${NS}:entity.bookkeeping_draft`;
const LINE = `${NS}:entity.bookkeeping_draft_line`;

test("only the acts that are opened are the assistant's", () => {
  const all = assistantStands(booksAuthored([repeats()]));
  assert.deepEqual(
    all.map(({ entry, offer }) => [entry.kind, offer.entityId]).sort(),
    [
      ['repeat', DRAFT],
      ['turnBack', DRAFT],
    ],
  );
  // Every type that an act writes is told, its lines as well.
  for (const { writes } of all) assert.deepEqual(writes, [DRAFT, LINE]);
  // Without the part of the company there is nothing to repeat.
  assert.deepEqual(
    assistantStands(booksAuthored([])).map(({ entry }) => entry.kind),
    ['turnBack'],
  );
  const opened = Object.values(STEP_CATALOG).filter(
    (one) => one.byAssistant === 'withYes',
  );
  assert.deepEqual(opened.map(({ kind }) => kind).sort(), [
    'repeat',
    'turnBack',
  ]);
  for (const { button } of opened)
    assert.ok(typeof button !== 'string' && !button.ownerOnly);
});

/** One act over an engine that says what the test tells it to. */
function bench({ may = true, eligible = true } = {}) {
  const entry = STEP_CATALOG.turnBack as StepButtonEntry;
  let figure = '10.00';
  let offered = true;
  const done: string[] = [];
  const engine: StepEngine = {
    kind: 'turnBack',
    may: () => Promise.resolve(may),
    read: (_view, _thing, { day }, { filled }) =>
      Promise.resolve(
        filled && day
          ? {
              kind: 'review' as const,
              parts: [
                { kind: 'facts' as const, rows: [{ label: 'On', value: day }] },
              ],
              agreed: { figure, day },
              locks: null,
              run: ({ requestKey, byAi }) => {
                done.push(
                  `${requestKey} ${byAi ? 'AGENT' : 'UI'} ${figure} ${day}`,
                );
                return Promise.resolve({
                  kind: 'done' as const,
                  says: ['Done.'],
                });
              },
            }
          : {
              kind: 'ask' as const,
              parts: [],
              starts: { day: '2026-01-31' },
              unsaid: { day: '2026-01-15' },
              problem: null,
            },
      ),
  };
  const acts = assistantActs({
    stands: () =>
      Promise.resolve(
        offered
          ? [
              {
                entry,
                offer: {
                  entityId: 'a:entity.slip',
                  operationIds: ['a:operation.post'],
                },
                writes: ['a:entity.slip'],
              },
            ]
          : [],
      ),
    engines: stepEngines([engine]),
    receipts: (_view, _operations, key) =>
      Promise.resolve(done.some((one) => one.startsWith(key))),
    operationGateway: {
      previewTaskEligibility: () =>
        Promise.resolve(eligible ? 'eligible' : 'ineligible'),
    } as never,
  });
  const view = { release: { releaseId: 'r' } } as never;
  const thing = {
    entityId: 'a:entity.slip',
    company: 'c',
    recordId: 'one',
    rowId: null,
  };
  return {
    done,
    changes: (now: string) => (figure = now),
    takenOut: () => (offered = false),
    did: (key: string) =>
      acts.did(view, 'turnBack', thing, { receipt: key, own: 'n' }),
    read: (answers = {}, act = 'turnBack') =>
      acts.read(view, act, thing, answers),
    run: (answers: Record<string, string>, digest: string, key = 'k') =>
      acts.run(view, 'turnBack', thing, answers, digest, {
        receipt: key,
        own: 'n',
      }),
  };
}

test('what is left unsaid is what the engine says of words, not the start of a form', async () => {
  const b = bench();
  const read = await b.read();
  assert.ok(read.kind === 'review');
  assert.deepEqual(read.answers, { day: '2026-01-15' });
  const said = await b.read({ day: '2026-02-30' });
  assert.match(
    said.kind === 'refused' ? said.sentence : '',
    /a day that exists/u,
  );
  const other = await b.read({ date: '2026-02-01' });
  assert.match(
    other.kind === 'refused' ? other.sentence : '',
    /does not ask for date/u,
  );
  assert.equal((await b.read({}, 'writeOff')).kind, 'refused');
});

test('a reading that differs from the card is refused before anything is done', async () => {
  const b = bench();
  const read = await b.read();
  assert.ok(read.kind === 'review');
  b.changes('11.00');
  const late = await b.run(read.answers, read.digest);
  assert.equal(late.kind, 'refused');
  assert.deepEqual(b.done, []);
  // The very reading is done, by the assistant, once under its key.
  b.changes('10.00');
  assert.equal((await b.run(read.answers, read.digest)).kind, 'done');
  assert.equal((await b.run(read.answers, read.digest)).kind, 'done');
  assert.deepEqual(b.done, ['k AGENT 10.00 2026-01-15']);
});

test('an act that is taken out of the design after it was done is still known as done', async () => {
  const b = bench();
  const read = await b.read();
  assert.ok(read.kind === 'review');
  assert.equal((await b.run(read.answers, read.digest)).kind, 'done');
  b.takenOut();
  // By its key alone, asked for or pressed again; nothing is done twice.
  assert.equal((await b.did('k'))?.kind, 'done');
  assert.equal((await b.run(read.answers, read.digest)).kind, 'done');
  assert.equal(b.done.length, 1);
  // Another key was never done, and the act is not here any more.
  assert.equal(await b.did('other'), null);
  const late = await b.run(read.answers, read.digest, 'other');
  assert.match(late.kind === 'refused' ? late.sentence : '', /does not have/u);
  assert.equal(b.done.length, 1);
});

test('nobody without the right reads anything of it', async () => {
  for (const no of [{ may: false }, { eligible: false }]) {
    const read = await bench(no).read();
    assert.match(
      read.kind === 'refused' ? read.sentence : '',
      /You need the right to post journals here/u,
    );
  }
});

test('a repeat says what it does not copy, to a person and on the card', async () => {
  const thing = { entityId: DRAFT, company: 'c', recordId: 'one', rowId: null };
  const line = (side: 'D' | 'C') => ({ account: '6000', side, amount: '20' });
  const says = async (leftOut: readonly string[]) => {
    const seen = await journalRepeatEngine({
      repeats: {
        beside: () => Promise.resolve({ entityId: DRAFT }),
        read: () => Promise.resolve({ repeats: [] }),
        journal: () =>
          Promise.resolve({
            date: '2027-04-01',
            opening: false,
            reverses: false,
            leftOut,
            journal: {
              currency: 'CAD',
              memo: 'Rent',
              lines: [line('D'), line('C')],
            },
          }),
      } as never,
      pool: null as never,
      actorIssuer: null as never,
    }).read(
      {
        projections: {
          surface: {
            payload: {
              surfaces: [
                {
                  form: {
                    fields: [{ fieldId: 'a:field.cost_place', label: 'Site' }],
                  },
                },
              ],
            },
          },
        },
      } as never,
      thing,
      { first: '2027-05-01', last: '2027-07-01' },
      { search: {}, byButton: [], filled: true },
    );
    assert.ok(seen.kind === 'review', JSON.stringify(seen));
    return seen.parts
      .flatMap((part) => (part.kind === 'follows' ? part.sentences : []))
      .map(String)
      .join(' ');
  };
  assert.match(
    await says(['a:field.cost_place', 'a:field.other']),
    /Not copied, so fill it in on each draft: Site, Field other\./u,
  );
  assert.doesNotMatch(await says([]), /Not copied/u);
});
