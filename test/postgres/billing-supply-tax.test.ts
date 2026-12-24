// postgres-suite: postgres-185 (estimate 97 s)
/**
 * BILLING-SUPPLY-SEAM on PostgreSQL, a taxed fee note: Generate drafts each
 * component's line with its own tax code (time from the plan's literal, the
 * waiver from the billed agreement's stored code field) and issue taxes
 * each line by it. A retyped code moves the source and fences the draft; a
 * mangled stored code refuses the Generate. Each assertion message names
 * the silent harm its removal would let through (rule 8;
 * test/evidence/BILLING-SUPPLY-SEAM.expected-red.json).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { WAIVER } from '../helpers/billing-drafts-fixture.js';
import { AGREEMENT } from '../helpers/role-binding-fixture.js';
import { line, NOTE_LINES } from '../helpers/open-item-fixture.js';
import {
  CODE_FIELD,
  withBillingDraftsWorld,
} from '../helpers/billing-drafts-world.js';

const GST = 'ca.gst';
const PST = 'ca-bc.pst';

test(
  'BILLING-SUPPLY-SEAM: a taxed billing draft is issued with each component’s own tax code',
  { timeout: 1_800_000 },
  async (t) => {
    await withBillingDraftsWorld(
      'billing-supply-tax',
      {
        tax: 'receivable',
        waiver: true,
        lines: [
          { componentId: 'time', taxCode: { code: 'TEST-GST' } },
          { componentId: WAIVER, taxCode: { fieldId: CODE_FIELD } },
        ],
      },
      { daily: '30', waiver_rate: '10' },
      async (w) => {
        // The catalog and the registrations (document-tax-issue's setup).
        const receipt = async (action: string) => {
          const id = randomUUID();
          await w.pool.query(
            `INSERT INTO platform.tax_catalog_receipts(tenant_id,environment_id,receipt_id,principal_id,action,digest,details)
             VALUES ($1,$2,$3,$4,$5,repeat('c',64),'{}')`,
            [w.tenant, w.environment, id, randomUUID(), action],
          );
          return id;
        };
        const component = (
          componentId: string,
          jurisdictionId: string,
          ratePercent: string,
        ) => ({
          componentId,
          jurisdictionId,
          label: componentId,
          ratePercent,
          recoverablePercent: '0',
        });
        for (const [code, components] of [
          [
            'TEST-GST-PST',
            [component(GST, 'ca', '5'), component(PST, 'ca-bc', '7')],
          ],
          ['TEST-GST', [component(GST, 'ca', '5')]],
        ] as const)
          await w.pool.query(
            'SELECT north_star_internal.tax_put_code($1,$2,$3,$4)',
            [
              w.tenant,
              w.environment,
              JSON.stringify({
                code,
                label: `${code} (fixture)`,
                active: true,
                version: { effectiveFrom: '2020-01-01', components },
              }),
              await receipt('putCode'),
            ],
          );
        for (const jurisdiction of ['ca', 'ca-bc'])
          await w.pool.query(
            `INSERT INTO platform.tax_registrations(tenant_id,environment_id,registration_id,company_id,jurisdiction_id,
               registration_number,effective_from,receipt_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,'RT-0001','2020-01-01',$5)`,
            [
              w.tenant,
              w.environment,
              COMPANY,
              jurisdiction,
              await receipt('putRegistration'),
            ],
          );

        await t.test(
          'each component is drafted with its own code, and issue taxes it',
          async () => {
            const s = await w.service('Coded Hire', 'TEST-GST-PST');
            assert.equal(await w.generate(s.hire.recordId), 'succeeded');
            const lines = await s.lines();
            assert.deepEqual(
              lines.map((l) => [l.amount, l.code]),
              [
                ['21.00', 'TEST-GST-PST'],
                ['210.00', 'TEST-GST'],
              ],
              'each component must carry its own declared code (a waiver taxed as rent, or rent as the contract’s code)',
            );
            await w.dateNote(lines[0]!.note);
            // 210.00 at GST 5% (10.50) and 21.00 at GST+PST 12% (2.52).
            assert.equal(
              await w.issue(lines[0]!.note, '244.02'),
              'succeeded',
              'a taxed billing draft must issue at its taxed grand total (issued untaxed or at the wrong rate)',
            );
          },
        );

        await t.test(
          'a retyped code field fences the draft, and the refresh carries the new code',
          async () => {
            const s = await w.service('Retyped Hire', 'TEST-GST-PST');
            assert.equal(await w.generate(s.hire.recordId), 'succeeded');
            const [draft] = await s.lines();
            await w.dateNote(draft!.note);
            await w.updateAgreement(s.hire.recordId, {
              [CODE_FIELD]: 'TEST-GST',
            });
            assert.match(
              await w.issue(draft!.note, '244.02'),
              /openItem\.lineSourceChanged/u,
              'a line whose code source was retyped must never issue under the old code (field-form fence)',
            );
            assert.equal(await w.generate(s.hire.recordId), 'succeeded');
            const after = await s.lines();
            assert.deepEqual(
              after.map((l) => [l.note, l.amount, l.code]),
              [
                [draft!.note, '21.00', 'TEST-GST'],
                [draft!.note, '210.00', 'TEST-GST'],
              ],
              'the refresh must draft the code the billed record now stores (tax code from the wrong place)',
            );
            assert.equal(
              await w.issue(draft!.note, '242.55'),
              'succeeded',
              'the refreshed draft must issue at the new code’s total',
            );
          },
        );

        await t.test(
          'a draft line whose stored code differs from the plan is re-drafted by the next Generate',
          async () => {
            const s = await w.service('Recoded Hire', 'TEST-GST');
            assert.equal(await w.generate(s.hire.recordId), 'succeeded');
            const time = (await s.lines()).find((l) => l.amount === '210.00')!;
            // The code an earlier release supplied, without a revision bump
            // (as a release change leaves a drafted line).
            const lines = w.physical(NOTE_LINES);
            await w.pool.query(
              `UPDATE ${lines.table} SET ${lines.column(line('tax_code'))}=$4
                WHERE (tenant_id, environment_id, record_id) = ($1,$2,$3)`,
              [w.tenant, w.environment, time.lineId, 'TEST-GST-PST'],
            );
            assert.equal(await w.generate(s.hire.recordId), 'succeeded');
            const after = (await s.lines()).find((l) => l.amount === '210.00')!;
            assert.deepEqual(
              [after.note, after.code, after.lineId === time.lineId],
              [time.note, 'TEST-GST', false],
              'a line whose stored code no longer matches the plan must be re-drafted (rent taxed at a code the plan no longer supplies)',
            );
          },
        );

        await t.test(
          'FEE-28-1: a percentage without a tax code of its own is refused, never taxed as its time',
          async () => {
            const s = await w.service('Uncoded Hire', 'TEST-GST');
            const agreements = w.physical(AGREEMENT);
            await w.pool.query(
              `UPDATE ${agreements.table} SET ${agreements.column(CODE_FIELD)}=''
                WHERE (tenant_id, environment_id, record_id) = ($1,$2,$3)`,
              [w.tenant, w.environment, s.hire.recordId],
            );
            const said = await w.generate(s.hire.recordId);
            assert.deepEqual(
              await s.lines(),
              [],
              'a percentage takes the tax code of its time',
            );
            assert.match(said, /billing\.lineTaxCodeMissing/u);
          },
        );

        await t.test(
          'a stored code outside the catalog grammar refuses the Generate, nothing drafted',
          async () => {
            const s = await w.service('Lowercase Hire', 'gst');
            assert.match(
              await w.generate(s.hire.recordId),
              /openItem\.supplyTaxCodeMissing/u,
              'a mangled code must refuse loudly, never be written trimmed or upper-cased',
            );
            assert.deepEqual(
              await s.lines(),
              [],
              'a refused Generate must draft nothing',
            );
          },
        );
      },
    );
  },
);
