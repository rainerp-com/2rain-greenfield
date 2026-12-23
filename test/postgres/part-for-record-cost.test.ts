// postgres-suite: postgres-264 (estimate 130 s)
/**
 * PART-FOR-JOB-1 on PostgreSQL: the cost of what is bought for a record
 * reaches it once. By hand:
 *
 * | step                                 | stock | not billed | job cost |
 * | 2 to the shelf at 10.00              | 20.00 |      20.00 |     0.00 |
 * | 2 for the job at 16.00               | 52.00 |      52.00 |     0.00 |
 * | the job takes 2 at the average 13.00 | 26.00 |      52.00 |    26.00 |
 * | the supplier bills the 2 at 16.00    | 26.00 |      20.00 |    26.00 |
 * | an outside repair of 45.00 is billed | 26.00 |      20.00 |    71.00 |
 *
 * The purchase and its bill never reach the job beside the take.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { openItemLineSetDigest } from '../../packages/canonical-model/src/index.js';
import { deriveLineStockIds } from '../../packages/customization/src/index.js';
import {
  draftReceiptPayable,
  openDocument,
} from '../../packages/customization/src/linked-document-draft.js';
import { COMPANY } from '../agent/agent-world.js';
import { previewPosting } from '../helpers/billing-drafts-world.js';
import { enrolBuilderBooks } from '../helpers/builder-stock-books.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  ARRIVAL,
  changed,
  companyDay,
  entity,
  JOB,
  ns,
  partForRecordWorld,
  relation,
  withOrderingFor,
  type Json,
} from '../helpers/part-for-record-world.js';

const BILL = 'custom_supplier_bill';
const OUTSIDE = 'custom_outside_bill';

/** The bill for an arrival, and one for work done outside, per job. */
function withBills(): Json {
  const billed = draftReceiptPayable(withOrderingFor(), 'Supplier bill', {
    target: entity(`${ARRIVAL}_lines`),
    account: entity('party'),
    product: entity('item'),
    prefix: 'SB',
  });
  assert.ok(billed, 'the bill of an arrival is not offered');
  const base = changed(withOrderingFor(), billed);
  const patches = openDocument(
    entity(OUTSIDE),
    'Outside bill',
    entity('party'),
    'OB',
    'debit',
    'payable',
  ) as Json[];
  const posting = patches.pop()!;
  return changed(base, {
    kind: 'changeSet',
    patches: [
      ...patches,
      {
        kind: 'addLink',
        entity: entity(`${OUTSIDE}_lines`),
        label: 'Job',
        target: entity(JOB),
      },
      { ...posting, costObjectLink: relation(`${OUTSIDE}_lines_job`) },
    ],
  });
}

test(
  'PART-FOR-JOB-1: what is bought for a record costs it once',
  { timeout: 900_000 },
  async () => {
    const authored = withBills();
    await withEphemeralPostgres(
      'part-for-record-cost',
      async ({ connection, pool }) => {
        const w = await partForRecordWorld(
          authored,
          'part-for-record-cost',
          connection,
          pool,
        );
        try {
          const books = await enrolBuilderBooks(
            pool,
            [...w.scope],
            false,
            'receive',
          );
          for (const [code, role] of [
            ['2000', 'payable'],
            ['6000', 'expense'],
          ])
            await pool.query(
              'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$4)',
              [...w.scope, code, 'northstar.ledger:role.' + role],
            );
          const stock = deriveLineStockIds(entity(`${JOB}_lines`));
          await books.enable(`${ns}operation.${ARRIVAL}_action_receive_stock`);
          await books.enable(stock.issueOperationId);
          /** What each account holds, debit less credit. */
          const ledger = async () =>
            Object.fromEntries(
              (
                await pool.query<{ code: string; net: string }>(
                  `SELECT a.account_code AS code,
                          (sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)/100.0)::numeric(12,2)::text AS net
                     FROM platform.ledger_lines l
                     JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
                    WHERE (l.tenant_id,l.environment_id,l.company_id)=($1,$2,$3)
                    GROUP BY 1 ORDER BY 1`,
                  w.scope,
                )
              ).rows.map((r) => [r.code, r.net]),
            );

          const part = await w.item('PART');
          const job = await w.job('Job 1', [[part, '2']]);
          const jobCost = async () => {
            const pl = (await w.world.read(JOB, job.recordId))
              .costObjectProfitAndLoss as Json | undefined;
            assert.equal(pl?.status, 'available', JSON.stringify(pl));
            return ((pl.totals as Json[])[0]?.cost as string) ?? '0.00';
          };
          const shelf = await w.order('Shelf', [{ item: part, quantity: '2' }]);
          await w.receive(
            await w.arrival('Shelf truck', shelf.recordId, [
              {
                item: part,
                quantity: '2',
                origin: shelf.lines[0]!,
                cost: '10',
              },
            ]),
          );
          assert.deepEqual(await ledger(), { 1200: '20.00', 2100: '-20.00' });
          const order = await w.order('Order 1', [
            { item: part, quantity: '2', for: job.lines[0]! },
          ]);
          const truck = await w.arrival('Truck 1', order.recordId, [
            { item: part, quantity: '2', origin: order.lines[0]!, cost: '16' },
          ]);
          await w.receive(truck);
          assert.equal(await w.heldFor(job.lines[0]!), 2);
          assert.equal(await jobCost(), '0.00', 'the purchase cost the job');

          await w.confirmTake(await w.takeSlip(job.recordId));
          const taken = {
            1200: '26.00',
            2100: '-52.00',
            5000: '26.00',
          };
          assert.deepEqual(await ledger(), taken);
          assert.equal(await jobCost(), '26.00');

          /** Issue one bill of one line, as its page does. */
          const issue = async (
            type: string,
            values: Json,
            links: Record<string, string>,
            total: string,
          ) => {
            const { recordId } = await w.world.create(
              type,
              { name: 'Bill', currency: 'CAD', document_date: companyDay() },
              { supplier: w.supplier },
            );
            const line = await w.world.create(
              `${type}_lines`,
              { line_number: '1', amount: total, ...values },
              { parent: recordId, ...links },
            );
            const operation = `${type}_action_issue`;
            const { postingDigest } = await previewPosting(
              pool,
              w.world,
              operation,
              recordId,
            );
            w.succeeded(
              await w.world.invoke(operation, {
                recordId,
                expectedRevision: (await w.world.read(type, recordId)).revision,
                arguments: {
                  total,
                  postingDigest,
                  lineSetDigest: openItemLineSetDigest([
                    { recordId: line.recordId, revision: line.revision },
                  ]),
                },
              }),
            );
          };
          const arrived = (
            await w.world.list(`${ns}query.${ARRIVAL}_lines_list`, {
              parentScope: {
                recordId: truck,
                relationId: relation(`${ARRIVAL}_lines_parent`),
              },
            })
          )[0]!.recordId;
          await issue(
            BILL,
            { description: 'Parts', billed: '2', price: '16', unit: 'EA' },
            {
              request: order.lines[0]!,
              delivery: arrived,
              product: part,
            },
            '32',
          );
          assert.deepEqual(await ledger(), {
            ...taken,
            2000: '-32.00',
            2100: '-20.00',
          });
          assert.equal(
            await jobCost(),
            '26.00',
            'the bill for the part cost the job a second time',
          );

          // Never in stock: work done outside, billed with the job named.
          await issue(
            OUTSIDE,
            { item: 'Outside repair' },
            { job: job.recordId },
            '45',
          );
          assert.deepEqual(await ledger(), {
            ...taken,
            2000: '-77.00',
            2100: '-20.00',
            6000: '45.00',
          });
          assert.equal(
            await jobCost(),
            '71.00',
            'the outside repair does not cost the job exactly once',
          );
        } finally {
          await w.runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
