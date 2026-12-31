// postgres-suite: postgres-339 (estimate 133 s)
/**
 * JOB-RIGHT-1 on PostgreSQL: an order is not closed while something its slips
 * took is on no issued invoice, and whoever cancels it reads what is still
 * out; each with the quantity and its value to the cent. A draft does not
 * count, a void or a credited quantity counts again, and goods put back are
 * asked for no more.
 *
 * Orders and kits are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  draftLineBilling,
  lineBillingKey,
  shareBillingTargets,
} from '../../packages/customization/src/index.js';
import { deriveGenerationIds } from '../../packages/customization/src/document-generation.js';
import type { CompiledMoveCondition } from '../../packages/canonical-model/src/move-condition.js';
import { recordFactReads } from '../../packages/canonical-model/src/record-fact.js';
import { storageOf } from '../../packages/postgres-provider/src/charge-so-far.js';
import { withModuleRuntimeRole } from '../../packages/postgres-provider/src/module-runtime-interpreter.js';
import { partsOutFact } from '../../packages/postgres-provider/src/parts-out.js';
import {
  restsOf,
  thingsAsked,
} from '../../packages/postgres-provider/src/step-needs.js';
import { parsePinnedOperationCatalog } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { factCatalogs } from '../../packages/postgres-provider/src/record-facts.js';
import { withTrustedRequestTransaction } from '../../packages/postgres-provider/src/request-context.js';
import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import { BILL, NS, ORDER } from '../helpers/taken-billing-fixture.js';
import {
  issueCredit,
  SLIP,
  withCreditedBills,
} from '../helpers/taken-credit-world.js';
import { needsBeside } from '../helpers/needs-beside.js';

// OUTSIDE-1-A2: before each press the page says what it still needs.
needsBeside(['partsBilled', 'partsBack']);

const rule = (action: string, kind: string, otherwise: string) => ({
  kind: 'guardMove',
  entity: `${NS}entity.${ORDER}`,
  action,
  requires: { kind },
  otherwise,
});
/** A second way to end one, which refuses where Cancel only warns. */
const giveUp = {
  kind: 'extendLifecycle',
  entity: `${NS}entity.${ORDER}`,
  states: [{ label: 'Given up' }],
  transitions: [{ label: 'Give up', from: 'Open', to: 'Given up' }],
};
/** An order may have an agreed price beside its parts, billed in shares. */
const agreedList = {
  kind: 'addLineTable',
  entity: `${NS}entity.${ORDER}`,
  label: 'Agreed price',
  fields: [
    { label: 'Work', type: 'text', required: true },
    {
      label: 'Agreed',
      type: 'money',
      currency: { kind: 'stored', fieldLabel: 'Currency' },
      required: true,
    },
  ],
};
let agreedPress = '';
const agreedButton = (authored: unknown) => {
  const offers = shareBillingTargets(authored).filter(
    (one) =>
      one.source === `${NS}entity.${ORDER}` &&
      one.document === `${NS}entity.${BILL}` &&
      one.amount === `${NS}field.${ORDER}_agreed_price_agreed`,
  );
  assert.equal(offers.length, 1, 'one way to bill the agreed price');
  const { member } = draftLineBilling(
    offers,
    lineBillingKey(offers[0]!),
    'Bill agreed price',
    {},
    undefined,
    [`${NS}state.${ORDER}_open`],
  );
  const taken = new Set(
    (authored as { operations: { operationId: string }[] }).operations.map(
      ({ operationId }) => operationId,
    ),
  );
  const ids = deriveGenerationIds(member as never, (id) => taken.has(id));
  agreedPress = ids.operationId.replace(`${NS}operation.`, '');
  return { ...member, ids };
};
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };

test('parts taken are billed or back, to the cent', { timeout: 900_000 }, (t) =>
  withCreditedBills(
    'parts-settled',
    async (company) => {
      const {
        runtime,
        pool,
        reader,
        scope,
        table,
        world,
        revision,
        confirm,
        order,
        ship,
        partBack,
        press,
        refusal,
        billLines,
        issue,
        credit,
        voided,
        billedSeven,
        take,
      } = company;
      const move = async (action: string, recordId: string) =>
        refusal(
          world.invoke(`${ORDER}_action_${action}`, {
            recordId,
            expectedRevision: await revision(ORDER, recordId),
          }),
        );
      const stop = (action: string, recordId: string) =>
        runtime.entry.run(MANAGER, (view) =>
          runtime.operationGateway.previewMoveStop(
            view,
            `${NS}operation.${ORDER}_action_${action}`,
            recordId,
            COMPANY,
          ),
        );
      const warned = (action: string, recordId: string) =>
        runtime.entry.run(MANAGER, (view) =>
          runtime.operationGateway.previewMoveWarnings(
            view,
            `${NS}operation.${ORDER}_action_${action}`,
            recordId,
            COMPANY,
          ),
        );
      const stage = async (recordId: string) =>
        String(
          (await world.read(ORDER, recordId)).values[
            `${NS}derived_state_field.machine.${ORDER}`
          ],
        ).split(`${ORDER}_`)[1];
      const open = (name: string, what: string) =>
        `Close is not possible now. ${name} has parts from stock that are on no issued invoice: ${what} Bill them and issue the invoice, or put them back. Nothing was changed.`;

      await t.test(
        'taken, drafted, issued, voided: only the issued invoice counts',
        async () => {
          const sold = await order('Order 1', [
            { quantity: '10', price: '5', total: '50', perSlip: '7' },
          ]);
          await ship(sold.id);
          const says = open('Order 1', 'line 1 (UNIT-1) 7 EA, CAD 35.00.');
          // The review says it before the press, in the words of the refusal.
          assert.equal(await stop('close', sold.id), says);
          assert.equal(await move('close', sold.id), says);
          const { documentId } = await press(sold.id);
          assert.equal(
            await move('close', sold.id),
            says,
            'a draft was taken for a bill',
          );
          await issue(documentId!, '35');
          assert.equal(await stop('close', sold.id), null);
          await voided(BILL, documentId!);
          assert.equal(
            await move('close', sold.id),
            says,
            'a void bill was taken for a bill',
          );
          const again = await press(sold.id);
          await issue(again.documentId!, '35');
          assert.equal(await move('close', sold.id), 'accepted');
          assert.equal(await stage(sold.id), 'closed');
        },
      );

      await t.test(
        'what is taken later, comes back, or is credited is counted by quantity',
        async () => {
          const sold = await billedSeven('Order 2');
          await take(sold, '3');
          assert.equal(
            await move('close', sold.id),
            open('Order 2', 'line 1 (UNIT-1) 3 EA, CAD 15.00.'),
          );
          const rest = await press(sold.id);
          await issue(rest.documentId!, '15');
          assert.equal(await stop('close', sold.id), null);
          // 2 credited and not back: they are out and on no invoice.
          const back = await credit(sold.bill, sold.billLine, '10', '2');
          await confirm(issueCredit, back);
          assert.equal(
            await stop('close', sold.id),
            open('Order 2', 'line 1 (UNIT-1) 2 EA, CAD 10.00.'),
          );
          // They come back: nothing is out that is not billed.
          await partBack(sold.id, sold.slip, '2');
          assert.equal(await move('close', sold.id), 'accepted');
          // The two bills stand as they were: a rule only looks.
          assert.equal((await billLines(sold.bill)).length, 1);
        },
      );

      await t.test(
        'who may not read one of them is told that something is out, and not what',
        async () => {
          const sold = await order('Order 6', [
            { quantity: '3', price: '18', total: '54', perSlip: '3' },
          ]);
          await ship(sold.id);
          await runtime.entry.run(MANAGER, async (view) => {
            const storage = await storageOf(reader, view);
            const catalogs = factCatalogs(view);
            const { effect } = (
              catalogs.operations as {
                operationId: string;
                effect: { conditions: CompiledMoveCondition[] };
              }[]
            ).find(
              (o) => o.operationId === `${NS}operation.${ORDER}_action_close`,
            )!;
            const condition = effect.conditions[0]!;
            assert.equal(condition.kind, 'partsBilled');
            const entityId = `${NS}entity.${ORDER}`;
            const said = (denied: string | null) =>
              withTrustedRequestTransaction(
                reader,
                trustedContextForRequestRuntimeView(view),
                (client) =>
                  withModuleRuntimeRole(client, () =>
                    partsOutFact({
                      client,
                      storage: storage as never,
                      given: {
                        view,
                        releaseId: view.release.releaseId,
                        principalId: view.principalId,
                        entityId,
                        recordId: sold.id,
                        company: COMPANY,
                        subject: 'Order 6',
                      },
                      condition: condition as never,
                      names: {
                        mayRead: (queryId: string) => queryId !== denied,
                        onlyTheirs: () => false,
                      } as never,
                    }),
                  ),
              );
            assert.match((await said(null))!.sentence, /3 EA, CAD 54\.00/u);
            const reads = recordFactReads(condition, entityId, catalogs);
            const item = `${NS}entity.item`;
            assert.ok(reads.length >= 5, JSON.stringify(reads));
            for (const { of, queryId } of reads) {
              const { sentence, value } = (await said(queryId))!;
              if (of === item) {
                assert.doesNotMatch(sentence, /UNIT-1/u);
                continue;
              }
              assert.equal(
                sentence,
                'Order 6 has something from stock that is not billed yet. You cannot see what.',
                queryId,
              );
              assert.equal(value, null);
            }
          });
        },
      );

      await t.test('several lines, each and together', async () => {
        const sold = await order('Order 3', [
          { quantity: '3', price: '18', total: '54', perSlip: '3' },
          { quantity: '2', price: '7.35', total: '14.7', perSlip: '2' },
        ]);
        await ship(sold.id);
        assert.equal(
          await move('close', sold.id),
          open(
            'Order 3',
            'line 1 (UNIT-1) 3 EA, CAD 54.00; line 2 (UNIT-1) 2 EA, CAD 14.70. Together CAD 68.70 before tax.',
          ),
        );
      });

      await t.test(
        'a slip that is being confirmed at this moment is not missed',
        async () => {
          const sold = await order('Order 4', [
            { quantity: '1', price: '5', total: '5', perSlip: '1' },
          ]);
          const slip = await ship(sold.id);
          const other = await pool.connect();
          try {
            await other.query('BEGIN');
            await other.query(
              `SELECT 1 FROM ${table(SLIP)} WHERE tenant_id=$1 AND record_id=$2 FOR UPDATE`,
              [scope[0], slip],
            );
            assert.match(
              await move('close', sold.id),
              /is being changed by somebody else at this moment\. Nothing was changed\. Try again\./u,
            );
          } finally {
            await other.query('ROLLBACK');
            other.release();
          }
          assert.equal(await stage(sold.id), 'open');
        },
      );

      await t.test(
        'a warning names what is out, and the person may go on',
        async () => {
          const sold = await order('Order 5', [
            { quantity: '10', price: '5', total: '50', perSlip: '7' },
          ]);
          assert.deepEqual(await warned('cancel', sold.id), []);
          const slip = await ship(sold.id);
          const says = (what: string) => [
            `Order 5 still has parts from stock: line 1 (UNIT-1) ${what}. Put them back first.`,
          ];
          assert.deepEqual(
            await warned('cancel', sold.id),
            says('7 EA, CAD 35.00'),
          );
          await partBack(sold.id, slip, '2');
          assert.deepEqual(
            await warned('cancel', sold.id),
            says('5 EA, CAD 25.00'),
          );
          assert.equal(await stop('cancel', sold.id), null);
          assert.equal(await move('cancel', sold.id), 'accepted');
          assert.equal(await stage(sold.id), 'cancelled');
        },
      );

      await t.test('an action that waits until all of it is back', async () => {
        const sold = await order('Order back', [
          { quantity: '10', price: '5', total: '50', perSlip: '3' },
        ]);
        const slip = await ship(sold.id);
        assert.match(await move('give_up', sold.id), /3 EA/u);
        await partBack(sold.id, slip, '3');
        assert.equal(await move('give_up', sold.id), 'accepted');
      });

      await t.test(
        'BILLED-STANDS-1: an agreed price covers the parts; an hourly order beside it still waits for them',
        async () => {
          const agreed = async (name: string) => {
            let line = '';
            const sold = await order(
              name,
              [{ quantity: '10', price: '18', total: '180', perSlip: '3' }],
              undefined,
              undefined,
              undefined,
              async (parent) => {
                ({ recordId: line } = await world.create(
                  `${ORDER}_agreed_price`,
                  { line_number: '1', work: 'All of it', agreed: '150' },
                  { parent },
                ));
              },
            );
            await ship(sold.id);
            return { ...sold, line };
          };
          const fixed = await agreed('Order fixed');
          assert.notEqual(
            await refusal(company.press(fixed.id)),
            'accepted',
            'parts were billed beside the agreed price',
          );
          const upTo = async (percent: string) =>
            (
              (
                await world.invoke(agreedPress, {
                  recordId: fixed.id,
                  expectedRevision: await revision(ORDER, fixed.id),
                  shares: [{ lineId: fixed.line, upTo: percent }],
                } as never)
              ).capabilityResult as { documentId: string }
            ).documentId;
          const first =
            'Close is not possible now. Order fixed has an agreed price that is on no issued invoice, and parts from stock that it covers. Press “Bill agreed price” and issue the invoice first. Nothing was changed.';
          assert.equal(
            await move('close', fixed.id),
            first,
            'closed with 150.00 agreed and nothing billed',
          );
          assert.equal(await stop('close', fixed.id), first);
          const part = await upTo('40');
          assert.equal(await move('close', fixed.id), first, 'by a draft');
          await issue(part, '60');
          assert.match(
            await move('close', fixed.id),
            /Not billed yet: CAD 90\.00 of All of it \(40 % is billed\)/u,
            'a job at an agreed price waits for parts that no button bills',
          );
          await voided(BILL, part);
          assert.equal(await move('close', fixed.id), first, 'by a void bill');
          await issue(await upTo('100'), '150');
          assert.equal(
            await move('close', fixed.id),
            'accepted',
            'a job at an agreed price waits for parts that no button bills',
          );
          // Credited in full, it is billed all the same: its button bills it
          // no more, so Close does not send anybody there.
          const back = await agreed('Order goodwill');
          const all = (
            (
              await world.invoke(agreedPress, {
                recordId: back.id,
                expectedRevision: await revision(ORDER, back.id),
                shares: [{ lineId: back.line, upTo: '100' }],
              } as never)
            ).capabilityResult as { documentId: string }
          ).documentId;
          await issue(all, '150');
          const [line] = await billLines(all);
          await confirm(issueCredit, await credit(all, line!.id, '150'));
          assert.equal(
            await move('close', back.id),
            'accepted',
            'sent to a button that bills nothing',
          );
          const hourly = await order('Order hourly', [
            { quantity: '10', price: '18', total: '180', perSlip: '3' },
          ]);
          await ship(hourly.id);
          assert.equal(
            await move('close', hourly.id),
            open('Order hourly', 'line 1 (UNIT-1) 3 EA, CAD 54.00.'),
          );
        },
      );

      // The last one: it takes a right away.
      await t.test(
        'OUTSIDE-1-A2: whoever may not read the agreed price is not told that it is billed or not',
        async () => {
          const sold = await order(
            'Order kept',
            [{ quantity: '10', price: '18', total: '180', perSlip: '3' }],
            undefined,
            undefined,
            undefined,
            async (parent) => {
              await world.create(
                `${ORDER}_agreed_price`,
                { line_number: '1', work: 'All of it', agreed: '150' },
                { parent },
              );
            },
          );
          await ship(sold.id);
          const close = `${NS}operation.${ORDER}_action_close`;
          const page = () =>
            runtime.entry.run(MANAGER, async (view) => {
              const told = await runtime.operationGateway.whatIsNeeded(
                view,
                { entityId: `${NS}entity.${ORDER}`, recordId: sold.id },
                [close],
                COMPANY,
              );
              return told![0]!.needs.map(({ kind, state }) => [kind, state]);
            });
          assert.deepEqual(await page(), [['partsBilled', 'missing']]);
          // A role that hides the amount of the line hides it here too.
          const names = await runtime.entry.run(MANAGER, async (view) => {
            const storage = await storageOf(reader, view);
            const [definition] = parsePinnedOperationCatalog(
              view.projections.operation.payload,
            ).filter(({ operationId }) => operationId === close);
            return thingsAsked(definition as never, []).map((thing) =>
              JSON.stringify(
                restsOf(
                  {
                    view: view as never,
                    storage,
                    entityId: `${NS}entity.${ORDER}`,
                    titleField: () => undefined,
                  },
                  thing,
                ).of.names,
              ),
            );
          });
          assert.equal(names.length, 1);
          assert.match(
            names[0]!,
            new RegExp(`"${NS}field.${ORDER}_agreed_price_agreed"`, 'u'),
            'OUTSIDE-1-A2 agreed amount',
          );
          const { rowCount } = await pool.query(
            `UPDATE platform.current_policy_permission_grants SET revoked_at = now()
              WHERE permission_id = $1 AND revoked_at IS NULL`,
            [`${NS}permission.${ORDER}_agreed_price_read`],
          );
          assert.ok(rowCount, 'the read of the agreed price has a right');
          assert.deepEqual(
            await page(),
            [['partsBilled', 'looked']],
            'OUTSIDE-1-A2 agreed line',
          );
        },
      );
    },
    [
      agreedList,
      agreedButton,
      rule('Close', 'partsBilled', 'refuse'),
      rule('Cancel', 'partsBack', 'warn'),
      giveUp,
      rule('Give up', 'partsBack', 'refuse'),
    ],
  ),
);
