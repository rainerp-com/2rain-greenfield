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

/** A made-up act of the catalogue's own shape: a name hangs on another answer,
 * and a text has two lines. */
const nameFor = (act: string, answers: StepAnswers) => {
  const asked: StepAnswers[] = [];
  const gate = preparedActGateway({
    offers: () =>
      Promise.resolve(
        new Map([
          [
            act,
            [
              {
                actId: act,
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
          read: (
            _: unknown,
            __: unknown,
            given: StepAnswers,
            { filled }: { filled: boolean },
          ) => {
            asked.push(given);
            return Promise.resolve(
              filled
                ? { kind: 'review', title: '', parts: [], agreed: given }
                : {
                    kind: 'ask',
                    choices: {
                      link: [{ id: 'one', label: 'Its place' }],
                      // Nothing can be offered before the link is known.
                      to: given.link ? [{ id: 'north', label: 'North' }] : [],
                    },
                  },
            );
          },
        }),
      }) as never,
    operationGateway: {} as never,
  });
  return (typed: StepAnswers) =>
    gate.read(
      { release: { releaseId: 'one' } } as never,
      act,
      thing,
      answers,
      typed,
      { filled: true, search: {} },
    );
};

test('a stated choice that hangs on another answer is told by its name', async () => {
  const seen = await nameFor('northstar.steps:act.change_link', {
    link: 'one',
    to: 'north',
  })({});
  assert.ok(seen.kind === 'review', JSON.stringify(seen));
  assert.deepEqual(
    seen.stated.map(({ value }) => value),
    ['Its place', 'North'],
  );
});

test('a stated text of two lines stays told as stated when a browser sends it back', async () => {
  const read = nameFor(ACT, { words: 'Dear Ona,\nit is time.' });
  const same = await read({ words: 'Dear Ona,\r\nit is time.' });
  assert.ok(same.kind === 'review', JSON.stringify(same));
  assert.equal(same.stated.length, 1);
  const other = await read({ words: 'Dear Ona,\r\nnever mind.' });
  assert.ok(other.kind === 'review', JSON.stringify(other));
  assert.deepEqual(other.stated, []);
});
