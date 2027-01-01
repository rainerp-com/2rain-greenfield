// postgres-suite: postgres-827 (estimate 150 s)
/**
 * BATCH-288: the three pieces about cost, and the income when paid of batch 287,
 * in ONE company of its own types. Worked out by hand; tax A is 5 % and claimed
 * back, of tax H (7 %) half is claimed, all invented.
 *
 * | step                                          | stock   | being built | tax claimed | owed    |
 * | the bill first: 10 at 12.00, 4.20 not claimed |  124.20 |             |       10.20 | -134.40 |
 * | 8 go into two frames, 2 hours at 40.00 wait   |   24.84 |      179.36 |             |         |
 * | both frames are finished, 89.68 each          |  204.20 |        0.00 |             |         |
 * | one is sold for 200.00                        |  114.52 |             |             |         |
 * | one of the 10 goes back, 12.00 is credited    |  102.10 |             |        9.18 | -120.96 |
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  CREDIT_USE,
  MONEY_IN,
  MONEY_USE,
  PAID_OUT,
  PAID_USE,
  togetherDesign,
} from '../helpers/batch-288-design.js';
import { D, id, R } from '../helpers/bill-first-design.js';
import { countOwn } from '../helpers/count-own-world.js';
import {
  companyDay,
  LINES,
  madeCostWorld,
  type MadeCostWorld,
} from '../helpers/made-cost-world.js';
import { JOB_INVOICE, OUTSIDE } from '../helpers/part-for-record-bills.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { instantOf } from '../helpers/supplier-credit-world.js';
import {
  supplierTaxes,
  TAX_A,
  TAX_B,
  TAX_H,
} from '../helpers/supplier-tax-world.js';
import {
  steps,
  sums,
  whenPaid,
  type Goods,
  type WhenPaidOn,
} from '../helpers/when-paid-world.js';

const operation = (local: string) => id('operation', local);
/** Asked each time: a run may go on past the company's midnight. */
const today = () => companyDay();
/** Every account a figure stands on, in the order of the table below. */
const STAND = {
  bank: '1010',
  notDeposited: '1050',
  customers: '1100',
  taxA: '1190',
  taxH: '1191',
  stock: '1200',
  built: '1410',
  owed: '2000',
  notBilled: '2100',
  sales: '4000',
  sold: '5000',
  difference: '5100',
  outside: '6000',
  wages: '6100',
  lost: '5200',
} as const;

test(
  'BATCH-288: the bill first, tax not claimed, goods made with hours, sold, sent back, and paid',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'batch-288-one-company',
      async ({ connection, pool }) => {
        const w: MadeCostWorld = await madeCostWorld(
          'batch-288',
          connection,
          pool,
          togetherDesign(),
        );
        try {
          await w.account('1010', 'cash', 'Bank');
          await w.account('1050', 'undeposited_funds', 'Not deposited yet');
          await w.account('5100', 'purchase_price_variance', 'Difference');
          const receive = operation(`${D.arrival}_action_receive_stock`);
          const sendBack = operation(`${D.sent}_action_move_goods`);
          await w.stockBooks.enable(receive);
          await w.stockBooks.enable(sendBack);
          const taxes = await supplierTaxes(pool, w.scope as never);
          await taxes.account('1190', [TAX_A]);
          await taxes.account('1191', [TAX_H]);
          const rates = { [TAX_A]: '5', [TAX_B]: '7', [TAX_H]: '7' };
          await taxes.code('A-AND-HALF', [TAX_A, TAX_H], undefined, rates);
          await taxes.code('JUST-B', [TAX_B], undefined, rates);
          await taxes.code('FIVE-NOT', [TAX_B], undefined, { [TAX_B]: '5' });

          /** What stands on each account now, those with nothing left out. */
          const stand = async () => {
            const all = await w.books(...Object.values(STAND));
            return Object.fromEntries(
              Object.keys(STAND)
                .map((name, at) => [name, all[at]!] as const)
                .filter(([, amount]) => Number(amount) !== 0),
            );
          };
          const quiet = async (now: Record<string, string>) => {
            assert.deepEqual(await stand(), now);
            await w.nothingApart();
          };
          const made = async (
            type: string,
            values: Record<string, unknown>,
            links: Record<string, string>,
          ) =>
            (await w.world.create(type, values as never, links as never))
              .recordId;
          const paper = async (item: string, code: string) => {
            const record = await made(
              R.paper,
              {
                name: 'Paper',
                currency: 'CAD',
                number: `P-${randomUUID()}`,
                dated: companyDay(-1),
                came_on: companyDay(-2),
              },
              { location: w.main, supplier: w.supplier },
            );
            await made(
              `${R.paper}_lines`,
              {
                line_number: '1',
                description: 'Filters',
                quantity: '10',
                unit: 'EA',
                unit_price: '12',
                amount: '120',
                tax_code: code,
              },
              { parent: record, product: item, place: w.main },
            );
            return record;
          };
          /** The review of an action, its list and all, and the one yes. */
          const press = async (
            type: string,
            record: string,
            action: string,
          ) => {
            const op = operation(`${type}_action_${action}`);
            const { entry, operationGateway, operationMediation } = w.runtime;
            const seen = await entry.run(w.manager, (view) =>
              operationGateway.prepareMoveReview(
                view,
                operationMediation.issueInvocation(view, 'UI'),
                op,
                record,
                COMPANY,
              ),
            );
            const done = await entry.run(w.manager, (view) =>
              operationGateway.invoke(
                view,
                {
                  schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                  operationId: op,
                  input: seen.input ?? null,
                  confirmationGrant: seen.grant ?? null,
                  idempotencyKey: randomUUID(),
                },
                operationMediation.issueInvocation(view, 'UI'),
              ),
            );
            assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
          };
          const newest = async (type: string) =>
            (
              await pool.query<{ id: string }>(
                `SELECT record_id::text AS id FROM ${w.table(id('entity', type)).name} ORDER BY age(xmin) LIMIT 1`,
              )
            ).rows[0]!.id;
          /** Money, or a credit, used on a paper that is owed. */
          const uses = async (
            type: string,
            of: string,
            by: string,
            target: string,
            amount: string,
          ) =>
            w.succeeded(
              await w.press(operation(`${type}_create`), {
                recordId: by,
                expectedRevision: (await w.world.read(of, by)).revision,
                arguments: {
                  lines: [{ applicationId: randomUUID(), target, amount }],
                },
              } as never),
            );
          const paid = async (
            type: string,
            use: string,
            party: Record<string, string>,
            target: string,
            amount: string,
          ) => {
            const money = await made(
              type,
              {
                name: 'Money',
                currency: 'CAD',
                document_date: today(),
                amount,
              },
              party,
            );
            await w.posted(operation(`${type}_action_issue`), money);
            await uses(use, type, money, target, amount);
          };

          const [filter, frame] = [
            await w.item('FILTER'),
            await w.item('FRAME'),
          ];
          let bill = '';
          let arrival = '';
          await t.test(
            'the bill comes before the goods, a part of its tax is not claimed',
            async () => {
              const first = await paper(filter, 'A-AND-HALF');
              await w.move(R.paper, first, 'check');
              assert.deepEqual(await stand(), {}, 'a paper alone books');
              // One press, one yes: the goods of the day they came, and the bill.
              await press(R.paper, first, 'book_it');
              [arrival, bill] = [await newest(D.arrival), await newest(D.bill)];
              assert.deepEqual(await w.held(filter), ['10', '124.20']);
              await quiet({
                taxA: '6.00',
                taxH: '4.20',
                stock: '124.20',
                owed: '-134.40',
              });
            },
          );

          await t.test(
            'two frames of them and two hours stand at 179.36',
            async () => {
              const { recordId: job } = await w.making('Frames', frame, '2', [
                [filter, '8'],
              ]);
              await w.choose(job, [
                { line: 'parts', waits: true },
                { line: LINES.hours, account: '6100', waits: true },
              ]);
              await w.rate('40', { work: 'welding' });
              await w.take(job);
              await w.clocked(job, 120, { work: 'welding' });
              // The wage is paid: 80.00, on the account the hours leave.
              await w.scoped(async (db, release) =>
                db.query(
                  `SELECT north_star_internal.ledger_write_entry($1,$2,'manual',$3,'CAD',$4,$5,NULL)`,
                  [
                    release,
                    COMPANY,
                    JSON.stringify({ civil: today() }),
                    JSON.stringify([
                      {
                        accountId: w.accounts.get('6100'),
                        side: 'D',
                        amount: 8000,
                      },
                      {
                        accountId: w.accounts.get('1010'),
                        side: 'C',
                        amount: 8000,
                      },
                    ]),
                    JSON.stringify({
                      operationReceiptId: randomUUID(),
                      entryOrdinal: 1,
                    }),
                  ],
                ),
              );
              await w.put(job);
              const waits = {
                bank: '-80.00',
                taxA: '6.00',
                taxH: '4.20',
                stock: '24.84',
                built: '179.36',
                owed: '-134.40',
              };
              await quiet(waits);
              await w.finish(job, frame, '2');
              assert.deepEqual(await w.held(frame), ['2', '179.36']);
              const { built, ...rest } = waits;
              assert.ok(built);
              await quiet({ ...rest, stock: '204.20' });
            },
          );

          await t.test('one is sold, and one filter goes back', async () => {
            const sale = await w.job('Sale', [[frame, '1']]);
            await w.confirmTake(await w.takeSlip(sale.recordId));
            const invoice = await w.drafted(
              JOB_INVOICE,
              { item: 'Frame' },
              { job: sale.recordId },
              '200',
            );
            await w.posted(operation(`${JOB_INVOICE}_action_issue`), invoice);
            const back = await made(
              D.sent,
              { name: 'Back', sent_back_at: instantOf(new Date()) },
              { arrival },
            );
            const line = await made(
              `${D.sent}_lines`,
              {
                line_number: '1',
                description: 'Broken',
                quantity: '1',
                unit: 'EA',
              },
              {
                parent: back,
                arrival_line: (await w.linesOf(D.arrival, arrival))[0]!,
              },
            );
            await w.move(D.sent, back, 'mark_ready');
            await w.posted(sendBack, back);
            assert.deepEqual(await w.held(filter), ['1', '12.42']);
            const credit = await made(
              D.credit,
              { name: 'Credit', currency: 'CAD', document_date: today() },
              { supplier: w.supplier, goods_sent_back: back },
            );
            await made(
              `${D.credit}_lines`,
              { line_number: '1', quantity: '1', amount: '12' },
              { parent: credit, line_sent_back: line },
            );
            await w.posted(operation(`${D.credit}_action_issue`), credit);
            await uses(CREDIT_USE, D.credit, credit, bill, '13.44');
            await quiet({
              bank: '-80.00',
              customers: '200.00',
              taxA: '5.40',
              taxH: '3.78',
              stock: '102.10',
              owed: '-120.96',
              sales: '-200.00',
              sold: '89.68',
            });
            await paid(
              MONEY_IN,
              MONEY_USE,
              { customer: w.customer },
              invoice,
              '200',
            );
            await paid(
              PAID_OUT,
              PAID_USE,
              { supplier: w.supplier },
              bill,
              '120.96',
            );
            await quiet({
              bank: '-200.96',
              notDeposited: '200.00',
              taxA: '5.40',
              taxH: '3.78',
              stock: '102.10',
              sales: '-200.00',
              sold: '89.68',
            });
          });

          await t.test(
            'income and costs when paid agree with that, to the cent',
            async () => {
              const [tenantId, environmentId, principalId, releaseId] =
                await w.runtime.entry.run(w.manager, (view) =>
                  Promise.resolve([
                    view.tenantId as string,
                    view.environmentId as string,
                    view.principalId as string,
                    view.release.releaseId as string,
                  ]),
                );
              const on: WhenPaidOn = {
                pool,
                tenantId: tenantId!,
                environmentId: environmentId!,
                principalId: principalId!,
                releaseId: releaseId!,
                company: COMPANY,
                accounts: w.accounts,
                table: () => assert.fail('nothing is written here'),
              };
              const told = async (goods: Goods) => {
                const days = [companyDay(-40), today()] as const;
                return {
                  rows: sums(
                    await whenPaid(on, goods, ...days),
                    ({ what, account }) => `${what} ${account ?? '-'}`,
                  ),
                  profit: sums(await whenPaid(on, goods, ...days), (row) =>
                    row.counts === 'yes' ? 'yes' : 'no',
                  ).yes,
                  why: sums(
                    await steps(on, goods, ...days),
                    ({ reason }) => reason,
                  ),
                };
              };
              const bought = [`${STAND.notBilled}`, `${STAND.stock}`] as const;
              const always = {
                'cost 6100': -8000,
                'income 4000': 20000,
                'tax 1190': -540,
                'tax 1191': -378,
              };
              // When goods count once they are paid for: 200.00 less the wage
              // and less 111.78 of goods; the hours that waited count once.
              const first = await told('paid');
              assert.deepEqual(first.rows, {
                ...always,
                [`goods ${bought[0]}`]: -10758,
                [`goods ${bought[1]}`]: -420,
              });
              assert.equal(first.profit, 822);
              // When they count once sold: the profit of the books, 110.32.
              const second = await told('sold');
              assert.deepEqual(second.rows, {
                ...always,
                'goods 5000': -8968,
                'moved 6100': 8000,
                [`stock ${bought[0]}`]: -10758,
                [`stock ${bought[1]}`]: -420,
              });
              assert.equal(second.profit, 11032);
              for (const { why, profit } of [first, second]) {
                assert.equal(why.books, 11032);
                for (const left of ['not_explained', 'tie_money', 'tie_owed'])
                  assert.equal(why[left], undefined, JSON.stringify(why));
                assert.equal(
                  Object.values(why).reduce((a, b) => a + b, 0),
                  profit,
                );
              }
            },
          );

          /** The difference on some accounts while something is done. */
          const changes = async (run: () => Promise<unknown>) => {
            const cents = async () =>
              Object.fromEntries(
                Object.entries(await stand()).map(([name, amount]) => [
                  name,
                  Math.round(Number(amount) * 100),
                ]),
              );
            const before = await cents();
            await run();
            const after = await cents();
            return Object.fromEntries(
              Object.keys(STAND)
                .map(
                  (name) =>
                    [name, (after[name] ?? 0) - (before[name] ?? 0)] as const,
                )
                .filter(([, amount]) => amount !== 0),
            );
          };

          await t.test(
            'tax not claimed on a job’s own bill waits with it: 172.50, into goods, out and back',
            async () => {
              const part = await w.item('BOLT');
              await w.shelf([[part, '10', '12']]);
              const gate = await w.item('GATE');
              const { recordId: job } = await w.making(
                'Taxed work',
                gate,
                '1',
                [[part, '10']],
              );
              await w.take(job);
              await w.posted(
                operation(`${OUTSIDE}_action_issue`),
                await w.drafted(
                  OUTSIDE,
                  { item: 'Zinc', tax_code: 'FIVE-NOT' },
                  { job },
                  '50',
                ),
              );
              assert.deepEqual(await changes(() => w.put(job)), {
                built: 17250,
                sold: -12000,
                outside: -5250,
              });
              let finish = '';
              assert.deepEqual(
                await changes(async () => {
                  ({ id: finish } = await w.finish(job, gate, '1'));
                }),
                { stock: 17250, built: -17250 },
              );
              assert.deepEqual(
                await changes(async () => {
                  await w.takeOut(await w.undone(finish, '1'));
                }),
                { stock: -17250, built: 17250 },
              );
              assert.deepEqual(await changes(() => w.back(job)), {
                built: -17250,
                sold: 12000,
                outside: 5250,
              });
              await w.nothingApart();
            },
          );

          await t.test(
            'goods a job took before their bill: their part of the tax comes with the next press',
            async () => {
              const part = await w.item('PLATE');
              const { recordId: arrived } = await w.world.create(
                D.arrival,
                {
                  name: 'Plates',
                  currency: 'CAD',
                  received_at: w.now(86_400_000),
                },
                {
                  location: w.main,
                  supplier: w.supplier,
                  paper: await paper(part, 'JUST-B'),
                },
              );
              const line = await made(
                `${D.arrival}_lines`,
                {
                  line_number: '1',
                  description: 'Plates',
                  received: '10',
                  unit: 'EA',
                  unit_cost: '12',
                  amount: '120',
                  tax_code: 'JUST-B',
                },
                { parent: arrived, product: part, stock_location: w.main },
              );
              await w.move(D.arrival, arrived, 'mark_ready');
              await w.posted(receive, arrived);
              const { recordId: job } = await w.making(
                'Before the bill',
                await w.item('DOOR'),
                '1',
                [[part, '4']],
              );
              await w.take(job);
              assert.deepEqual(await changes(() => w.put(job)), {
                built: 4800,
                sold: -4800,
              });
              const late = await made(
                D.bill,
                { name: 'Late', currency: 'CAD', document_date: today() },
                { supplier: w.supplier },
              );
              await made(
                `${D.bill}_lines`,
                {
                  line_number: '1',
                  billed: '10',
                  unit: 'EA',
                  price: '12',
                  amount: '120',
                  tax_code: 'JUST-B',
                },
                { parent: late, delivery: line, product: part },
              );
              assert.deepEqual(
                await changes(() =>
                  w.posted(operation(`${D.bill}_action_issue`), late),
                ),
                { stock: 504, owed: -12840, notBilled: 12000, sold: 336 },
              );
              assert.deepEqual(await changes(() => w.put(job)), {
                built: 336,
                sold: -336,
              });
              await w.nothingApart();
            },
          );

          await t.test(
            'two counts miss the same frame and filter: 102.10 is lost once',
            async () => {
              const { o } = await countOwn(w, pool);
              const { monday, tuesday } = await o.pair([
                { item: frame, physical: '0' },
                { item: filter, physical: '0' },
              ]);
              assert.deepEqual(
                await changes(async () =>
                  assert.equal((await o.outcome(tuesday)).code, 'posted'),
                ),
                // A frame with its hours and its part of the tax, 89.68, and a
                // filter with its part of the tax, 12.42.
                { stock: -10210, lost: 10210 },
              );
              assert.deepEqual(
                await changes(async () =>
                  assert.equal(
                    (await o.outcome(monday)).code,
                    'INVENTORY_COUNTED_LATER',
                  ),
                ),
                {},
              );
              assert.deepEqual(await w.held(frame), ['0', '0.00']);
              await w.nothingApart();
            },
          );
        } finally {
          await w.runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
