"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-152 (estimate 476 s)
/**
 * APPROVE-BY-AMOUNT-1, the people: an approver who may not see the amount is
 * refused in words; nobody approves their own, except the only owner at the
 * owner's own step; of two approvers at once one yes counts; an earlier step
 * that lapsed holds the later one. The money is in approve-by-amount.test.ts.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const approve_by_amount_world_js_1 = require("../helpers/approve-by-amount-world.js");
(0, node_test_1.default)('who may approve an amount: whoever sees it, never their own, one yes at a time', { timeout: 1_800_000 }, async (t) => {
    await (0, approve_by_amount_world_js_1.withAmounts)('approve-by-people', true, async ({ claim, note, press, ask, decide, owner, people, person, account, pool, scope, leoIs, nowIs, alsoHolds, publish, widen, waiting, said, history, }) => {
        await t.test('an approver who may not see the amount is refused in words, and may decline', async () => {
            const asked = await claim('5000');
            const id = await ask(asked);
            const [shown] = (await history(asked, people.lea)).filter(({ approvalId }) => approvalId === id);
            strict_1.default.equal(shown?.amountHidden, true, 'APPROVE-BY-AMOUNT-1 hidden: the amount was told to a person who may not read it');
            strict_1.default.equal(shown?.amountStep?.amount, null);
            strict_1.default.equal(await decide(people.lea, id), 'amountReadRequired', 'APPROVE-BY-AMOUNT-1 hidden: an amount was approved by a person who may not see it');
            strict_1.default.equal(await press(asked), approve_by_amount_world_js_1.REQUIRED);
            strict_1.default.equal(await decide(people.lea, id, 'DECLINED'), 'decided');
        });
        await widen();
        await t.test('nobody approves their own; the only owner may give the owner’s own step', async () => {
            const asked = await claim('12000');
            const own = await ask(asked, owner);
            strict_1.default.equal(await decide(owner, own), 'selfRefused', 'APPROVE-BY-AMOUNT-1 own: the owner decided the lead’s step of their own request');
            strict_1.default.equal(await decide(people.lea, own), 'nextStep');
            const [second] = await waiting(asked);
            strict_1.default.equal(await decide(owner, second.id), 'decided');
            strict_1.default.deepEqual(await said(asked), [
                'lead:named-approver',
                '@owner:sole-owner',
            ]);
            strict_1.default.equal(await press(asked), 'succeeded');
        });
        await t.test('two approvers at once: one yes counts', async () => {
            const asked = await claim('12000');
            const id = await ask(asked);
            const outcomes = await Promise.all([
                decide(people.lea, id),
                decide(people.leo, id),
            ]);
            strict_1.default.deepEqual([...outcomes].sort(), [
                'alreadyDecided',
                'nextStep',
            ]);
            strict_1.default.equal((await waiting(asked)).length, 1);
            strict_1.default.equal((await said(asked)).length, 1);
        });
        await t.test('an earlier step that no longer counts holds the later one', async () => {
            const asked = await claim('12000');
            strict_1.default.equal(await decide(people.leo, await ask(asked)), 'nextStep');
            const [second] = await waiting(asked);
            await leoIs('Admin');
            strict_1.default.equal(await decide(owner, second.id), 'earlierStep', 'APPROVE-BY-AMOUNT-1 earlier: the owner’s step went on without a lead');
            await leoIs('Lead');
            strict_1.default.equal(await decide(owner, second.id), 'decided');
            await leoIs('Admin');
            strict_1.default.equal(await press(asked), approve_by_amount_world_js_1.REQUIRED, 'APPROVE-BY-AMOUNT-1 earlier: an approval by a person who left the role was used');
            await leoIs('Lead');
            strict_1.default.equal(await press(asked), 'succeeded');
        });
        await t.test('whoever asked for an earlier step does not decide a later one', async () => {
            const asked = await note('3000');
            strict_1.default.equal(await decide(people.lea, await ask(asked, owner)), 'nextStep');
            const [second] = await waiting(asked);
            strict_1.default.equal(await decide(people.dan, second.id, 'DECLINED'), 'decided');
            strict_1.default.equal(await press(asked), approve_by_amount_world_js_1.REQUIRED);
            const again = await ask(asked);
            strict_1.default.equal((await waiting(asked))[0]?.role, 'admin', 'a standing yes of the lead was asked for again');
            strict_1.default.equal(await decide(people.dee, again), 'decided');
            strict_1.default.equal(await press(asked), 'succeeded');
        });
        // One more seat for the owner, for the two cases that need it.
        await alsoHolds('owner', 'lead', async () => {
            await t.test('an owner who is also a lead gives one yes while another lead is there, and both without one', async () => {
                const asked = await claim('12000');
                const first = await ask(asked);
                strict_1.default.equal(await decide(owner, first), 'nextStep');
                const [second] = await waiting(asked);
                strict_1.default.equal(await decide(owner, second.id), 'sameDecider', 'APPROVE-BY-AMOUNT-1 one person: the owner gave both yeses while another lead could give one');
                strict_1.default.equal(await press(asked), approve_by_amount_world_js_1.REQUIRED);
                // The words name the way out: a lead gives the first step.
                const own = (await history(asked, owner)).find(({ approvalId }) => approvalId === second.id);
                strict_1.default.equal(own?.viewerDecidedBefore, true);
                strict_1.default.deepEqual(own?.viewerInstead, {
                    step: 1,
                    names: ['Lea Lead', 'Leo Lead'],
                });
                const theirs = (await history(asked, people.lea)).find(({ approvalId }) => approvalId === first);
                strict_1.default.equal(theirs?.lapsed, 'step');
                strict_1.default.equal(theirs?.viewerMayDecide, true);
                // The owner does not renew the yes that is in the way.
                strict_1.default.equal(await decide(owner, first), 'sameDecider');
                strict_1.default.equal(await decide(people.lea, first), 'nextStep');
                strict_1.default.equal(await decide(owner, second.id), 'decided');
                strict_1.default.equal(await press(asked), 'succeeded');
                await nowIs('lea', 'Admin');
                await nowIs('leo', 'Admin');
                const alone = await claim('12000');
                strict_1.default.equal(await decide(owner, await ask(alone)), 'nextStep');
                const [last] = await waiting(alone);
                strict_1.default.equal(await decide(owner, last.id), 'decided', 'APPROVE-BY-AMOUNT-1 one person: nobody else could give a step, and the owner was refused');
                strict_1.default.equal(await press(alone), 'succeeded');
                strict_1.default.deepEqual((await history(alone, owner)).map(({ gaveMoreSteps }) => gaveMoreSteps), [true, true], 'the history does not say that one person gave both steps');
                await nowIs('lea', 'Lead');
                await nowIs('leo', 'Lead');
            });
            await t.test('whoever asks again gives no other step of their own request', async () => {
                const asked = await claim('12000');
                const first = await ask(asked);
                strict_1.default.equal(await decide(owner, first), 'nextStep');
                const [declined] = await waiting(asked);
                strict_1.default.equal(await decide(owner, declined.id, 'DECLINED'), 'decided');
                // A lead asks again: the owner's step waits in the lead's name.
                const second = await ask(asked, people.lea);
                strict_1.default.equal(await decide(people.lea, first), 'sameDecider', 'APPROVE-BY-AMOUNT-1 asker: a lead gave a step of what they asked for themselves');
                const theirs = (await history(asked, people.leo)).find(({ approvalId }) => approvalId === first);
                strict_1.default.equal(theirs?.viewerMayDecide, true);
                strict_1.default.deepEqual(theirs?.lapsed, 'step');
                strict_1.default.equal(await decide(people.leo, first), 'nextStep');
                strict_1.default.equal(await decide(owner, second), 'decided');
                strict_1.default.equal(await press(asked), 'succeeded');
            });
        });
        await t.test('whoever gave a later step does not replace an earlier one that lapsed', async () => {
            const asked = await note('3000');
            const first = await ask(asked);
            strict_1.default.equal(await decide(people.leo, first), 'nextStep');
            const [second] = await waiting(asked);
            strict_1.default.equal(await decide(people.dan, second.id), 'decided');
            await leoIs('Admin');
            await nowIs('dan', 'Lead');
            strict_1.default.equal(await decide(people.dan, first), 'sameDecider', 'APPROVE-BY-AMOUNT-1 one person: the person of the second step replaced the first');
            strict_1.default.equal(await decide(people.lea, first), 'decided', 'a next approver is announced though every later step is given');
            await nowIs('dan', 'Admin');
            await leoIs('Lead');
            strict_1.default.equal(await press(asked), 'succeeded');
        });
        await t.test('with a second owner, nobody gives the owner’s step to their own request', async () => {
            const olga = await account('Olga Owner');
            await pool.query(`INSERT INTO platform.current_policy_memberships
                       (tenant_id,environment_id,membership_id,principal_id,role_id)
                     SELECT tenant_id,environment_id,gen_random_uuid(),$3,role_id
                       FROM platform.current_policy_roles
                      WHERE (tenant_id,environment_id,role_key)=($1,$2,'staff-owner') AND revoked_at IS NULL`, [...scope, olga]);
            try {
                const asked = await claim('12000');
                strict_1.default.equal(await decide(people.lea, await ask(asked, owner)), 'nextStep');
                const [second] = await waiting(asked);
                strict_1.default.equal(await decide(owner, second.id), 'selfRefused', 'APPROVE-BY-AMOUNT-1 two owners: the owner approved their own request while another owner could');
                strict_1.default.equal(await decide(person(olga), second.id), 'decided');
            }
            finally {
                await pool.query(`UPDATE platform.current_policy_memberships SET revoked_at=clock_timestamp()
                WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3)`, [...scope, olga]);
            }
        });
        await t.test('the owner, then an Admin: one person who is the only one of both gives both', async () => {
            await publish([
                {
                    kind: 'requireApproval',
                    entity: 'northstar.app:entity.custom_note',
                    action: 'Sign',
                    amount: { fieldId: 'northstar.app:field.custom_note_amount' },
                    steps: [
                        { above: '1000.00', approver: { kind: 'owner' } },
                        {
                            above: '2000.00',
                            approver: { kind: 'role', roleKey: 'admin' },
                        },
                    ],
                },
            ]);
            await alsoHolds('owner', 'admin', async () => {
                const asked = await note('3000');
                strict_1.default.equal(await decide(owner, await ask(asked)), 'nextStep');
                const [second] = await waiting(asked);
                strict_1.default.equal(await decide(owner, second.id), 'sameDecider');
                strict_1.default.deepEqual((await history(asked, owner)).find(({ approvalId }) => approvalId === second.id)?.viewerInstead, { step: 2, names: ['Ada Admin', 'Dan Admin', 'Dee Admin'] });
                for (const who of ['ada', 'dan', 'dee'])
                    await nowIs(who, 'Lead');
                strict_1.default.equal(await decide(owner, second.id), 'decided', 'APPROVE-BY-AMOUNT-1 dead end: nobody can give the second step');
                strict_1.default.equal(await press(asked), 'succeeded');
            });
        });
    });
});
