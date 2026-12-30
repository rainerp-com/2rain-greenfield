// postgres-suite: postgres-587 (estimate 45 s)
/**
 * CURRENCY-1 on PostgreSQL: a job and a shop with a cost in dollars. A journal
 * whose lines carry marks says its rate before the yes, and the four readers
 * by mark and by company add at home, never the dollars beside the rest.
 *
 *   CAD 200.00 and USD 100.00 at 1.35 = 135.00, for one job in one shop: 335.00
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { UNIT, UNIT_LINK } from '../helpers/ledger-cost-object-fixture.js';
import { typeRate, useOtherCurrencies } from '../helpers/other-currency.js';
import {
  JOURNAL_LINE_SHOP,
  POST_JOURNAL,
  withResultMarks,
} from '../helpers/result-marks-world.js';

const DAY = '2025-03-01';

test(
  'a cost in dollars counts at home by job, by shop and in the companies together',
  { timeout: 600_000 },
  async (t) => {
    await withResultMarks('currency-marks', 'bill', async (w) => {
      const owner = await w.company();
      await w.pool.query(
        "INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),'2500','northstar.ledger:role.loan',true,'Loan')",
        [...w.scope, owner],
      );
      await useOtherCurrencies(w.pool, owner, { USD: [[DAY, '1.35']] });
      const North = await w.shop(owner, 'North');
      const J = await w.job(owner, 'Repair 17');
      const cost = (currency: string, amount: string) =>
        w.journal(
          owner,
          [
            [
              '6000',
              'debit',
              amount,
              { [UNIT_LINK]: J, [JOURNAL_LINE_SHOP]: North },
            ],
            ['2500', 'credit', amount],
          ],
          {},
          { currency },
        );

      await t.test('the journal says it, and keeps to it', async () => {
        const home = await (await cost('CAD', '200')).post();
        assert.equal(home.summary, `Post manual journal dated ${DAY}`);
        // Handed to the books past its page, a journal in their own money is told of no rate:
        // it is refused as it always was.
        for (const [currency, why] of [
          ['CAD', /previewChanged/u],
          ['USD', /currencyNeedsReview: USD/u],
        ] as const) {
          const plain = await cost(currency, '3');
          const [key, request] = [randomUUID(), randomUUID()];
          const input = JSON.stringify({
            recordId: plain.recordId,
            expectedRevision: 2,
          });
          await assert.rejects(
            w.trusted([
              [
                "SELECT set_config('north_star.principal_id',$1,true),set_config('north_star.creation_action',$2,true),set_config('north_star.request_id',$3,true)",
                [w.principal, POST_JOURNAL, request],
              ],
              [
                `SELECT platform.ledger_attest_approval($1,'northstar.ledger:capability.general_ledger',p.tenant_id,p.environment_id,$2,$2,p.release_id,p.fence,$3,$4,$5,'UI')
                   FROM platform.active_release_pointers p WHERE p.tenant_id=north_star_internal.trusted_tenant_id()`,
                [key, w.principal, POST_JOURNAL, request, input],
              ],
              [
                `SELECT platform.ledger_apply_document_post($1,p.release_id,p.fence,$2,$3,'UI','northstar.current-policy/'||coalesce((SELECT policy_version::text
                    FROM platform.current_policy_epochs e WHERE (e.tenant_id,e.environment_id)=(p.tenant_id,p.environment_id)),'0'),$4)
                   FROM platform.active_release_pointers p WHERE p.tenant_id=north_star_internal.trusted_tenant_id()`,
                [key, POST_JOURNAL, request, input],
              ],
            ]),
            why,
            'a journal in the money of the books was told of a rate',
          );
        }
        const dollars = await cost('USD', '100');
        const seen = await dollars.review();
        assert.equal(
          seen.summary,
          `Post manual journal dated ${DAY}. USD 100.00 at 1.35 of ${DAY}: CAD 135.00.`,
        );
        const retype = async (rate: string) => {
          const client = await w.pool.connect();
          try {
            await client.query('BEGIN');
            await client.query(
              "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
              w.scope,
            );
            await typeRate(client, owner, 'USD', DAY, rate);
            await client.query('COMMIT');
          } finally {
            client.release();
          }
        };
        // The yes is given to what was read; then somebody corrects the rate.
        await w.app.entry.run(
          { headers: { cookie: 'northstar-demo-actor=manager' } },
          async (view) => {
            const { grant, review } =
              await w.app.operationGateway.prepareIssueConfirmation(
                view,
                POST_JOURNAL,
                dollars.recordId,
                owner,
              );
            await retype('1.3');
            await assert.rejects(
              w.app.operationGateway.invoke(
                view,
                {
                  schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                  operationId: POST_JOURNAL,
                  input: review.input,
                  idempotencyKey: randomUUID(),
                  confirmationGrant: grant,
                },
                w.app.operationMediation.issueInvocation(view, 'UI'),
              ),
              /previewChanged/u,
              'posted at a rate nobody was shown',
            );
          },
        );
        await retype('1.35');
        await dollars.post();
      });

      /** One answer of the books, as this person reads it. */
      const read = async (sql: string, ...values: readonly unknown[]) => {
        const [row] = await w.trusted<{ told: unknown }>([
          [
            "SELECT set_config('north_star.principal_id',$1,true)",
            [w.principal],
          ],
          [
            `WITH p AS (SELECT p.release_id AS r, p.fence AS f, 'northstar.current-policy/'||coalesce(
               (SELECT policy_version::text FROM platform.current_policy_epochs e WHERE (e.tenant_id,e.environment_id)=(p.tenant_id,p.environment_id)),'0') AS v
               FROM platform.active_release_pointers p WHERE p.tenant_id=north_star_internal.trusted_tenant_id()) ${sql}`,
            values,
          ],
        ]);
        return row!.told;
      };

      await t.test('results by shop', async () => {
        const told = JSON.stringify(
          await read(
            "SELECT platform.ledger_result_page($1,r,f,v,'shop','2025-12-31','2025-01-01',NULL) AS told FROM p",
            owner,
          ),
        );
        assert.match(told, /"whole": ?"33500"/u, told);
        assert.doesNotMatch(told, /30000|USD/u, told);
      });
      await t.test('the record of the job', async () => {
        const told = (await read(
          `SELECT north_star_internal.ledger_record_pl(r,$1,$2,$3,(SELECT d#>>'{read,queryId}' FROM jsonb_array_elements(
             north_star_internal.ledger_release_projection(r,'northstar.compiler:projection-family.query-catalog')#>'{ledgerCostObjects,types}') d
             WHERE d->>'entityId'=$2)) AS told FROM p`,
          owner,
          UNIT,
          J,
        )) as { totals: readonly { currency: string; cost: string }[] };
        assert.deepEqual(
          told.totals.map(({ currency, cost: sum }) => [currency, sum]),
          [['CAD', '335.00']],
          JSON.stringify(told),
        );
      });
      await t.test('profit by job', async () => {
        const told = JSON.stringify(
          await read(
            'SELECT platform.ledger_read_cost_object_pl($1,$2,$2) AS told FROM p',
            owner,
            DAY,
          ),
        );
        assert.match(told, /"expenseMinor": ?"33500"/u, told);
        assert.doesNotMatch(told, /30000|USD/u, told);
      });
      await t.test('the companies together', async () => {
        assert.deepEqual(
          await read(
            `SELECT (SELECT jsonb_object_agg(b.account_code,b.debit-b.credit) FROM platform.ledger_read_consolidated_trial_balance(
               ARRAY[$1::uuid],'CAD','2025-12-01',r,f,v) b WHERE b.account_code IS NOT NULL) AS told FROM p`,
            owner,
          ),
          { '2500': -33_500, '6000': 33_500 },
        );
      });
    });
  },
);
