import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { COMPANY } from '../agent/agent-world.js';
import { type BillingDraftsWorld, outcome } from './billing-drafts-world.js';
import { note, line } from './open-item-fixture.js';
const GST = 'ca.gst',
  PST = 'ca-bc.pst';
const role = (name: string) => 'northstar.ledger:role.' + name;
export async function prepareTaxCatalog(w: BillingDraftsWorld) {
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
  const version = async (
    code: string,
    effectiveFrom: string,
    components: readonly ReturnType<typeof component>[],
  ) => {
    await w.pool.query('SELECT north_star_internal.tax_put_code($1,$2,$3,$4)', [
      w.tenant,
      w.environment,
      JSON.stringify({
        code,
        label: `${code} (fixture)`,
        active: true,
        version: { effectiveFrom, components },
      }),
      await receipt('putCode'),
    ]);
  };
  for (const [code, components] of [
    ['TEST-GST-PST', [component(GST, 'ca', '5'), component(PST, 'ca-bc', '7')]],
    [
      'TEST-GST-PST-ALIAS',
      [component(GST, 'ca', '5'), component(PST, 'ca-bc', '7')],
    ],
    ['TEST-GST', [component(GST, 'ca', '5')]],
    ['TEST-ZERO', []],
  ] as const)
    await version(code, '2020-01-01', components);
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
  return { version };
}
export function issueDraftFixture(w: BillingDraftsWorld) {
  const { pool, world } = w;
  const manual = async (
    code = 'TEST-GST-PST',
    exemptComponent?: string,
    company: string = COMPANY,
  ) => {
    const s = await w.service('Rent');
    const id = randomUUID();
    assert.equal(
      await outcome(
        world.invoke('custom_fee_note_create', {
          recordId: id,
          legalEntityId: company,
          values: {
            [note('name')]: 'Rent',
            [note('currency')]: 'CAD',
            [note('document_date')]: '2025-12-31',
          },
          relations: {
            'northstar.app:relation.custom_fee_note_account': s.customer,
          },
        }),
      ),
      'succeeded',
    );
    assert.equal(
      await outcome(
        world.invoke('custom_fee_note_lines_create', {
          recordId: randomUUID(),
          legalEntityId: company,
          values: {
            [line('line_number')]: '1',
            [line('item')]: role('revenue'),
            [line('amount')]: '210',
            [line('tax_code')]: code,
            ...(exemptComponent && {
              [line('exempt_components')]: exemptComponent,
              [line('exemption_reason')]: 'Exempt rental',
            }),
          },
          relations: {
            'northstar.app:relation.custom_fee_note_lines_parent': id,
          },
        }),
      ),
      'succeeded',
    );
    return id;
  };
  const legs = async (id: string, reason = 'openItem.issue') =>
    (
      await pool.query(
        `SELECT a.account_code,l.qualifier,l.side,l.amount::text FROM platform.ledger_entries x
      JOIN platform.ledger_lines l USING(tenant_id,environment_id,company_id,entry_id)
      JOIN platform.ledger_accounts a USING(tenant_id,environment_id,company_id,account_id)
      WHERE x.record_id=$1 AND x.reason_code=$2 ORDER BY a.account_code`,
        [id, reason],
      )
    ).rows.map((r) => [r.account_code, r.qualifier, r.side, r.amount]);
  return { manual, legs };
}
