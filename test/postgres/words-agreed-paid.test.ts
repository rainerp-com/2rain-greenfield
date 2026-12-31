// postgres-suite: postgres-702 (estimate 113 s)
/**
 * OUTSIDE-1-A4 beside money: an action that waits until its bills are paid also
 * asks to agree to words. Once they are ticked the page with the yes says what
 * else has to be read, figures over a credit limit too, and never that nobody
 * agreed. No yes goes to figures the page did not show. Made-up types.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { FIGURES_SEEN } from '../../packages/canonical-model/src/credit-limit.js';
import { COMPANY } from '../agent/agent-world.js';
import { GOING_STEPS, UNPAID } from '../helpers/going-out-design.js';
import { withGoingWorld } from '../helpers/going-out-world.js';
import { MANAGER } from '../helpers/money-asks-world.js';
import { EXTRA, JOB } from '../helpers/money-asks-design.js';
import { formsOf } from '../helpers/money-asks-world.js';
import { entity, field, N, relation } from '../helpers/proof-names.js';
import type { Step } from '../helpers/three-in-one-setup.js';

const asks = (type: string, action: string, requires: object): Step => ({
  name: `${action} on ${type} asks one thing more`,
  draft: () => ({ kind: 'guardMove', entity: entity(type), action, requires }),
});
const terms = {
  kind: 'wordsAgreed',
  title: 'Terms',
  text: 'What goes out comes back clean and dry.',
};
const STEPS = [
  ...GOING_STEPS,
  asks(EXTRA, 'Go', terms),
  asks(JOB, 'Settle', {
    kind: 'creditLimit',
    customer: relation(`${JOB}_customer`),
    limit: field('party_credit_limit'),
    amount: {
      field: field(`${JOB}_lines_agreed`),
      lines: relation(`${JOB}_lines_parent`),
    },
    agreed: ['Ready', 'Settled'],
    letThrough: { action: 'Make ready', reason: UNPAID },
  }),
  asks(JOB, 'Make ready', terms),
];
const NOBODY = /Nobody has agreed/u;

test('words beside money', { timeout: 900_000 }, (t) =>
  withGoingWorld(
    'words-paid',
    async (w) => {
      /** The words ticked on the page before the yes: the page that follows. */
      const ticked = async (type: string, id: string, action: string) => {
        const words = await w.pressed(type, id, action);
        assert.match(words.text, /What goes out comes back clean and dry/u);
        const form = formsOf(words.html).find((one) =>
          Object.keys(one).some((name) => name.startsWith('agree_')),
        );
        assert.ok(form, words.text.slice(-900));
        return w.visit(w.urlOf(type, id), form);
      };
      const confirm = (type: string, id: string, html: string) => {
        const form = formsOf(html).find((one) => one.confirmationGrant);
        assert.ok(form, 'there is no yes');
        return w.visit(w.urlOf(type, id), form);
      };

      await t.test('paid and agreed: nothing is in the way', async () => {
        const job = await w.priced(JOB, 'Bridge', [['Bridge', '10.00']]);
        const one = await w.priced(EXTRA, 'Rope', [['Rope', '80.00']], {
          job: job.id,
        });
        const bill = await w.billAndIssue(EXTRA, one.id);
        assert.match(
          (await ticked(EXTRA, one.id, 'go')).text,
          /Rope is not paid yet/u,
        );
        await w.pay(bill, '80');
        assert.equal(
          await w.stops(EXTRA, 'go', one.id),
          null,
          'OUTSIDE-1-A4 the page says nobody agreed to what was just ticked',
        );
        const last = await ticked(EXTRA, one.id, 'go');
        assert.doesNotMatch(last.text, NOBODY);
        assert.doesNotMatch(last.text, /not possible now/u);
        await confirm(EXTRA, one.id, last.html);
        assert.equal(await w.stage(EXTRA, one.id), 'going');
      });

      await t.test('figures over the limit stand on the page', async () => {
        const one = await w.priced(JOB, 'Mast', [['Mast', '180.00']]);
        await w.press('party_update', {
          ...(await w.onRecord('party', w.customer)),
          patch: {
            [field('party_credit_limit')]: '100',
            [field('party_default_currency')]:
              'northstar.app:option.party_default_currency_cad',
          },
        });
        await w.edit(JOB, one.id, { why_unpaid: 'Agreed by phone' });
        const bill = await w.billAndIssue(JOB, one.id);
        const owes = await ticked(JOB, one.id, 'make_ready');
        assert.match(owes.text, /Mast is not paid yet/u);
        // Refused for the bill: the figures are not shown, so none is agreed to.
        assert.doesNotMatch(owes.text, /credit limit of/u);
        assert.ok(
          formsOf(owes.html).every((form) => !form.figuresSeen),
          'OUTSIDE-1-A4 a yes goes to figures the page did not show',
        );
        await w.pay(bill, '180');
        // Another job of the same customer that is billed and not paid.
        const other = await w.priced(JOB, 'Keel', [['Keel', '150.00']]);
        await w.billAndIssue(JOB, other.id);
        const last = await ticked(JOB, one.id, 'make_ready');
        assert.match(
          last.text,
          /Mast goes over the credit limit of Customer A\. .*The limit is CAD 100\.00/u,
          'OUTSIDE-1-A4 the figures over the limit are not on the page',
        );
        assert.doesNotMatch(last.text, NOBODY);
        await confirm(JOB, one.id, last.html);
        assert.equal(await w.stage(JOB, one.id), 'ready');
      });
    },
    STEPS,
  ),
);

const BERTH = 'custom_berths';
const change = (name: string, patch: object): Step => ({
  name,
  draft: () => patch as never,
});
/** The same action, which now moves a berth along: another review. */
const WITH_A_STEP: readonly Step[] = [
  ...STEPS,
  change('Berths', {
    kind: 'addRecordType',
    label: 'Berths',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text' }],
  }),
  change('The stages of a berth', {
    kind: 'declareLifecycle',
    entity: entity(BERTH),
    initial: 'Free',
    states: [{ label: 'Free' }, { label: 'Kept' }],
    transitions: [{ label: 'Keep', from: 'Free', to: 'Kept' }],
  }),
  change('A job names its berth', {
    kind: 'addLink',
    entity: entity(JOB),
    label: 'Berth',
    target: entity(BERTH),
  }),
  change('Make ready keeps the berth', {
    kind: 'addLinkedStep',
    entity: entity(JOB),
    action: 'Make ready',
    link: relation(`${JOB}_berth`),
    operation: `${N}operation.${BERTH}_action_keep`,
  }),
];

test(
  'figures and the review of an action with steps',
  { timeout: 900_000 },
  () =>
    withGoingWorld(
      'words-paid-step',
      async (w) => {
        const { operationGateway, operationMediation, entry } = w.runtime;
        const figures = (id: string) =>
          entry.run(MANAGER, async (view) => {
            const { input, review } = await operationGateway.prepareMoveReview(
              view,
              operationMediation.issueInvocation(view, 'UI'),
              `${N}operation.${JOB}_action_make_ready`,
              id,
              COMPANY,
            );
            assert.ok(input, JSON.stringify([review, String(review.stopped)]));
            return input[FIGURES_SEEN];
          });
        const berth = await w.create(BERTH, { name: 'North' });
        const one = await w.priced(JOB, 'Mast', [['Mast', '180.00']], {
          berth,
        });
        await w.press('party_update', {
          ...(await w.onRecord('party', w.customer)),
          patch: {
            [field('party_credit_limit')]: '100',
            [field('party_default_currency')]:
              'northstar.app:option.party_default_currency_cad',
          },
        });
        await w.edit(JOB, one.id, { why_unpaid: 'Agreed by phone' });
        const bill = await w.billAndIssue(JOB, one.id);
        // Refused for the bill: its page shows no figures.
        assert.equal(
          await figures(one.id),
          undefined,
          'BATCH-302 a yes goes to figures the review did not show',
        );
        await w.pay(bill, '180');
        const other = await w.priced(JOB, 'Keel', [['Keel', '150.00']]);
        await w.billAndIssue(JOB, other.id);
        assert.ok(await figures(one.id), 'the figures it shows are not in it');
      },
      WITH_A_STEP,
    ),
);
