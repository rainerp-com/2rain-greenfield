/**
 * RECORD-FOLLOWS-2: two buttons that make one type from one record, told apart
 * by a choice each writes, in Customize: what the form offers and refuses, that
 * a design without them keeps its bytes, and the dates with a time.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  documentGenerationsOf,
  normalizeApplicationPackage,
  RECORDS_APART_OPERATION_READER,
} from '../../packages/canonical-model/src/index.js';
import { dateWrite } from '../../packages/canonical-model/src/copied-moment.js';
import {
  bindRecordFollowers,
  declaresRecordsApart,
} from '../../packages/canonical-model/src/record-follower.js';
import {
  documentGenerationSentence,
  documentGenerationTargets,
  draftDocumentGeneration,
} from '../../packages/customization/src/document-generation-draft.js';
import { renderReleaseDiff } from '../../packages/customization/src/render.js';
import { dayWords } from '../../packages/runtime/src/record-follows.js';
import {
  applyFollows,
  button,
  date,
  followChain,
  followsAuthored,
  id,
  type Json,
} from '../helpers/record-follows-fixture.js';
import {
  BACK,
  firstRule,
  madeBy,
  orderButtons,
  OUT,
  pairChain,
  pairTypes,
  secondRule,
} from '../helpers/record-pairs-fixture.js';

const [delivery, collection] = orderButtons();
const DIRECTION = id('field', 'job_direction');
const refused = (chain: readonly Json[]): string => {
  const answer = applyFollows(chain) as { status: string; message?: string };
  assert.equal(answer.status, 'refused', JSON.stringify(answer).slice(0, 300));
  return answer.message!;
};
const normal = (chain: readonly Json[]) =>
  normalizeApplicationPackage(followsAuthored(chain));

test('the second button names what each of the two writes; the first keeps its name and its right', () => {
  const one = followsAuthored([...pairTypes(), delivery!]);
  const two = followsAuthored([...pairTypes(), delivery!, collection!]);
  const made = documentGenerationsOf(
    normalizeApplicationPackage(two) as never,
  ).filter(({ sourceEntityId }) => sourceEntityId === id('entity', 'order'));
  assert.deepEqual(
    Object.fromEntries(
      made.map(({ operationId, target }) => [
        operationId,
        target.kind === 'create' && target.mark,
      ]),
    ),
    {
      [madeBy('order', 'job')]: { fieldId: DIRECTION, optionId: OUT },
      [madeBy('order', 'job', 'back')]: {
        fieldId: DIRECTION,
        optionId: BACK,
      },
    },
  );
  const said = renderReleaseDiff({
    diff: { changes: [] } as never,
    from: normalizeApplicationPackage(one) as never,
    storage: [],
    to: normalizeApplicationPackage(two) as never,
  }).text;
  assert.match(
    said,
    /“Plan delivery”: Each one it makes gets “Out” in “Direction”\. Records it made before keep what they have\. Where a record follows by this button, only what the button made follows from now on, not one typed by hand\./u,
  );
});

test('what cannot be told apart is refused, in the words of what to choose', () => {
  const mark = (value: Json | undefined): Json => ({
    ...collection!,
    target: { ...(collection!.target as Json), mark: value },
  });
  const beside = (value: Json | undefined) =>
    refused([...pairTypes(), delivery!, mark(value)]);
  assert.match(beside(undefined), /already has a button that creates a Job/u);
  assert.match(
    beside({ field: DIRECTION, option: BACK }),
    /^“Plan delivery” makes a Job from the same Order and writes nothing yet\. Say what it writes too/u,
  );
  assert.match(
    beside({ field: DIRECTION, option: BACK, first: BACK }),
    /another choice than this one/u,
  );
  assert.match(
    refused([
      ...pairTypes(),
      delivery!,
      collection!,
      {
        ...collection!,
        label: 'Plan another',
        target: {
          ...(collection!.target as Json),
          mark: { field: DIRECTION, option: BACK },
        },
      },
    ]),
    /^“Plan collection” makes a Job from the same Order\. Let this button write another choice/u,
  );
  // A stage is changed by an action only, and a text is no choice.
  for (const field of ['job_state', 'job_driver'])
    assert.match(
      refused([
        ...pairTypes(),
        {
          ...delivery!,
          target: {
            ...(delivery!.target as Json),
            mark: { field: id('field', field), option: OUT },
          },
        },
      ]),
      /^Choose a choice field of Job for Plan delivery to write\./u,
    );
});

test('two rules stand on one type; without the part a design keeps its bytes and its reader', () => {
  const both = normal([
    ...pairTypes(),
    delivery!,
    collection!,
    firstRule(),
    secondRule(),
  ]);
  assert.deepEqual(
    bindRecordFollowers(both)
      .map(({ label, apart, moment }) => [label, apart, moment])
      .sort()
      .reverse(),
    [
      ['Job (Out)', true, undefined],
      ['Job (Back)', true, undefined],
    ],
  );
  assert.ok(declaresRecordsApart(both));
  assert.ok(!declaresRecordsApart(normal(followChain())));
  assert.ok(!JSON.stringify(normal(followChain())).includes('"mark"'));
  assert.ok(RECORDS_APART_OPERATION_READER > 238);
});

test('the form offers the second button with the choices that are free, and says what each writes', () => {
  const offer = (chain: readonly Json[]) =>
    documentGenerationTargets(normal(chain)).find(
      (one) =>
        one.source === id('entity', 'order') &&
        one.entity === id('entity', 'job'),
    );
  const first = offer(pairTypes())!;
  assert.equal(first.whole, undefined);
  const targets = [offer([...pairTypes(), delivery!])!];
  const [target] = targets;
  assert.deepEqual(target!.whole, { writes: null });
  const input = {
    kind: 'declareDocumentGeneration',
    label: 'Plan collection',
    raiseFrom: target!.source,
    creates: target!.entity,
    backLink: target!.backLinks[0]!.id,
    copy: [
      { from: id('field', 'order_name'), to: id('field', 'job_name') },
      { from: id('field', 'order_comes_back'), to: id('field', 'job_day') },
    ],
  };
  assert.throws(
    () => draftDocumentGeneration(targets, input),
    /Say what this second button writes into a choice of the Job: Direction/u,
  );
  assert.throws(
    () =>
      draftDocumentGeneration(targets, {
        ...input,
        writesChoice: { field: DIRECTION, option: BACK },
      }),
    /Say what “Plan delivery” writes into Direction from now on/u,
  );
  const member = draftDocumentGeneration(targets, {
    ...input,
    writesChoice: { field: DIRECTION, option: BACK, first: OUT },
  });
  assert.deepEqual(member.target, collection!.target);
  assert.match(
    documentGenerationSentence(target!, member),
    /It writes “Back” into Direction, and “Plan delivery” writes “Out” there from now on/u,
  );
  const third = offer([...pairTypes(), delivery!, collection!]);
  assert.equal(third, undefined, 'no choice is free for a third button');
});

test('a date with a time: into a day or into a time, never the other way round', () => {
  const bound = bindRecordFollowers(normal(pairChain())).filter(
    ({ sourceLabel }) => sourceLabel === 'Visit',
  );
  assert.deepEqual(
    bound.map(({ moment }) => moment),
    ['time', 'time'],
  );
  const words = refused([
    ...pairTypes(),
    { kind: 'addField', entity: id('entity', 'visit'), field: date('Due') },
    button('Plan pick-up', 'visit', 'trip', ['visit_due', 'trip_at']),
  ]);
  assert.match(words, /they hold different kinds of value/u);
  assert.equal(
    dayWords('2031-06-10T16:30:00.000#-21600'),
    '10 June 2031, 16:30',
  );
  assert.deepEqual(dateWrite('2031-06-10T16:30:00.000#-21600'), {
    schemaVersion: 'northstar.date-time-value/v1',
    civil: '2031-06-10T16:30:00.000',
    offsetSeconds: -21600,
  });
  assert.equal(dateWrite('2031-06-10'), '2031-06-10');
  assert.equal(dateWrite(null), null);
});
