/** STANDING-YES-1, slice 1: a program stated an address, and whoever says yes may
 * send only to the one on record. The engine here is made up; only what the gate
 * hands it, and tells the person, counts. */
import assert from 'node:assert/strict';
import test from 'node:test';

import { preparedActGateway } from '../../packages/postgres-provider/src/prepared-act-gateway.js';
import type {
  StepAnswers,
  StepThing,
} from '../../packages/postgres-provider/src/step-engines.js';

const ACT = 'northstar.steps:act.email_paper';
const OWN = 'accounts@glorp.test';
const OTHER = 'elsewhere@glorp.test';
const thing: StepThing = {
  entityId: 'northstar.app:entity.custom_glorp',
  recordId: '71000000-0000-4000-8000-0000000000a1',
  company: '71000000-0000-4000-8000-0000000000c1',
  rowId: null,
};

const gateFor = (mayChange: boolean) => {
  const given: StepAnswers[] = [];
  const gate = preparedActGateway({
    offers: () =>
      Promise.resolve(
        new Map([
          [
            ACT,
            [
              {
                actId: ACT,
                offer: {
                  entityId: thing.entityId,
                  needs: 'any',
                  operationIds: [],
                },
              },
            ],
          ],
        ]) as never,
      ),
    engines: () =>
      ({
        of: () => ({
          may: () => Promise.resolve(true),
          read: (_: unknown, __: unknown, answers: StepAnswers) => {
            given.push(answers);
            const to = answers.address;
            if (to && to !== OWN && !mayChange)
              return Promise.resolve({
                kind: 'refused',
                reason: 'refused',
                sentence: 'You may send only to the address on record.',
              });
            return Promise.resolve(
              to || Object.keys(answers).length
                ? {
                    kind: 'review',
                    title: '',
                    parts: [],
                    agreed: { to: to ?? OWN },
                  }
                : {
                    kind: 'ask',
                    ...(!mayChange && { closed: { address: 'Fixed' } }),
                  },
            );
          },
        }),
      }) as never,
    operationGateway: {} as never,
  });
  const read = (typed: StepAnswers = {}) =>
    gate.read(
      { release: { releaseId: 'one' } } as never,
      ACT,
      thing,
      { address: OTHER, subject: 'A paper' },
      typed,
      {
        filled: true,
        search: {},
      },
    );
  return { given, read };
};

test('a stated address that this person may not write is left out and named', async () => {
  const { given, read } = gateFor(false);
  const seen = await read();
  assert.ok(seen.kind === 'review', JSON.stringify(seen));
  assert.equal(seen.dropped.length, 1);
  assert.notEqual(given.at(-1)!.address, OTHER);
  assert.ok(!seen.stated.some(({ value }) => value === OTHER));
});
test('whoever may write another address reads it as stated by the program', async () => {
  const { read } = gateFor(true);
  const seen = await read();
  assert.ok(seen.kind === 'review', JSON.stringify(seen));
  assert.deepEqual(seen.dropped, []);
  assert.ok(seen.stated.some(({ value }) => value === OTHER));
  // What the person changed is theirs.
  const own = await read({ address: OWN });
  assert.ok(own.kind === 'review', JSON.stringify(own));
  assert.ok(!own.stated.some(({ value }) => value === OTHER || value === OWN));
});
