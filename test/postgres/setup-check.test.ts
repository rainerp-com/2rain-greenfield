// postgres-suite: postgres-895 (estimate 75 s)
/**
 * SETUP-CHECK-1: the check of a set-up against the application, not against
 * itself. On made-up types: everything it calls possible is done at the
 * gateway, by the person it names, in the stage it names, and none is refused;
 * and what it says does not fit is refused there. The larger runs stand beside
 * this as `config-*.proof.ts` and are started by hand.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { checkConfig } from '../../packages/canonical-model/src/config-check.js';
import { hireRelease } from '../helpers/company-rule-fixture.js';
import {
  check,
  compare,
  designOf,
  entity,
  field,
  lines,
  link,
  MADE_UP,
  operation,
  own,
  relation,
  stages,
  type,
  V,
  whole,
} from '../helpers/config-made-up.js';
import { presses } from '../helpers/config-press.js';
import {
  ConfigDriver,
  refused,
  withConfigWorld,
} from '../helpers/config-world.js';

/** Two that hold, of different kinds: a stage of another record, an approval. */
const GOOD = MADE_UP.filter(({ about }) =>
  about.some((one) => ['condition linkedIn', 'approval'].includes(one)),
);

test(
  'what the check calls possible is done, and what it says does not fit is refused',
  { timeout: 300_000 },
  async (t) => {
    const design = designOf([
      ...GOOD.flatMap(({ patches }) => patches()),
      // A score that sticks behind a lock, and a must on another record.
      type('Trial', [{ label: 'Score', type: 'number', required: true }]),
      lines('trial', 'Notes', [
        { label: 'Note', type: 'text', required: true },
      ]),
      stages('trial', ['Begun', 'Done', 'Finish'], ['Done', 'Filed', 'File']),
      check(
        'trial',
        'high',
        compare(own('trial_score'), 'greaterThan', whole(9)),
        ['action_file'],
      ),
      type('Buyer', [{ label: 'Credit', type: 'number' }]),
      type('Order', [{ label: 'Count', type: 'number', required: true }]),
      link('order', 'Buyer', 'buyer', true),
      stages('order', ['Written', 'Sent', 'Send']),
      check(
        'order',
        'credit',
        {
          ...{ ...V, kind: 'all' },
          terms: [
            compare(own('order_count'), 'greaterThan', whole(0)),
            compare(
              {
                ...{ ...V, kind: 'path', fieldId: field('buyer_credit') },
                relationIds: [relation('order_buyer')],
              },
              'greaterThan',
              whole(9),
            ),
          ],
        },
        ['action_send'],
      ),
    ]);
    const report = checkConfig(design);
    const told = (does: string) =>
      report.findings
        .filter(
          ({ subject, answer }) =>
            subject === operation(does) && answer === 'doesNotHold',
        )
        .map(({ question }) => question);
    assert.deepEqual(told('trial_action_file'), ['when']);
    assert.deepEqual(told('order_action_send'), ['marked']);
    await withConfigWorld(
      'setup-check',
      design,
      hireRelease(design),
      async (at) => {
        const driver = new ConfigDriver(at, design, report);
        const { make, press } = presses(at, driver);
        for (const { name, types } of GOOD)
          await t.test(name, async () => {
            for (const one of types)
              assert.equal(report.types.get(entity(one)), 'holds');
            const tried = await driver.everything(types.map(entity));
            assert.ok(tried.length > 10);
            assert.deepEqual(refused(tried), []);
          });
        await t.test('the score sticks, as the check says', async () => {
          const { recordId, said } = await make('trial', { score: '3' });
          assert.equal(said, 'succeeded', 'and nobody was warned');
          assert.equal(
            await press('trial', 'trial_action_finish', recordId),
            'succeeded',
          );
          assert.match(
            await press('trial', 'trial_action_file', recordId),
            /check high does not pass/u,
          );
          const { revision } = await at.world.read('custom_trial', recordId);
          assert.notEqual(
            await driver.invoke(
              driver.owner(),
              operation('trial_update'),
              {
                recordId,
                expectedRevision: revision,
                patch: { [field('trial_score')]: '20' },
              },
              false,
            ),
            'succeeded',
          );
        });
        await t.test(
          'the credit stands on the buyer, and no box said so',
          async () => {
            const buyer = await make('buyer');
            const order = await make(
              'order',
              { count: '3' },
              { buyer: buyer.recordId },
            );
            assert.equal(order.said, 'succeeded');
            assert.match(
              await press('order', 'order_action_send', order.recordId),
              /check credit does not pass/u,
            );
          },
        );
      },
    );
  },
);
