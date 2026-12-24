// postgres-suite: postgres-357 (estimate 300 s)
/**
 * APPROVE-BY-AMOUNT-1, the people: an approver who may not see the amount is
 * refused in words; nobody approves their own, except the only owner at the
 * owner's own step; of two approvers at once one yes counts; an earlier step
 * that lapsed holds the later one. The money is in approve-by-amount.test.ts.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { REQUIRED, withAmounts } from '../helpers/approve-by-amount-world.js';

test(
  'who may approve an amount: whoever sees it, never their own, one yes at a time',
  { timeout: 1_800_000 },
  async (t) => {
    await withAmounts(
      'approve-by-people',
      true,
      async ({
        claim,
        note,
        press,
        ask,
        decide,
        owner,
        people,
        person,
        account,
        pool,
        scope,
        leoIs,
        widen,
        waiting,
        said,
        history,
      }) => {
        await t.test(
          'an approver who may not see the amount is refused in words, and may decline',
          async () => {
            const asked = await claim('5000');
            const id = await ask(asked);
            const [shown] = (await history(asked, people.lea)).filter(
              ({ approvalId }) => approvalId === id,
            );
            assert.equal(
              shown?.amountHidden,
              true,
              'APPROVE-BY-AMOUNT-1 hidden: the amount was told to a person who may not read it',
            );
            assert.equal(shown?.amountStep?.amount, null);
            assert.equal(
              await decide(people.lea, id),
              'amountReadRequired',
              'APPROVE-BY-AMOUNT-1 hidden: an amount was approved by a person who may not see it',
            );
            assert.equal(await press(asked), REQUIRED);
            assert.equal(await decide(people.lea, id, 'DECLINED'), 'decided');
          },
        );

        await widen();

        await t.test(
          'nobody approves their own; the only owner may give the owner’s own step',
          async () => {
            const asked = await claim('12000');
            const own = await ask(asked, owner);
            assert.equal(
              await decide(owner, own),
              'selfRefused',
              'APPROVE-BY-AMOUNT-1 own: the owner decided the lead’s step of their own request',
            );
            assert.equal(await decide(people.lea, own), 'nextStep');
            const [second] = await waiting(asked);
            assert.equal(await decide(owner, second!.id), 'decided');
            assert.deepEqual(await said(asked), [
              'lead:named-approver',
              '@owner:sole-owner',
            ]);
            assert.equal(await press(asked), 'succeeded');
          },
        );

        await t.test('two approvers at once: one yes counts', async () => {
          const asked = await claim('12000');
          const id = await ask(asked);
          const outcomes = await Promise.all([
            decide(people.lea, id),
            decide(people.leo, id),
          ]);
          assert.deepEqual([...outcomes].sort(), [
            'alreadyDecided',
            'nextStep',
          ]);
          assert.equal((await waiting(asked)).length, 1);
          assert.equal((await said(asked)).length, 1);
        });

        await t.test(
          'an earlier step that no longer counts holds the later one',
          async () => {
            const asked = await claim('12000');
            assert.equal(
              await decide(people.leo, await ask(asked)),
              'nextStep',
            );
            const [second] = await waiting(asked);
            await leoIs('Admin');
            assert.equal(
              await decide(owner, second!.id),
              'earlierStep',
              'APPROVE-BY-AMOUNT-1 earlier: the owner’s step went on without a lead',
            );
            await leoIs('Lead');
            assert.equal(await decide(owner, second!.id), 'decided');
            await leoIs('Admin');
            assert.equal(
              await press(asked),
              REQUIRED,
              'APPROVE-BY-AMOUNT-1 earlier: an approval by a person who left the role was used',
            );
            await leoIs('Lead');
            assert.equal(await press(asked), 'succeeded');
          },
        );

        await t.test(
          'whoever asked for an earlier step does not decide a later one',
          async () => {
            const asked = await note('3000');
            assert.equal(
              await decide(people.lea, await ask(asked, owner)),
              'nextStep',
            );
            const [second] = await waiting(asked);
            assert.equal(
              await decide(people.dan, second!.id, 'DECLINED'),
              'decided',
            );
            assert.equal(await press(asked), REQUIRED);
            const again = await ask(asked);
            assert.equal(
              (await waiting(asked))[0]?.role,
              'admin',
              'a standing yes of the lead was asked for again',
            );
            assert.equal(await decide(people.dee, again), 'decided');
            assert.equal(await press(asked), 'succeeded');
          },
        );

        await t.test(
          'with a second owner, nobody gives the owner’s step to their own request',
          async () => {
            const olga = await account('Olga Owner');
            await pool.query(
              `INSERT INTO platform.current_policy_memberships
                       (tenant_id,environment_id,membership_id,principal_id,role_id)
                     SELECT tenant_id,environment_id,gen_random_uuid(),$3,role_id
                       FROM platform.current_policy_roles
                      WHERE (tenant_id,environment_id,role_key)=($1,$2,'staff-owner') AND revoked_at IS NULL`,
              [...scope, olga],
            );
            const asked = await claim('12000');
            assert.equal(
              await decide(people.lea, await ask(asked, owner)),
              'nextStep',
            );
            const [second] = await waiting(asked);
            assert.equal(
              await decide(owner, second!.id),
              'selfRefused',
              'APPROVE-BY-AMOUNT-1 two owners: the owner approved their own request while another owner could',
            );
            assert.equal(await decide(person(olga), second!.id), 'decided');
          },
        );
      },
    );
  },
);
