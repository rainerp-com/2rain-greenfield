// postgres-suite: postgres-407 (estimate 259 s)
/**
 * SECTIONS-ONE-BILL-1, round 2, on PostgreSQL: the one margin of a job takes
 * off what credit notes took back of its invoices, and counts an invoice once
 * whose lines are posted to the job; an order is billed in part; and a sum
 * stands for each currency. The workshop of PROOF-2 with a second kind of
 * invoice, whose lines name the job they are for.
 */
import '../helpers/use-books-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  draftLineBilling,
  lineBillingKey,
  shareBillingTargets,
} from '../../packages/customization/src/index.js';
import { openDocument } from '../../packages/customization/src/linked-document-draft.js';
import {
  BUILD_STEPS,
  JOB,
  ORDER,
  OUTSIDE,
  PRICE,
  TYPES,
} from '../helpers/proof2-make-build.js';
import { answering } from '../helpers/credit-frees-world.js';
import { withMakeWorld } from '../helpers/proof2-make-open.js';
import { day, workshop } from '../helpers/proof2-make-world.js';
import {
  marginCredit,
  marginTwins,
  type MarginPaper,
} from '../helpers/margin-papers.js';
import { N, entity, field, relation } from '../helpers/proof-names.js';
import { recordTables } from '../helpers/sections-tables.js';
import { link, set, STEPS, type Step } from '../helpers/three-in-one-setup.js';

type Row = Record<string, unknown>;
const JOB_INVOICE = 'custom_job_invoices';
const MORE: readonly Step[] = [
  {
    name: 'An outside bill names the order line, and how much of it it bills',
    draft: () =>
      set([
        link(
          entity(`${OUTSIDE}_lines`),
          'Order line',
          entity(`${ORDER}_lines`),
          false,
        ),
        {
          kind: 'addField',
          entity: entity(`${OUTSIDE}_lines`),
          field: { label: 'Quantity', type: 'decimal', scale: 2 },
        },
      ]),
  },
  STEPS.find(({ name }) => name === 'Credit notes')!,
  {
    name: 'Invoices whose lines are posted to their job',
    draft: () => {
      const patches = [
        ...(openDocument(
          entity(JOB_INVOICE),
          'Job invoices',
          entity('party'),
          'JI',
        ) as unknown as Row[]),
      ];
      const posting = patches.pop()!;
      return set([
        ...patches,
        link(entity(`${JOB_INVOICE}_lines`), 'Job', entity(JOB), false),
        { ...posting, costObjectLink: relation(`${JOB_INVOICE}_lines_job`) },
      ]);
    },
  },
  {
    name: 'A price is billed onto them',
    draft: (authored) => {
      const offers = shareBillingTargets(authored).filter(
        (one) =>
          one.source === entity(JOB) &&
          one.document === entity(JOB_INVOICE) &&
          one.amount === field(`${PRICE}_agreed`) &&
          !one.share?.deposit,
      );
      assert.equal(offers.length, 1, 'one way to bill a price on them');
      return draftLineBilling(
        offers,
        lineBillingKey(offers[0]!),
        'Bill on the job',
      ).member;
    },
  },
];

test(
  'credits, and orders billed in part, on the page of a job',
  { timeout: 1_200_000 },
  (t) =>
    withMakeWorld(
      'sections-job-credits',
      [...BUILD_STEPS, ...MORE],
      async (company) => {
        const w = await workshop(company);
        await w.enableAll();
        const table = await recordTables(w.pool);
        const page = (job: string) => w.page(JOB, job);
        const outside = async (more: Row, links: Record<string, string>) => {
          const bill = await w.create(
            OUTSIDE,
            { name: 'Coating', currency: 'CAD', document_date: day() },
            { supplier: w.supplier },
          );
          await w.create(
            `${OUTSIDE}_lines`,
            { line_number: '1', item: 'Coating', ...more },
            { parent: bill, ...links },
          );
          await w.posted(`${OUTSIDE}_action_issue`, bill);
        };

        await t.test(
          '4 of 10 billed leaves 61.20; dollars stand beside, and an order not sent yet has no amount',
          async () => {
            const resin = await w.item('RESIN', {
              inventory_policy: `${N}option.item_inventory_policy_non_stocked`,
            });
            const job = await w.job(
              'Parts of it',
              [[resin, '30']],
              {},
              {},
              false,
            );
            const order = await w.buy([[resin, '10', '10.2']], {
              forLine: job.lines[0]!,
            });
            await outside(
              { amount: '40.8', quantity: '4' },
              { order_line: order.lines[0]! },
            );
            const reads = async (cells: RegExp, sum: RegExp) => {
              const shown = await page(job.id);
              assert.match(shown, cells);
              assert.match(shown, sum);
            };
            await reads(
              /0 EA CAD 61\.20/u,
              /deliver or bill CAD 61\.20 for this record/u,
            );
            const dollars = await w.create(
              ORDER,
              { name: 'In dollars', currency: 'USD' },
              { supplier: w.supplier, location: w.main },
            );
            await w.create(
              `${ORDER}_lines`,
              {
                line_number: '1',
                description: 'Resin',
                ordered: '2',
                unit: 'EA',
                unit_price: '15',
                amount: '30',
              },
              { parent: dollars, product: resin, for_jobs: job.lines[0]! },
            );
            await reads(
              /\(draft, not sent yet\) — 0 EA —/u,
              /deliver or bill CAD 61\.20 for this record/u,
            );
            await w.move(ORDER, dollars, 'open');
            await reads(
              /0 EA USD 30\.00/u,
              /deliver or bill CAD 61\.20 and USD 30\.00 for this record/u,
            );
          },
        );

        let first: MarginPaper | undefined;
        for (const [what, press, invoice, credit] of [
          [
            'not posted to the job',
            `${JOB}_customer_invoices_generate`,
            TYPES.invoice,
            TYPES.credit,
          ],
          // No form of Customize makes a credit of lines that name a job: the
          // arithmetic of that is in record-invoiced-words.test.ts.
          [
            'posted to the job',
            `${JOB}_job_invoices_generate`,
            JOB_INVOICE,
            null,
          ],
        ] as const)
          await t.test(
            credit
              ? `a credit of 100.00 on 600.00 ${what}: 287.50, void 387.50, in full -212.50`
              : `600.00 ${what} is billed once: 387.50`,
            async () => {
              const brace = await w.item('BRACE');
              await (await w.buy([[brace, '10', '7.25']])).receive();
              const job = await w.job(`Credit ${what}`, [[brace, '4']]);
              await w.take(job.id);
              await w.payRate(job.id, '38', day(40));
              await w.clocked(JOB, job.id, 135);
              await outside({ amount: '98' }, { job: job.id });
              const price = await w.create(
                PRICE,
                { line_number: '1', section: 'All', agreed: '600' },
                { parent: job.id },
              );
              const { documentId } = (
                await w.press(press, {
                  ...(await w.onRecord(JOB, job.id)),
                  shares: [{ lineId: price, upTo: '100' }],
                })
              ).capabilityResult as { documentId: string };
              if (invoice === JOB_INVOICE) {
                // No button writes the job onto the line it drafts today, and a line a
                // person changes is drafted again: the link is put there as one would.
                const lines = table(`${JOB_INVOICE}_lines`);
                await w.pool.query(
                  `UPDATE ${lines.name} SET ${lines.link('job')}=$1 WHERE ${lines.link('parent')}=$2`,
                  [job.id, documentId],
                );
              }
              await w.edit(invoice, documentId, { document_date: day() });
              await w.posted(`${invoice}_action_issue`, documentId);
              const [line] = await w.linesOf(invoice, documentId);
              const credited = async (amount: string) => {
                assert.ok(credit);
                const id = await w.create(
                  credit,
                  { name: 'Credit', currency: 'CAD', document_date: day() },
                  { customer: w.customer, invoice: documentId },
                );
                await w.create(
                  `${credit}_lines`,
                  { line_number: '1', item: 'Less', amount },
                  { parent: id, invoice_line: line! },
                );
                return id;
              };
              const reads = async (figures: string) =>
                assert.match(
                  await page(job.id),
                  new RegExp(
                    `All cost Margin CAD ${figures.replaceAll('.', '\\.')} `,
                    'u',
                  ),
                  'a credit is not taken off once',
                );
              const whole = '600.00 127.00 85.50 212.50 387.50';
              if (invoice === JOB_INVOICE)
                assert.match(
                  await page(job.id),
                  /Posted to this record .*CAD 600\.00 29\.00/u,
                  'the invoice is not posted to the job',
                );
              await reads(whole);
              if (!credit) {
                assert.ok(first);
                await marginTwins(w, first, {
                  type: invoice,
                  id: documentId,
                  line: line!,
                  job: job.id,
                });
                return;
              }
              // The next case reads beside this bill. It does so too when a
              // later step here fails, so each case fails for its own reason.
              first = {
                type: invoice,
                id: documentId,
                job: job.id,
                line: line!,
              };
              const part = await credited('100');
              await reads(whole);
              await w.posted(`${credit}_action_issue`, part);
              await reads('500.00 127.00 85.50 212.50 287.50');
              await marginCredit(w, job.id, documentId, part);
              assert.equal(
                await w.tried(
                  `${credit}_action_void`,
                  await w.onRecord(credit, part, {}),
                ),
                'succeeded',
              );
              await reads(whole);
              const all = await credited('600');
              await w.posted(`${credit}_action_issue`, all);
              await reads('0.00 127.00 85.50 212.50 -212.50');
              // CREDIT-FREES-1: credited whole and billed again counts once.
              assert.equal(
                await w.tried(
                  `${credit}_action_void`,
                  await w.onRecord(credit, all, {}),
                ),
                'succeeded',
              );
              await answering(w.app.runtime, credit).issued(
                await credited('600'),
                'bill',
              );
              const again = (
                await w.press(press, {
                  ...(await w.onRecord(JOB, job.id)),
                  shares: [{ lineId: price, upTo: '100' }],
                })
              ).capabilityResult as { documentId: string };
              await w.edit(invoice, again.documentId, { document_date: day() });
              await w.posted(`${invoice}_action_issue`, again.documentId);
              await reads(whole);
              first = {
                type: invoice,
                id: again.documentId,
                job: job.id,
                line: (await w.linesOf(invoice, again.documentId))[0]!,
              };
            },
          );
      },
    ),
);
