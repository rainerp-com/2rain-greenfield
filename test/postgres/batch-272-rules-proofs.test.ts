// postgres-suite: postgres-504 (estimate 150 s)
/**
 * BATCH-272: tax rules (SALES-TAX-T4A), a customer's proof (T5) and the tax
 * report (T8) on one invoice. The rule names the code, the proof takes its tax
 * away, and the report counts what was issued. Invented: tax A 10 %, tax B 4 %.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { hireInvoices } from '../helpers/hire-invoices.js';
import { withHires, words } from '../helpers/rate-hires.js';
import {
  CREDIT,
  INVOICE,
  paper,
  salesTax,
  TAX_ON,
} from '../helpers/sales-tax-world.js';
import { taxProofs } from '../helpers/tax-proofs-world.js';
import {
  lineField,
  PLACE,
  PLACE_FIELD,
  RULED_HIRES,
  RULES_ON,
  taxRules,
} from '../helpers/tax-rules-world.js';

const DATE = '2026-01-15';
const NS = 'northstar.app:';

test(
  'BATCH-272: a rule names the code and a proof takes one of its taxes away',
  { timeout: 900_000 },
  async (t) => {
    await withHires(
      'batch-272-rules-proofs',
      [RULED_HIRES],
      false,
      async (hires) => {
        const { app, pool, world, change, customer } = hires;
        const books = await hireInvoices({ app, pool, world });
        const tax = await salesTax(hires, books);
        const rules = taxRules(hires);
        const proofs = taxProofs(hires);
        // The invoice and its credit together, then the rules on the invoice.
        await change(TAX_ON);
        await change([RULES_ON]);
        await rules.enter('Rent', 'BOTH');
        await rules.enter('Fee', 'ONLY-A');
        const party = await customer('Harbour Works');
        const proof = await proofs.enter(party);

        const draft = async (to: string) => {
          const bill = await tax.byHand(to, DATE, [
            { amount: '1000' },
            { amount: '100' },
          ]);
          for (const [k, kind] of ['Rent', 'Fee'].entries())
            await rules.change(`${INVOICE}_lines`, bill.lines[k]!, {
              [lineField('kind_of_line')]: kind,
            });
          await rules.change(INVOICE, bill.invoice, { [PLACE]: 'Place 1' });
          return bill;
        };
        const issue = async (type: string, id: string) => {
          const { said, confirm } = await tax.press(type, id);
          const { status, html } = await confirm();
          assert.ok(status < 400, `${said}\n${words(html).slice(0, 600)}`);
          return said;
        };
        const evidence = async (id: string) =>
          (
            await pool.query<{ shown: string }>(
              `SELECT concat_ws(' ', c.component_id, c.taxable_base::numeric(12,2), c.exempt_base::numeric(12,2), c.tax::numeric(12,2)) AS shown
                 FROM platform.document_tax_assessments a JOIN platform.document_tax_component_totals c USING (tenant_id,environment_id,assessment_id)
                WHERE a.record_id=$1 ORDER BY 1`,
              [id],
            )
          ).rows.map((row) => row.shown);

        const plain = await draft(await customer('Plain Works'));
        const held = await draft(party);

        await t.test(
          'the draft names the proof although no line has a code typed on it',
          async () => {
            const shown = await app.runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=manager' } },
              (view) =>
                app.runtime.draftProofs(
                  view,
                  {
                    entityId: `${NS}entity.${INVOICE}`,
                    recordId: held.invoice,
                  },
                  `${NS}query.${INVOICE}_get`,
                ),
            );
            assert.deepEqual(
              shown.map((one) => [one.taxName, one.proof]),
              [['Tax B', 'Paper 4471']],
            );
          },
        );

        await t.test(
          'the codes come from the rules, tax B from no line: 1,210.00, not 1,250.00',
          async () => {
            const said = await issue(INVOICE, held.invoice);
            assert.match(
              said,
              /Tax B is not charged: “Paper 4471”\./u,
              'the proof was not looked for under the code of the rule',
            );
            assert.match(said, /Total CAD 1,?210\.00/u);
            assert.deepEqual(
              (await tax.figure(INVOICE, held.invoice)).slice(0, 3),
              ['1100.00', '110.00', '1210.00'],
            );
            assert.deepEqual(await evidence(held.invoice), [
              'tax-a 1100.00 0.00 110.00',
              'tax-b 0.00 1000.00 0.00',
            ]);
            assert.deepEqual(await tax.entries(held.invoice), [
              [
                'openItem.issue',
                '1100 D 121000',
                '2100 C 11000',
                '4000 C 110000',
              ],
            ]);
            const kept = (await rules.reasons(held.invoice))!;
            assert.equal(kept.issued, true);
            assert.deepEqual(
              kept.lines.map((line) => [line.kind, line.code]).sort(),
              [
                ['Fee', 'ONLY-A'],
                ['Rent', 'BOTH'],
              ],
            );
          },
        );

        await t.test(
          'the paper says why tax B is missing, and the page keeps the reason of the rule beside it',
          async () => {
            const text = (await tax.printed(INVOICE, held.invoice)).replace(
              /\s+/gu,
              ' ',
            );
            assert.match(
              text,
              /Tax B: not charged on 1,?000\.00\. Paper 4471/u,
            );
            assert.match(text, /Tax A 10 % 1,?100\.00 110\.00/u);
            const page = words(await tax.page(INVOICE, held.invoice));
            assert.match(page, /As it was when the invoice was issued/u);
            assert.match(
              page,
              /BOTH Tax A 10 %, Tax B 4 % \(not charged: Paper 4471\)\. Rent, Place 1, rule from 2020-01-01/u,
              'the page says that a tax was charged that was not',
            );
            assert.match(page, /ONLY-A Tax A 10 %\. Fee, Place 1/u);
          },
        );

        await t.test(
          'without a proof the same lines come to 1,250.00',
          async () => {
            await issue(INVOICE, plain.invoice);
            assert.deepEqual(
              (await tax.figure(INVOICE, plain.invoice)).slice(0, 3),
              ['1100.00', '150.00', '1250.00'],
            );
          },
        );

        await t.test(
          'rule and proof are changed afterwards: the credit still follows its invoice',
          async () => {
            await proofs.end(proof, '2020-01-01');
            await rules.enter('Rent', 'ONLY-A');
            const credit = await tax.creditOf(held, '2026-02-20', [
              [held.lines[0]!, '1000'],
              [held.lines[1]!, '100'],
            ]);
            await issue(CREDIT, credit);
            assert.deepEqual(
              (await tax.figure(CREDIT, credit)).slice(0, 3),
              ['1100.00', '110.00', '1210.00'],
              'the credit gave back a tax its invoice never charged',
            );
          },
        );

        await t.test(
          'the report: the proven sale stands under "without this tax", and it ties',
          async () => {
            const read = async (from: string, through: string) => {
              const answer = await app.runtime.entry.run(
                { headers: { cookie: 'northstar-demo-actor=manager' } },
                (view) =>
                  app.runtime.taxReport.read(view, {
                    company: COMPANY,
                    from,
                    through,
                  }),
              );
              assert.ok(answer.kind === 'report', JSON.stringify(answer));
              assert.equal(answer.ties, true, JSON.stringify(answer.broken));
              return answer.taxes.map((r) => [
                r.label,
                r.taxed,
                r.untaxed,
                r.collected,
              ]);
            };
            assert.deepEqual(await read('2026-01-01', '2026-01-31'), [
              ['Tax A', '2200.00', '0.00', '220.00'],
              ['Tax B', '1000.00', '1200.00', '40.00'],
            ]);
            assert.deepEqual(await read('2026-01-01', '2026-02-28'), [
              ['Tax A', '1100.00', '0.00', '110.00'],
              ['Tax B', '1000.00', '100.00', '40.00'],
            ]);
          },
        );
      },
      { credits: true, more: [paper(INVOICE, 'Hire invoice'), PLACE_FIELD] },
    );
  },
);
