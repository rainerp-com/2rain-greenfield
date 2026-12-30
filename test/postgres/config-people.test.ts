// postgres-suite: none (CONFIG-1, a proof on a branch: run by hand)
/**
 * CONFIG-1 section 6.4: the role of the only approvers is taken away. The
 * design did not change, and it no longer holds: who is told today?
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { checkConfig } from '../../packages/canonical-model/src/config-check.js';
import { COMPANY } from '../agent/agent-world.js';
import { hireRelease } from '../helpers/company-rule-fixture.js';
import {
  designOf,
  entity,
  operation,
  role,
  stages,
  type,
} from '../helpers/config-made-up.js';
import { ConfigDriver, withConfigWorld } from '../helpers/config-world.js';

test(
  'the last approver loses the role: nobody is told, and the action waits for good',
  { timeout: 300_000 },
  async (t) => {
    const approval = {
      kind: 'requireApproval',
      entity: entity('oil_order'),
      action: 'Send',
    };
    const plain = [
      type('Oil order'),
      stages('oil_order', ['Written', 'Sent', 'Send']),
      role('keeper', 'Keeper', ['oil_order_read']),
    ];
    const design = designOf([
      ...plain,
      { ...approval, approver: { kind: 'role', roleKey: 'keeper' } },
      role('keeper', 'Keeper', ['oil_order_read', 'oil_order_approve_send']),
    ]);
    const report = checkConfig(design);
    assert.equal(report.types.get(entity('oil_order')), 'holds');
    await withConfigWorld(
      'config-people',
      design,
      hireRelease(design),
      async (at) => {
        const driver = new ConfigDriver(at, design, report);
        const send = report.can.find(
          ({ act }) => act.actId === operation('oil_order_action_send'),
        )!.act;
        const make = report.can.find(
          ({ act }) => act.actId === operation('oil_order_create'),
        )!.act;
        const keeper = 'somebody with the role “Keeper”';
        const first = await driver.make(make, driver.owner());
        assert.equal(
          await driver.perform(send, first, 'the owner'),
          'succeeded',
        );
        const told = await at.take(keeper);
        t.diagnostic(`what the owner reads before the yes: ${told}`);
        assert.doesNotMatch(told, /approv|Send/iu);
        const order = await driver.make(make, driver.owner());
        const { revision } = await at.world.read('custom_oil_order', order);
        const { recordApprovals } = at.runtime;
        const asked = await driver.owner()((view) =>
          recordApprovals.submit(
            view,
            send.actId,
            { recordId: order, expectedRevision: revision },
            COMPANY,
          ),
        );
        assert.ok(asked, 'it can still be asked for');
        for (const who of ['the owner', keeper]) {
          const said = await at.people.get(who)!((view) =>
            recordApprovals.decide(view, asked, 'APPROVED', 'yes'),
          ).then(String, (error: Error) => error.message);
          t.diagnostic(`${who}: ${said}`);
          assert.notEqual(said, 'decided');
        }
        const now = checkConfig(design, {
          people: [{ name: 'the owner', owner: true, roleKeys: [] }],
        });
        assert.ok(
          now.findings.some(
            ({ question, subject }) =>
              question === 'who' && subject === send.actId,
          ),
        );
      },
    );
  },
);
