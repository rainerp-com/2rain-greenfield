import assert from 'node:assert/strict';
import test from 'node:test';

import type { UpgradeAnswer } from '../../packages/customization/src/upgrade-answers.js';
import {
  answerProblem,
  type UpgradeAsk,
} from '../../packages/customization/src/upgrade-asks.js';
import { text } from '../helpers/bakery.js';

/** UPGRADE-REPAIR-1: an answer holds for one finding of one change, and takes
 * with it only what was listed. */
const id = (last: string) => `00000000-0000-4000-8000-00000000000${last}`;
const place = (last: string) => ({ patchId: id(last), member: 0 });
const ask = (
  last: string,
  code: string,
  rests: readonly string[] = [],
): UpgradeAsk => ({
  place: place(last),
  title: `Change ${last}`,
  findings: [{ code, subject: `northstar.app:field.item_${last}` } as never],
  change: text(`Field ${last}`) as never,
  leaveOut: {
    with: rests.map((one) => ({ place: place(one), title: `Change ${one}` })),
    words: [],
    decides: false,
    asksMore: [],
    stops: [],
    goesOn: [],
    stored: [] as never,
  },
});
const asks = [
  ask('1', 'FIELD_REFERENCE_MISSING', ['3']),
  ask('2', 'DUPLICATE_ID'),
];
const answer = (over: object = {}): UpgradeAnswer => ({
  ...place('1'),
  findings: asks[0]!.findings.map(({ code, subject }) => ({ code, subject })),
  from: 'a'.repeat(64),
  answer: { do: 'leaveOut', with: [place('3')] },
  ...over,
});
const code = (given: UpgradeAnswer) => answerProblem(given, asks)?.code ?? null;

test('an answer holds for the finding, the change and the dependents that were asked', () => {
  assert.equal(code(answer()), null);
  for (const findings of [
    [{ code: 'DUPLICATE_ID', subject: 'northstar.app:field.item_1' }],
    [
      {
        code: 'FIELD_REFERENCE_MISSING',
        subject: 'northstar.app:field.item_2',
      },
    ],
  ])
    assert.equal(
      code(answer({ findings })),
      'CUSTOMIZE_ANSWER_NOT_ASKED',
      'an answer was used for another finding than the one it was given to',
    );
  assert.equal(
    code(answer(place('2'))),
    'CUSTOMIZE_ANSWER_NOT_ASKED',
    'the answer to one change was taken for another one',
  );
  for (const listed of [[], [place('3'), place('2')], [place('2')]])
    assert.equal(
      code(answer({ answer: { do: 'leaveOut', with: listed } })),
      'CUSTOMIZE_ANSWER_DEPENDENTS',
      'something was left out that nobody was told of',
    );
});
