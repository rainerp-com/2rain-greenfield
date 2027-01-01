/**
 * AI-WARNS-1, without a database: a warning that a company wrote for a person is
 * said in a field of its own, one function decides from it, and whoever adds a
 * condition, a posting or a way to run one is stopped here until it is answered.
 */
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import test from 'node:test';

import { stepPage } from '../../apps/web/src/step-button.js';
import {
  MOVE_CONDITION_SENTENCES,
  MoveConditionDefinition,
} from '../../packages/canonical-model/src/move-condition.js';
import { warnsBeforeMove } from '../../packages/operations-agent/src/catalog.js';
import type { StepAnswer } from '../../packages/postgres-provider/src/step-engines.js';
import { applyCustomizationPatches } from '../../packages/customization/src/index.js';
import {
  pairedReview,
  type PairedPress,
} from '../../packages/runtime/src/paired-press.js';
import {
  readByAPerson,
  withWarnings,
} from '../../packages/runtime/src/review-warnings.js';
import { booksAuthored, DRAFT, NS } from '../helpers/monthly-books-designs.js';

const review: Parameters<typeof pairedReview>[2][number]['review'] = {
  input: {},
  summary: 'It books 12.00.',
  columns: [],
  rows: [],
};
const FACT = '“Meadow” of Reed dues was changed on Monday.';
const SAID = MOVE_CONDITION_SENTENCES.warned(FACT);
const sources = globSync('{packages,apps}/*/src/**/*.ts').map((file) => ({
  file,
  text: readFileSync(file, 'utf8'),
}));
const filesWith = (what: RegExp) =>
  sources
    .filter(({ text }) => what.test(text))
    .map(({ file }) => file.replaceAll('\\', '/').replace('/src/', '/'))
    .sort();

test('a warning stands in the text and in its own field, and one place decides from it', () => {
  assert.equal(withWarnings(review, []), review);
  assert.equal(readByAPerson(review), null);
  assert.equal(readByAPerson(), null);
  const warned = withWarnings(review, [FACT]);
  assert.equal(warned.summary, `It books 12.00. ${SAID}`);
  assert.deepEqual(readByAPerson(warned), [SAID]);
  assert.deepEqual(readByAPerson(review, warned, warned), [SAID]);
});

test('a press of two halves says the warnings of both', () => {
  const press = { kind: 'deliver', record: 'R 1' } as unknown as PairedPress;
  const halves = (one: typeof review, two: typeof review) => [
    { operationId: 'a', review: one },
    { operationId: 'b', review: two },
  ];
  const warned = withWarnings(review, [FACT]);
  for (const both of [halves(review, warned), halves(warned, review)])
    assert.deepEqual(readByAPerson(pairedReview(press, 'a', both, 't')), [
      SAID,
    ]);
  assert.equal(
    'warnings' in pairedReview(press, 'a', halves(review, review), 't'),
    false,
  );
});

test('every kind of condition that warns before a move is asked of a person', () => {
  const kinds = MoveConditionDefinition.options.map(
    (one) => one.shape.kind.value,
  );
  assert.ok(kinds.length > 10);
  for (const kind of kinds)
    for (const otherwise of ['warn', 'refuse'])
      assert.equal(
        warnsBeforeMove([], {
          operationId: 'reed',
          effect: {
            kind: 'transitionStateEffect',
            entity: { targetId: 'reed' },
            conditions: [{ kind, otherwise }],
          },
        } as never),
        // OUTSIDE-1-A4: words nobody can agree to there are said as well.
        otherwise === 'warn' || kind === 'wordsAgreed',
        `${kind}, ${otherwise}`,
      );
});

test('no posting writes such a warning into its text by itself', () => {
  // `withWarnings` writes both; whoever builds the sentence elsewhere has one
  // that no plan, job or run would stop at.
  // A page may say it of a move: there a person reads.
  const engines = filesWith(/SENTENCES\s*\.\s*warned\b/u).filter((file) =>
    file.startsWith('packages/'),
  );
  assert.deepEqual(engines, ['packages/runtime/review-warnings.ts']);
  const reviews = filesWith(/\bprepareIssueReview\(/u);
  assert.ok(reviews.length >= 4);
  const byHand = new Set(filesWith(/can still confirm/iu));
  for (const file of reviews)
    assert.ok(!byHand.has(file), `${file} writes a warning by hand`);
});

/** Everything that reads the review of a posting, and who reads it there. */
const READERS: Readonly<
  Record<string, 'stops' | 'shows' | 'proves' | 'posts' | 'hands on'>
> = {
  // Acts with nobody at the review: a plan, a job, a run of the AI.
  'packages/operations-agent/session.ts': 'stops',
  'packages/postgres-provider/bulk-jobs.ts': 'stops',
  // BATCH-296: many rows by their rules, and a run of the AI, stop; at the row
  // itself a person reads the words.
  'packages/postgres-provider/row-make.ts': 'stops',
  // STOCK-REASON-1: its form shows no warning, so it stops at one.
  'packages/postgres-provider/stock-correct-step.ts': 'stops',
  // A person's yes on what these show; the text or the field is in it.
  'apps/web/surface-runtime.ts': 'shows',
  'packages/postgres-provider/tick-run.ts': 'shows',
  'packages/postgres-provider/settle-rows.ts': 'shows',
  'packages/postgres-provider/open-item-step-engines.ts': 'shows',
  'packages/postgres-provider/write-off-step.ts': 'shows',
  'packages/runtime/semantic-operation-gateway.ts': 'shows',
  'packages/postgres-provider/serving-gateways.ts': 'shows',
  'packages/postgres-provider/company-act-step.ts': 'shows',
  // STANDING-YES-1: nobody is there to read it, so the act waits for a person.
  'packages/postgres-provider/standing-yes.ts': 'stops',
  // STANDING-YES-1: what a program prepared, on the review of whoever says yes.
  'packages/postgres-provider/workflow-answers.ts': 'shows',
  // Posts a journal, on which no condition can stand (the test below).
  'packages/postgres-provider/journal-post-step.ts': 'posts',
  // PAY-ONLINE-1: the one way to make a payment on papers. It hands each review to
  // whoever asked for the payment, and all of those decide from it.
  'packages/postgres-provider/paper-payment.ts': 'hands on',
  // Tries a release on records of its own before it is live.
  'packages/postgres-provider/release-verification-service.ts': 'proves',
};
test('every way to run a posting is named here, and stops or shows the warning', () => {
  const found = filesWith(/\bprepareIssueConfirmation\(/u);
  assert.deepEqual(found, Object.keys(READERS).sort());
  for (const file of found) {
    const { text } = sources.find(
      (one) => one.file.replace('/src/', '/') === file,
    )!;
    if (READERS[file] === 'stops') assert.match(text, /readByAPerson\(/u, file);
    if (READERS[file] === 'hands on') {
      assert.match(text, /looked\?\.push\(review\)/u, file);
      const askers = sources.filter(
        (one) =>
          /\bbookPaperPayments\(/u.test(one.text) &&
          !/function bookPaperPayments\(/u.test(one.text),
      );
      assert.equal(askers.length, 2);
      for (const one of askers) {
        assert.match(one.text, /readByAPerson\(/u, one.file);
        assert.equal(
          one.text.match(/\bbookPaperPayments\(/gu)!.length,
          one.text.match(/\blooked(?:: issued)?,?\s*\}?,\n/gu)!.length,
          `${one.file} makes a payment without looking at its warnings`,
        );
      }
    }
    if (READERS[file] === 'shows')
      assert.match(
        text,
        /readByAPerson\(|review\??\.summary|review, grant|IssueConfirmation\(\.\.\.args\)/u,
        file,
      );
  }
});

/** OUTSIDE-1-A4: whoever looks at the warnings before a move also says the words
 * it asks for; or it tries the move before there is a yes, and the move itself
 * refuses in words. */
const WORDS: Readonly<
  Record<string, 'says' | 'tries' | 'hands on' | 'never signed'>
> = {
  'apps/web/surface-composition.ts': 'says',
  'apps/web/surface-runtime.ts': 'says',
  'packages/operations-agent/session.ts': 'says',
  'packages/postgres-provider/bulk-jobs.ts': 'says',
  'packages/postgres-provider/open-item-step-engines.ts': 'says',
  'packages/runtime/semantic-operation-gateway.ts': 'says',
  // `batch-302-some-warned.test.ts` presses a rule for rows.
  'packages/postgres-provider/row-make.ts': 'tries',
  'packages/postgres-provider/workflow-answers.ts': 'tries',
  'packages/postgres-provider/module-runtime-interpreter.ts': 'hands on',
  'packages/postgres-provider/serving-gateways.ts': 'hands on',
  // STANDING-YES-1: a move that asks for words cannot be signed for beforehand
  // (`standing-acts.test.ts`), and a warning makes the act wait for a person.
  'packages/postgres-provider/standing-yes.ts': 'never signed',
  // An approver reads the warnings; who presses agrees to the words.
  'packages/runtime/approval-card.ts': 'hands on',
};
test('whoever looks at the warnings before a move says the words it asks for', () => {
  const found = filesWith(/\bpreviewMoveWarnings\(/u);
  assert.deepEqual(found, Object.keys(WORDS).sort());
  for (const file of found) {
    const { text } = sources.find(
      (one) => one.file.replace('/src/', '/') === file,
    )!;
    if (WORDS[file] === 'says') assert.match(text, /\bpreviewWords\(/u, file);
    if (WORDS[file] === 'tries')
      assert.match(text, /rehearseConfirmedSteps\(/u, file);
    if (WORDS[file] === 'never signed')
      assert.match(text, /readByAPerson\(/u, file);
  }
});

test('no condition stands on the Post of a journal, so none is passed over there', () => {
  const result = applyCustomizationPatches(booksAuthored([]), [
    {
      kind: 'guardMove',
      entity: DRAFT,
      action: 'Post',
      requires: {
        kind: 'hasLine',
        lines: `${NS}:relation.bookkeeping_draft_line_draft`,
      },
      otherwise: 'warn',
    } as never,
  ]);
  assert.equal(result.status, 'refused');
  assert.match(JSON.stringify(result), /has no action/u);
});

test('the boxes of an ask for several say what is wrong with them', () => {
  const { html } = stepPage(
    {
      kind: 'ask',
      button: {
        label: 'Tie',
        does: 'It ties.',
        title: 'Tie',
        effects: [],
        fixed: [],
        actionId: 'a',
      },
      parts: [],
      hints: [{ ask: 'reeds', says: 'The nearest are shown.' }],
      problem: 'Tick one.',
      problemAt: 'reeds',
      asks: [
        {
          id: 'reeds',
          label: 'Reeds',
          type: 'several',
          required: true,
          value: 'one',
          choices: [
            { id: 'one', label: 'One' },
            { id: 'two', label: 'Two' },
          ],
        },
      ],
    } as unknown as StepAnswer,
    { rowId: null, answers: {}, search: {} },
    { url: '/', link: () => null, changes: () => [], requestKey: 'k' },
  );
  const boxes = [...html.matchAll(/<input type="checkbox"[^>]*>/gu)];
  assert.equal(boxes.length, 2);
  for (const [box] of boxes) {
    assert.match(box, / aria-invalid="true"/u);
    const [, ids] = / aria-describedby="([^"]+)"/u.exec(box) ?? [];
    assert.ok(ids, box);
    for (const id of ids.split(' ')) assert.ok(html.includes(`id="${id}"`), id);
  }
});
