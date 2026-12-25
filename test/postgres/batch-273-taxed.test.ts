// postgres-suite: postgres-549 (estimate 350 s)
/**
 * BATCH-273, joined tests on PostgreSQL: "Do not bill it again" (MONEY-ASKS-1)
 * on a bill with sales tax (BATCH-272). Invented: tax A 10 %, tax B 4 %. The
 * work is 1,000.00, so A is 100.00, B is 40.00 and the bill 1,140.00. A void
 * takes the tax back once, whichever answer is given, and what waits for the
 * tax on it is never compared with a deposit. Income over months stops with a
 * void that gives its reason, as with one that gives none.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { HELD_STEPS } from '../helpers/batch-273-steps.js';
import { CREDIT, STANDS_STEPS } from '../helpers/billed-stands-fixture.js';
import { standsWorld } from '../helpers/billed-stands-world.js';
import { billAgain, letGo } from '../helpers/let-go.js';
import { N, entity, field } from '../helpers/proof-names.js';
import { withJobMonths } from '../helpers/job-months-world.js';
import { BILL, DEAL, HELD, SECTION } from '../helpers/proof2-make-contract.js';
import { day, refused } from '../helpers/proof2-make-deal.js';
import { withMakeWorld } from '../helpers/proof2-make-open.js';
import { taxCatalog } from '../helpers/sales-tax-world.js';
import { supplierTaxes, TAX_A, TAX_B } from '../helpers/supplier-tax-world.js';
import { taxRules } from '../helpers/tax-rules-world.js';
import { set } from '../helpers/three-in-one-setup.js';

const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
const TAXED_STEPS = [
  ...STANDS_STEPS,
  ...HELD_STEPS,
  {
    name: 'A section says where it is made',
    draft: () => ({
      kind: 'addField',
      entity: entity(SECTION),
      field: { label: 'Made at', type: 'text' },
    }),
  },
  {
    name: 'Tax on bills and their credits',
    draft: () =>
      set(
        [BILL, CREDIT].map((type) => ({
          kind: 'declareDocumentTax',
          schemaVersion: 'v6',
          entity: entity(type),
        })),
      ),
  },
  {
    name: 'The rules name the code of a section',
    draft: () => ({
      kind: 'declareDocumentTax',
      schemaVersion: 'v6',
      entity: entity(BILL),
      rules: {
        places: [
          { entity: entity(SECTION), field: field(`${SECTION}_made_at`) },
        ],
      },
      lineCodes: [
        {
          maker: JSON.stringify([`${N}operation.${SECTION}_bill_generate`]),
          kind: 'Work',
        },
      ],
    }),
  },
];

test(
  'BATCH-273: a bill with tax whose work is not billed again',
  { timeout: 1_200_000 },
  (t) =>
    withMakeWorld('batch-273-taxed', TAXED_STEPS, async (w) => {
      const o = await standsWorld(w);
      const { tenantId, environmentId } = w.app.runtime.identity;
      await taxCatalog(
        w.pool,
        [tenantId, environmentId, COMPANY],
        ['2190', '2191'],
      );
      await taxRules(w as never).enter('Work', 'BOTH');
      const collected = () =>
        w.app.runtime.entry.run(MANAGER, async (view) => {
          const answer = await w.app.runtime.taxReport.read(view, {
            company: COMPANY,
            from: '2025-01-01',
            through: '2099-12-31',
          });
          assert.ok(answer.kind === 'report', JSON.stringify(answer));
          assert.equal(answer.ties, true, JSON.stringify(answer.broken));
          return answer.taxes.map((r) => [
            Number(r.taxed).toFixed(2),
            Number(r.collected).toFixed(2),
          ]);
        });
      const ONCE = [
        ['1000.00', '100.00'],
        ['1000.00', '40.00'],
      ];
      const deal = await o.deal('Taxed', [{ name: 'All', agreed: '1000' }]);
      const [one] = deal.sections;
      await o.edit(SECTION, one!.id, { made_at: 'Place 1' });
      await o.move(DEAL, deal.id, 'agree');
      await o.startByHand(deal.id, one!.id);

      await t.test(
        'the void takes 140.00 of tax back once, and billed again it is charged once',
        async () => {
          const books = await o.since();
          const bill = await o.issue(
            (await o.billUpTo(one!, '100')).documentId,
          );
          assert.equal(await o.total(bill), '1140.00');
          assert.deepEqual(await collected(), ONCE);
          await letGo(w.world, BILL, bill);
          assert.deepEqual(
            (await collected()).map(([, tax]) => tax),
            ['0.00', '0.00'],
            'the tax of a voided bill stands, or was taken back twice',
          );
          assert.deepEqual(await books(), {}, 'the void left something posted');
          assert.notEqual(await refused(o.billUpTo(one!, '100')), 'done');

          await billAgain(w.world, BILL, bill);
          assert.deepEqual(
            (await collected()).map(([, tax]) => tax),
            ['0.00', '0.00'],
            '“Bill it again” posted tax',
          );
          const again = await o.issue(
            (await o.billUpTo(one!, '100')).documentId,
          );
          assert.equal(await o.total(again), '1140.00');
          assert.deepEqual(
            (await collected()).map(([, tax]) => tax),
            ONCE.map(([, tax]) => tax),
          );
        },
      );

      await t.test(
        'a deposit is not compared where tax comes on top, and the review says why',
        async () => {
          const payment = await o.receive('5000');
          const hold = await w.create(
            HELD,
            {
              name: 'Held',
              currency: 'CAD',
              document_date: day(),
              amount: '5000',
            },
            { customer: o.customer, held_for: deal.id },
          );
          const { review } = await w.app.runtime.entry.run(MANAGER, (view) =>
            w.app.runtime.operationGateway.prepareIssueConfirmation(
              view,
              `${N}operation.${HELD}_action_issue`,
              hold,
              COMPANY,
              { source: payment, applicationId: randomUUID() } as never,
            ),
          );
          const words = JSON.stringify(review);
          assert.match(words, /its invoices add sales tax/u);
          assert.doesNotMatch(words, /more than it bills/u);
        },
      );
    }),
);

test(
  'BATCH-273: income over months ends with a void that says why',
  { timeout: 1_200_000 },
  () =>
    withJobMonths(
      'batch-273-months',
      'invoice',
      async (w) => {
        const owner = await w.company();
        const [tenant, environment] = w.scope as [string, string];
        const taxes = await supplierTaxes(w.pool, [tenant, environment, owner]);
        await taxes.account('2100', [TAX_A], 'tax_payable');
        await taxes.account('2110', [TAX_B], 'tax_payable');
        const J = await w.job(owner, 'Hire 12');
        const invoice = await w.document('fee_note', owner, '2025-01-01', [
          {
            amount: '900',
            from: '2025-01-01',
            months: 3,
            job: J,
            code: 'BOTH',
          },
        ]);
        // 900.00, tax A 90.00 and tax B 36.00.
        await invoice.issue('1026');
        await w.runAll(owner, 1);
        // Typed by hand: no button would bring this line back.
        assert.match(
          await w.said(invoice.void({ reason: 'Agreed', again: 'notBilled' })),
          /^Nothing on this document would be billed again by itself/u,
        );
        await invoice.void({ reason: 'Wrong customer', again: 'bill' });
        await w.runAll(owner, 1).catch(() => undefined);
        assert.deepEqual(
          await w.books(owner, { J }),
          {},
          'a void with a reason left months or money in the books',
        );
      },
      0,
    ),
);
