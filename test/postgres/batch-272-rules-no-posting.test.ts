// postgres-suite: postgres-209 (estimate 60 s)
/**
 * BATCH-272: a type that is issued and never posts, whose lines take their code
 * from the company's rules (SALES-TAX-T4A), for a customer with a proof (T5).
 * The program works out the reviewed total here, so the proof must be looked
 * for under the code the rule answered: else 112.00 is reviewed, and refused at
 * every yes. Invented: 5 % and 7 %, a proof for the 7 %.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { openItemLineSetDigest } from '../../packages/canonical-model/src/index.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  outcome,
  withBillingDraftsWorld,
} from '../helpers/billing-drafts-world.js';
import { prepareTaxCatalog } from '../helpers/issue-draft-fixture.js';
import { line, note } from '../helpers/open-item-fixture.js';

const NS = 'northstar.app:';
const ISSUE = 'custom_fee_note_action_issue';

test(
  'BATCH-272: rule and proof on a type without posting',
  { timeout: 900_000 },
  async (t) => {
    await withBillingDraftsWorld(
      'batch-272-no-posting',
      { tax: 'receivable', taxRules: true },
      { daily: '30' },
      async (w) => {
        await prepareTaxCatalog(w);
        const { pool, world } = w;
        const scope = [w.tenant, w.environment];
        const receipt = async (action: string) => {
          const id = randomUUID();
          await pool.query(
            `INSERT INTO platform.tax_catalog_receipts(tenant_id,environment_id,receipt_id,principal_id,action,digest,details)
           VALUES ($1,$2,$3,$4,$5,repeat('c',64),'{}')`,
            [...scope, id, randomUUID(), action],
          );
          return id;
        };
        await pool.query(
          "INSERT INTO platform.tax_places(tenant_id,environment_id,jurisdiction_id,label) VALUES ($1,$2,'place-1','Place 1')",
          scope,
        );
        await pool.query(
          `INSERT INTO platform.tax_rules(tenant_id,environment_id,rule_id,company_id,version,kind,jurisdiction_id,effective_from,code_id,receipt_id)
         SELECT $1,$2,gen_random_uuid(),$3,1,'Rent','place-1','2020-01-01',code_id,$4 FROM platform.tax_catalog_codes
          WHERE (tenant_id,environment_id,code)=($1,$2,'TEST-GST-PST')`,
          [...scope, COMPANY, await receipt('putRule')],
        );
        const { customer } = await w.service('Rent');
        const bill = async (account: string) => {
          const id = randomUUID();
          const lineId = randomUUID();
          assert.equal(
            await outcome(
              world.invoke('custom_fee_note_create', {
                recordId: id,
                legalEntityId: COMPANY,
                values: {
                  [note('name')]: 'Rent',
                  [note('currency')]: 'CAD',
                  [note('document_date')]: '2025-12-31',
                  [note('place')]: 'Place 1',
                },
                relations: {
                  [`${NS}relation.custom_fee_note_account`]: account,
                },
              }),
            ),
            'succeeded',
          );
          assert.equal(
            await outcome(
              world.invoke('custom_fee_note_lines_create', {
                recordId: lineId,
                legalEntityId: COMPANY,
                values: {
                  [line('line_number')]: '1',
                  [line('item')]: 'Rent',
                  [line('amount')]: '100',
                  [line('kind_of_line')]: 'Rent',
                },
                relations: {
                  [`${NS}relation.custom_fee_note_lines_parent`]: id,
                },
              }),
            ),
            'succeeded',
          );
          return {
            review: () =>
              world.runtime.entry.run(
                { headers: { cookie: 'northstar-demo-actor=manager' } },
                async (view) =>
                  (
                    await world.runtime.operationGateway.prepareIssueConfirmation(
                      view,
                      `${NS}operation.${ISSUE}`,
                      id,
                      COMPANY,
                    )
                  ).review.summary,
              ),
            issue: (total: string) =>
              outcome(
                world.invoke(ISSUE, {
                  recordId: id,
                  expectedRevision: 1,
                  arguments: {
                    total,
                    lineSetDigest: openItemLineSetDigest([
                      { recordId: lineId, revision: 1 },
                    ]),
                  },
                }),
              ),
          };
        };

        await t.test('without a proof: 112.00 by the rule', async () => {
          const plain = await bill(customer);
          assert.match(await plain.review(), /^Total CAD 112\.00\./u);
          assert.equal(await plain.issue('112'), 'succeeded');
        });

        await t.test(
          'with one: the review says 105.00 and why, and exactly that is issued',
          async () => {
            await pool.query(
              `INSERT INTO platform.tax_customer_proofs(tenant_id,environment_id,proof_id,company_id,customer_entity_id,
               customer_id,component_id,proof,effective_from,receipt_id)
             VALUES ($1,$2,gen_random_uuid(),$3,$4,$5,'ca-bc.pst','Paper 31','2020-01-01',$6)`,
              [
                ...scope,
                COMPANY,
                `${NS}entity.custom_account`,
                customer,
                await receipt('putProof'),
              ],
            );
            const held = await bill(customer);
            assert.match(
              await held.review(),
              /^Total CAD 105\.00\. .*ca-bc\.pst is not charged: “Paper 31”\./u,
              'the proof was not looked for under the code of the rule',
            );
            assert.match(await held.issue('112'), /totalChanged/u);
            assert.equal(await held.issue('105'), 'succeeded');
          },
        );
      },
    );
  },
);
