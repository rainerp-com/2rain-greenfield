// postgres-suite: postgres-538 (estimate 200 s)
/**
 * BATCH-272, the second join: the sections of one job stand on one draft
 * (SECTIONS-ONE-BILL-1), and that draft has tax from the company's rules (T4A),
 * a customer's proof (T5) and a report (T8). Invented: tax A 10 %, tax B 4 %;
 * work in Place 1 has both, in Place 2 only A.
 *
 * | bill                                  | before tax |     A |     B |  total |
 * | North 40 %, West; South is taken off  |     900.00 | 90.00 | 16.00 | 1,006.00 |
 * | the same, with a proof for tax B      |     900.00 | 90.00 |  0.00 |   990.00 |
 * | the rest of North, the proof is over  |     600.00 | 60.00 | 24.00 |   684.00 |
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { CREDIT, STANDS_STEPS } from '../helpers/billed-stands-fixture.js';
import { standsWorld } from '../helpers/billed-stands-world.js';
import { entity, field } from '../helpers/proof-names.js';
import { BILL, DEAL, SECTION, WORK } from '../helpers/proof2-make-contract.js';
import { refused } from '../helpers/proof2-make-deal.js';
import { withMakeWorld } from '../helpers/proof2-make-open.js';
import { taxCatalog } from '../helpers/sales-tax-world.js';
import { taxProofs } from '../helpers/tax-proofs-world.js';
import { taxRules } from '../helpers/tax-rules-world.js';
import { set } from '../helpers/three-in-one-setup.js';

const TAXED_STEPS = [
  ...STANDS_STEPS,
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
          maker: JSON.stringify([
            `northstar.app:operation.${SECTION}_bill_generate`,
          ]),
          kind: 'Work',
        },
      ],
    }),
  },
];

test(
  'BATCH-272: one bill of several sections, with rules and a proof',
  { timeout: 1_200_000 },
  (t) =>
    withMakeWorld('batch-272-sections', TAXED_STEPS, async (w) => {
      const o = await standsWorld(w);
      const { tenantId, environmentId } = w.app.runtime.identity;
      await taxCatalog(
        w.pool,
        [tenantId, environmentId, COMPANY],
        ['2190', '2191'],
      );
      const rules = taxRules(w as never);
      const proofs = taxProofs(w);
      const second = await rules.place('Place 2');
      await rules.enter('Work', 'BOTH');
      await rules.enter('Work', 'ONLY-A', { place: second });

      /** What the review of an Issue says, or why there is none. */
      const reviewed = (bill: string) =>
        w.app.runtime.entry.run(
          { headers: { cookie: 'northstar-demo-actor=manager' } },
          (view) =>
            w.app.runtime.operationGateway
              .prepareIssueConfirmation(
                view,
                `northstar.app:operation.${BILL}_action_issue`,
                bill,
                COMPANY,
              )
              .then((one) => one.review.summary),
        );
      const taxes = async (bill: string) =>
        (
          await w.pool.query<{ shown: string }>(
            `SELECT concat_ws(' ', c.component_id, c.taxable_base::numeric(12,2), c.exempt_base::numeric(12,2), c.tax::numeric(12,2)) AS shown
               FROM platform.document_tax_assessments a JOIN platform.document_tax_component_totals c USING (tenant_id,environment_id,assessment_id)
              WHERE a.record_id=$1 ORDER BY 1`,
            [bill],
          )
        ).rows.map((row) => row.shown);
      const report = () =>
        w.app.runtime.entry.run(
          { headers: { cookie: 'northstar-demo-actor=manager' } },
          async (view) => {
            const answer = await w.app.runtime.taxReport.read(view, {
              company: COMPANY,
              from: '2025-01-01',
              through: '2099-12-31',
            });
            assert.ok(answer.kind === 'report', JSON.stringify(answer));
            assert.equal(answer.ties, true, JSON.stringify(answer.broken));
            return answer.taxes.map((r) => [
              r.label,
              r.taxed,
              r.untaxed,
              r.collected,
            ]);
          },
        );
      /** A job whose sections are in work, each with its place. */
      const job = async (
        name: string,
        sections: readonly (readonly [string, string, string])[],
      ) => {
        const deal = await o.deal(
          name,
          sections.map(([one, agreed]) => ({ name: one, agreed })),
        );
        for (const [k, [, , made_at]] of sections.entries())
          await o.edit(SECTION, deal.sections[k]!.id, { made_at });
        await o.move(DEAL, deal.id, 'agree');
        const works: string[] = [];
        for (const { id } of deal.sections)
          works.push(await o.startByHand(deal.id, id));
        return { ...deal, works };
      };

      const j = await job('Job', [
        ['North', '1000', 'Place 1'],
        ['South', '2000', 'Place 1'],
        ['West', '500', 'Place 2'],
      ]);
      const [north, south, west] = j.sections;
      let draft = '';
      let proof = '';

      await t.test(
        'three presses, one draft; each line has the tax of its own section',
        async () => {
          for (const [one, upTo] of [
            [north, '40'],
            [south, '50'],
            [west, '100'],
          ] as const) {
            const made = (await o.billUpTo(one!, upTo)).documentId;
            assert.equal(draft || made, made, 'the job has two drafts');
            draft = made;
          }
          assert.equal(await o.draftTotal(draft), '1900.00');
          await o.edit(BILL, draft, {
            document_date: new Date().toLocaleDateString('en-CA', {
              timeZone: 'America/Edmonton',
            }),
          });
          // A on 1,900.00 is 190.00; B on 1,400.00 is 56.00.
          assert.match(await reviewed(draft), /Total CAD 2,?146\.00/u);
        },
      );

      await t.test(
        'a section that is called off leaves with its tax; a proof found later counts at once',
        async () => {
          await o.edit(WORK, j.works[1]!, { reason: 'Not wanted' });
          assert.equal(
            await refused(o.move(WORK, j.works[1]!, 'cancel')),
            'done',
          );
          assert.notEqual(await refused(o.issue(draft)), 'done');
          assert.deepEqual(await taxes(draft), [], 'a refused Issue kept tax');
          await o.billUpTo(south!, '50');
          assert.equal(await o.draftTotal(draft), '900.00');
          assert.match(await reviewed(draft), /Total CAD 1,?006\.00/u);
          proof = await proofs.enter(o.customer);
          const said = await reviewed(draft);
          assert.match(said, /Total CAD 990\.00/u);
          assert.match(said, /Tax B is not charged: “Paper 4471”\./u);
        },
      );

      await t.test(
        'issued: 900.00 and 90.00, tax B on nothing; the entry ties',
        async () => {
          const net = await o.since();
          await o.issue(draft);
          assert.equal(await o.total(draft), '990.00');
          assert.deepEqual(await taxes(draft), [
            'tax-a 900.00 0.00 90.00',
            'tax-b 0.00 400.00 0.00',
          ]);
          assert.deepEqual(await net(), {
            receivable: '990.00',
            revenue: '-900.00',
            tax_payable: '-90.00',
          });
          assert.deepEqual(await report(), [
            ['Tax A', '900.00', '0.00', '90.00'],
            ['Tax B', '0.00', '900.00', '0.00'],
          ]);
        },
      );

      await t.test(
        'the rest of a section has the tax of its own bill; the first bill cannot go before it, and nothing moves',
        async () => {
          await proofs.end(proof, '2020-01-02');
          const rest = (await o.billUpTo(north!, '100')).documentId;
          await o.issue(rest);
          assert.equal(await o.total(rest), '684.00');
          const before = await report();
          assert.deepEqual(before, [
            ['Tax A', '1500.00', '0.00', '150.00'],
            ['Tax B', '600.00', '900.00', '24.00'],
          ]);
          const books = await o.since();
          const kept = await taxes(draft);
          const said = await o.voidSaid(draft);
          assert.ok(said.includes(await o.number(rest)), said);
          assert.deepEqual(await report(), before, 'a refused Void took tax');
          assert.deepEqual(await books(), {});
          assert.deepEqual(await taxes(draft), kept);
          for (const bill of [rest, draft])
            assert.equal(await o.voidSaid(bill), 'done');
          assert.ok(
            (await report()).every(
              ([, taxed, , collected]) =>
                Number(taxed) === 0 && Number(collected) === 0,
            ),
            JSON.stringify(await report()),
          );
        },
      );

      await t.test(
        'shares are rounded bill by bill: 66.10 in two halves has 6.62 of tax A, whole 6.61',
        async () => {
          const totals = async (name: string, steps: readonly string[]) => {
            const { sections } = await job(name, [['All', '66.1', 'Place 2']]);
            const made: string[] = [];
            for (const upTo of steps) {
              const bill = (await o.billUpTo(sections[0]!, upTo)).documentId;
              await o.issue(bill);
              made.push(await o.total(bill));
            }
            return made;
          };
          assert.deepEqual(await totals('Whole', ['100']), ['72.71']);
          assert.deepEqual(await totals('Halves', ['50', '100']), [
            '36.36',
            '36.36',
          ]);
        },
      );
    }),
);
