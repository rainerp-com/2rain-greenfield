/**
 * RECORD-FOLLOWS-1: the order of one press, without a database: nothing is
 * kept without the yes, the same press again asks nothing, a part of a larger
 * commit does nothing unseen, and one press has a limit.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import type { BoundFollower } from '../../packages/canonical-model/src/record-follower.js';
import {
  FOLLOW_DEEDS_CAP,
  RecordFollowsRefusal,
  RecordFollowsReview,
  type FollowSource,
} from '../../packages/runtime/src/record-follows.js';
import {
  pressWithFollowers,
  tellAfterPosting,
  type FollowDoors,
  type FollowResult,
} from '../../packages/runtime/src/record-follows-press.js';

const entry = {
  operationId: 'make',
  buttonLabel: 'Make',
  date: { from: 'stop', to: 'day' },
  withoutRight: 'stop',
  sourceEntityId: 'a:entity.line',
  sourceLabel: 'Line',
  entityId: 'a:entity.job',
  label: 'Job',
  backLinkRelationId: 'back',
  updateOperationId: 'a:operation.job_update',
} as unknown as BoundFollower;

/** `count` lines get a day with one press; `done`: it was pressed before. */
function world(
  count: number,
  options: {
    done?: true;
    inside?: true;
    /** Each line has a job already, which this person may not see. */
    hidden?: 'goOn' | 'stop';
    /** So many tries that another person's lock ends. */
    lost?: number;
    /** No job yet, and this person has no right at all on jobs. */
    noRight?: 'goOn' | 'stop';
  } = {},
) {
  const without = options.hidden ?? options.noRight;
  const rule = without
    ? ({ ...entry, withoutRight: without } as BoundFollower)
    : entry;
  let lost = options.lost ?? 0;
  let given = false;
  const kept: string[] = [];
  const doors: FollowDoors<string, FollowResult> = {
    entries: [rule],
    host: {
      verifying: () => false,
      inside: () => options.inside === true,
      together: async (_view, _attempt, undo, work) => {
        const [was, before] = [given, kept.length];
        const back = () => {
          given = was;
          kept.length = before;
        };
        try {
          const value = await work();
          if (undo) back();
          return value;
        } catch (error) {
          back();
          throw error;
        }
      },
      asPart: (view, _id, run) => run(view),
      open: () => Promise.resolve(options.done ? 'done' : 'new'),
      sources: (_view, _entries, records) =>
        Promise.resolve(
          records[0]?.entityId !== entry.sourceEntityId
            ? []
            : Array.from({ length: count }, (_, at) => ({
                entry: rule,
                source: {
                  recordId: String(at),
                  revision: 1,
                  company: 'c',
                  needed: given,
                  day: given ? '2031-06-12' : null,
                  title: `L${String(at)}`,
                } satisfies FollowSource,
              })),
        ),
      followers: (_view, _entry, { recordId }) =>
        Promise.resolve(
          options.hidden
            ? [
                {
                  recordId: `job-${recordId}`,
                  revision: 1,
                  day: '2031-06-01',
                  title: 'Secret',
                  calledOff: false,
                  // Every other one is started already.
                  started: Number(recordId) % 2 === 1,
                  callOff: null,
                  billed: false,
                },
              ]
            : [],
        ),
      made: () => Promise.resolve([]),
    },
    reach: (_view, { operationId }) => ({
      records:
        operationId === 'save'
          ? [{ entityId: entry.sourceEntityId, recordId: '0' }]
          : [],
      named: [],
      makes: [],
      steps: [],
    }),
    press: () => {
      if (lost > 0) {
        lost -= 1;
        return Promise.reject(
          Object.assign(new Error('deadlock detected'), { code: '40P01' }),
        );
      }
      given = true;
      kept.push('saved');
      return Promise.resolve({ outcome: 'succeeded' });
    },
    deed: (_view, { operationId }) => {
      kept.push(operationId);
      return Promise.resolve({ outcome: 'succeeded' });
    },
    may: () => Promise.resolve(!options.noRight),
    mayReadType: () => Promise.resolve(!options.noRight),
    mayRead: (_view, operationId) =>
      Promise.resolve(
        !options.hidden || operationId !== entry.updateOperationId,
      ),
    key: (press, part) => `${press}:${part}`,
  };
  const press = (yes: { ask?: true; read?: string; channel?: string } = {}) =>
    pressWithFollowers(
      doors,
      'view',
      { operationId: 'save', idempotencyKey: 'k', input: null },
      'c',
      [rule],
      'attempt',
      { channel: 'UI', ...yes },
    );
  const post = () =>
    tellAfterPosting(doors, 'view', {
      operationId: 'save',
      idempotencyKey: 'k',
      input: null,
    });
  return { press, post, kept, doors };
}
const asked = async (run: Promise<unknown>) => {
  try {
    await run;
  } catch (error) {
    return error;
  }
  throw new Error('nothing was asked');
};

test('without the yes nothing is kept; with it exactly what was read', async () => {
  const { press, kept } = world(2);
  const question = await asked(press());
  assert.ok(question instanceof RecordFollowsReview);
  assert.deepEqual(question.sentences, [
    'Job for 12 June 2031 is planned (Line “L0”).',
    'Job for 12 June 2031 is planned (Line “L1”).',
  ]);
  assert.deepEqual(kept, []);
  const looked = await press({ ask: true });
  assert.equal(looked.lines.length, 2);
  assert.deepEqual(kept, [], 'a look leaves nothing');
  const wrong = await asked(press({ read: '0'.repeat(64) }));
  assert.ok(wrong instanceof RecordFollowsReview && wrong.changed);
  await press({ read: question.digest });
  assert.deepEqual(kept, ['saved', 'make', 'make']);
});

test('the same press sent again asks nothing and does nothing more', async () => {
  const { press, kept } = world(1, { done: true });
  const again = await press({ read: 'f'.repeat(64) });
  assert.deepEqual(again.lines, []);
  assert.deepEqual(kept, ['saved'], 'only the press itself, which replays');
});

test('a part of a larger commit, and a door without a page, do nothing unseen', async () => {
  const part = world(1, { inside: true });
  const inside = await asked(part.press());
  assert.ok(inside instanceof RecordFollowsRefusal);
  assert.ok(!part.kept.includes('make'));
  const file = world(1);
  const said = await asked(file.press({ channel: 'IMPORT' }));
  assert.ok(said instanceof RecordFollowsRefusal);
  assert.match(said.sentence, /A file cannot do that/u);
  assert.deepEqual(file.kept, []);
});

test('one press has a limit, and says it', async () => {
  const most = await world(FOLLOW_DEEDS_CAP).press({ ask: true });
  assert.equal(most.lines.length, FOLLOW_DEEDS_CAP);
  const over = world(FOLLOW_DEEDS_CAP + 1);
  const said = await asked(over.press({ ask: true }));
  assert.ok(said instanceof RecordFollowsRefusal);
  assert.match(said.sentence, /^One press changes at most 60 records/u);
  assert.deepEqual(over.kept, []);
});

test('of those the person may not see: one sentence for a press, however many, whatever stands', async () => {
  const text =
    'Something that belongs to this record may have to change with it, and you may not see it. Ask somebody who may.';
  for (const count of [1, 2, 10]) {
    const { press, kept } = world(count, { hidden: 'goOn' });
    const { lines } = await press();
    assert.deepEqual(
      lines.map((one) => [one.text, one.sourceId, one.followerId, one.day]),
      [[text, null, null, null]],
    );
    assert.deepEqual(kept, ['saved'], 'nothing is done to them');
    const stopped = world(count, { hidden: 'stop' });
    const said = await asked(stopped.press());
    assert.ok(said instanceof RecordFollowsRefusal);
    assert.equal(said.sentence, text.replace('Ask', 'Nothing was saved. Ask'));
    assert.deepEqual(stopped.kept, []);
  }
});

test('without any right on that type the words are the same where there is none yet', async () => {
  const one = world(2, { noRight: 'goOn' });
  const there = await world(2, { hidden: 'goOn' }).press();
  assert.deepEqual((await one.press()).lines, there.lines);
  assert.deepEqual(one.kept, ['saved']);
  assert.deepEqual(
    (await world(2, { noRight: 'goOn' }).post()).lines,
    (await world(2, { hidden: 'goOn' }).post()).lines,
  );
  const [stopped, hidden] = await Promise.all(
    [world(1, { noRight: 'stop' }), world(1, { hidden: 'stop' })].map((w) =>
      asked(w.press()),
    ),
  );
  assert.ok(stopped instanceof RecordFollowsRefusal);
  assert.ok(hidden instanceof RecordFollowsRefusal);
  assert.equal(stopped.sentence, hidden.sentence);
});

test('a save that loses to another person’s lock is tried once more, and then says so', async () => {
  const once = world(1, { lost: 1 });
  const question = await asked(once.press());
  assert.ok(question instanceof RecordFollowsReview, String(question));
  await once.press({ read: question.digest });
  assert.deepEqual(once.kept, ['saved', 'make']);
  const twice = world(1, { lost: 2 });
  const said = await asked(twice.press());
  assert.ok(said instanceof RecordFollowsRefusal, String(said));
  assert.match(said.sentence, /Nothing was saved\. Try again\.$/u);
  assert.deepEqual(twice.kept, []);
});

test('a posting is never stopped, does nothing to what follows, and says what is left to do', async () => {
  const { post, kept } = world(1);
  const told = await post();
  assert.deepEqual(
    told.lines.map(({ text }) => text),
    [
      'A Job for 12 June 2031 is needed now (Line “L0”), and is not made by this. Press “Make” on the page of the Line.',
    ],
  );
  assert.deepEqual(kept, ['saved']);
  const unread = world(1);
  Object.assign(unread.doors.host, {
    sources: () => Promise.reject(new RecordFollowsRefusal('too many')),
  });
  const done = await unread.post();
  assert.equal(done.result.outcome, 'succeeded');
  assert.match(done.lines[0]!.text, /^This is done\. What follows/u);
});
