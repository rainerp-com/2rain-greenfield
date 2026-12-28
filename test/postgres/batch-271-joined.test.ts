// postgres-suite: postgres-272 (estimate 380 s)
/**
 * BATCH-271, joined tests on PostgreSQL. A journal entry is planned by one
 * function for every press (`ledger_entry_planned`): a payment to a supplier in
 * a run (BOOKS-MONTH-1) and goods a supplier delivers straight to the customer
 * (DROP-SHIP-1) both ask it, in one company.
 *
 * And a job's page has one margin (SECTIONS-ONE-BILL-1), which what is only
 * ordered (SMALL-GAPS-271) never enters; goods a supplier delivers straight to
 * the customer cost the job once, although their order names the job.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { compiledTickActions } from '../../packages/canonical-model/src/tick-actions.js';
import { orderedText } from '../helpers/record-part-pages.js';
import { COMPANY } from '../agent/agent-world.js';
import { countsForJobs } from '../helpers/ordered-cost-designs.js';
import { withDirect } from '../helpers/direct-delivery-designs.js';
import {
  directBooks,
  directSteps,
  RECEIVE,
  SEND_BACK,
  stockDifference,
} from '../helpers/direct-delivery-world.js';
import {
  BUILD_STEPS,
  JOB as BUILT,
  ORDER as BUILD_ORDER,
  OUTSIDE,
  PRICE,
  TYPES,
} from '../helpers/proof2-make-build.js';
import { withMakeWorld } from '../helpers/proof2-make-open.js';
import { day, workshop } from '../helpers/proof2-make-world.js';
import { entity, field, N, relation } from '../helpers/proof-names.js';
import {
  BILL_TYPE,
  ticksToPay,
  supplierTypes,
} from '../helpers/monthly-books-designs.js';
import { withBills } from '../helpers/part-for-record-books.js';
import {
  changed,
  companyDay,
  JOB,
  ns,
} from '../helpers/part-for-record-designs.js';
import { partForRecordService } from '../helpers/part-for-record-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { link } from '../helpers/three-in-one-setup.js';

test(
  'a supplier is paid in a run after a delivery straight to the customer',
  { timeout: 900_000 },
  async () => {
    const authored = changed(
      changed(withBills(withDirect()), supplierTypes('RB')),
      ticksToPay(),
    );
    await withEphemeralPostgres(
      'batch-271-joined',
      async ({ connection, pool }) => {
        const w = await partForRecordService(
          authored,
          countsForJobs,
          'batch-271-joined',
          connection,
          pool,
        );
        try {
          const { ledger } = await directBooks(w, pool);
          const d = directSteps(w, pool);
          await pool.query(
            `INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label)
             VALUES ($1,$2,$3,gen_random_uuid(),'1010','northstar.ledger:role.cash',true,'Bank')`,
            w.scope,
          );
          const orderedFor = async (job: string) => {
            const url = new URL('/', w.origin);
            url.searchParams.set('surface', `${ns}surface.${JOB}_detail`);
            url.searchParams.set('record', job);
            url.searchParams.set(
              `${ns}parameter.${JOB}_get_legal_entity_scope`,
              COMPANY,
            );
            const html = await (
              await fetch(url, {
                headers: { cookie: 'northstar-demo-actor=manager' },
              })
            ).text();
            const said = orderedText(html);
            assert.ok(said, 'the page says nothing of what is ordered');
            return said;
          };
          const item = await w.item('CRATE');
          const deliver = async (name: string) => {
            const job = await d.job(name, [[item, '1', true]]);
            const order = await w.order(`${name} order`, [
              { item, quantity: '1', for: job.lines[0]!, rate: '80' },
            ]);
            const arrival = await w.arrival(
              `${name} delivery`,
              order.recordId,
              [{ item, quantity: '1', origin: order.lines[0]!, cost: '80' }],
            );
            const done = await d.confirm(
              RECEIVE,
              await d.review(RECEIVE, arrival),
            );
            assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
            assert.equal(await d.cost(job.recordId), '80.00');
            // Kept in stock and delivered: a cost of the job, never on order.
            const shown = await orderedFor(job.recordId);
            assert.match(
              shown,
              /1 ordered line of goods kept in stock is not counted here/u,
            );
            assert.doesNotMatch(shown, /160\.00/u);
            return { order, arrival };
          };
          await deliver('Job 1');
          const delivered = await ledger();

          // Two suppliers: only a press with several entries is planned.
          const other = randomUUID();
          await w.world.invoke('party_create', {
            recordId: other,
            relations: {},
            values: {
              [`${ns}field.party_number`]: 'SECOND-SUPPLIER',
              [`${ns}field.party_name`]: 'Second supplier',
            },
          });
          const local = BILL_TYPE.split(':entity.')[1]!;
          const bills: string[] = [];
          for (const [supplier, amount] of [
            [w.supplier, '100'],
            [other, '25'],
          ] as const) {
            const { recordId } = await w.world.create(
              local,
              { name: 'Rent', currency: 'CAD', document_date: companyDay() },
              { supplier },
            );
            await w.world.create(
              `${local}_lines`,
              { line_number: '1', item: 'Rent', amount },
              { parent: recordId },
            );
            await w.posted(`${ns}operation.${local}_action_issue`, recordId);
            bills.push(recordId);
          }
          const owed = await ledger();
          assert.equal(
            (
              Number(owed['2000'] ?? 0) - Number(delivered['2000'] ?? 0)
            ).toFixed(2),
            '-125.00',
          );

          const run = w.runtime.tickRun;
          const paid = await w.runtime.entry.run(w.manager, async (view) => {
            const [action] = compiledTickActions(view.engines);
            assert.ok(action?.on[0]?.entityId === BILL_TYPE);
            const wanted = {
              view,
              company: COMPANY,
              action,
              rows: bills.map((recordId) => ({
                entityId: BILL_TYPE,
                recordId,
                // Drafted and issued.
                revision: 2,
                answers: {},
              })),
              answers: { once: { date: companyDay() } },
              // It moves no record.
              beforeMove: () => Promise.resolve([]),
            };
            const read = await run.review(wanted);
            assert.ok(
              read.status === 'ready',
              `the books refused two payments with one yes: ${read.status === 'refused' ? String(read.error) : read.status}`,
            );
            assert.equal(read.results.length, 2);
            return run.press(wanted, randomUUID(), read.digest);
          });
          assert.equal(paid.status, 'done', 'the books refused the payment');
          const after = await ledger();
          assert.equal(after['1010'], '-125.00');
          assert.equal(after['2000'] ?? '0.00', delivered['2000'] ?? '0.00');

          // And the other way round: a delivery after the run, and its undo.
          const second = await deliver('Job 2');
          const back = await w.sendBack(
            second.arrival,
            [second.order.lines[0]!],
            ['1'],
          );
          await d.confirm(SEND_BACK, await d.review(SEND_BACK, back));
          assert.deepEqual(await ledger(), after);
          assert.deepEqual(
            (await stockDifference(w, pool)).map((row) => row.difference),
            ['0'],
          );
        } finally {
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

test(
  '144.00 billed, 135.00 posted and 120.00 more ordered is one margin of 9.00',
  { timeout: 900_000 },
  () =>
    withMakeWorld(
      'batch-271-margin',
      [
        ...BUILD_STEPS,
        {
          name: 'An outside bill names the order line',
          draft: () =>
            link(
              entity(`${OUTSIDE}_lines`),
              'Order line',
              entity(`${BUILD_ORDER}_lines`),
              false,
            ),
        },
        {
          name: 'What is ordered for a job counts until its bill comes',
          draft: () => ({
            ...countsForJobs,
            entity: entity(BUILT),
            link: relation(`${BUILD_ORDER}_lines_for_jobs`),
            amountField: field(`${BUILD_ORDER}_lines_amount`),
            stages: [`${N}state.${BUILD_ORDER}_open`],
          }),
        },
      ],
      async (company) => {
        const w = await workshop(company);
        await w.enableAll();
        const grinding = await w.item('GRINDING', {
          inventory_policy: `${N}option.item_inventory_policy_non_stocked`,
        });
        const job = await w.job('Ground', [[grinding, '1']], {}, {}, false);
        const outside = await w.create(
          OUTSIDE,
          { name: 'Coating', currency: 'CAD', document_date: day() },
          { supplier: w.supplier },
        );
        await w.create(
          `${OUTSIDE}_lines`,
          { line_number: '1', item: 'Coating', amount: '135' },
          { parent: outside, job: job.id },
        );
        await w.posted(`${OUTSIDE}_action_issue`, outside);
        await w.buy([[grinding, '1', '120']], { forLine: job.lines[0]! });
        const price = await w.create(
          PRICE,
          { line_number: '1', section: 'All', agreed: '144' },
          { parent: job.id },
        );
        const bill = (
          await w.press(`${BUILT}_customer_invoices_generate`, {
            ...(await w.onRecord(BUILT, job.id)),
            shares: [{ lineId: price, upTo: '100' }],
          })
        ).capabilityResult as { documentId: string };
        await w.edit(TYPES.invoice, bill.documentId, { document_date: day() });
        await w.posted(`${TYPES.invoice}_action_issue`, bill.documentId);
        const shown = await w.page(BUILT, job.id);
        // Posted, ordered, together; then billed and its one margin.
        assert.match(
          shown,
          /Posted cost Ordered, not billed Posted and ordered together CAD 135\.00 120\.00 255\.00/u,
        );
        assert.match(
          shown,
          /All cost Margin CAD 144\.00 135\.00 (?:0\.00 )?135\.00 9\.00/u,
        );
        assert.doesNotMatch(shown, /Margin after labour|Invoiced less cost/u);
        assert.doesNotMatch(
          shown,
          /-111\.00|24\.00|-120\.00/u,
          'what is only ordered was taken off a margin',
        );
      },
    ),
);
