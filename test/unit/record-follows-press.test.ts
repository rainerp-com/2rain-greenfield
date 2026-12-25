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
function world(count: number, options: { done?: true; inside?: true } = {}) {
  let given = false;
  const kept: string[] = [];
  const doors: FollowDoors<string, FollowResult> = {
    entries: [entry],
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
                entry,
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
      followers: () => Promise.resolve([]),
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
      given = true;
      kept.push('saved');
      return Promise.resolve({ outcome: 'succeeded' });
    },
    deed: (_view, { operationId }) => {
      kept.push(operationId);
      return Promise.resolve({ outcome: 'succeeded' });
    },
    may: () => Promise.resolve(true),
    mayRead: () => Promise.resolve(true),
    key: (press, part) => `${press}:${part}`,
  };
  const press = (yes: { ask?: true; read?: string; channel?: string } = {}) =>
    pressWithFollowers(
      doors,
      'view',
      { operationId: 'save', idempotencyKey: 'k', input: null },
      'c',
      [entry],
      'attempt',
      { channel: 'UI', ...yes },
    );
  return { press, kept };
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
