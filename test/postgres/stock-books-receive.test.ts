// postgres-suite: postgres-64 (estimate 120 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { provisionInventoryScope } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { COMPANY } from '../agent/agent-world.js';
import { withStockDocuments } from '../helpers/document-stock-world.js';
import { stockReceipts } from '../helpers/stock-books-fixture.js';

const ASSET = 'northstar.ledger:role.inventory_asset';
const CLEARING = 'northstar.ledger:role.accrued_liability';

test(
  'INV-BOOKS-RECEIVE: a goods receipt books its actual cost',
  { timeout: 900_000 },
  async (t) => {
    await withStockDocuments(
      false,
      async (w) => {
        const { pool, scope, runtime, manager, master } = w;
        const db = await pool.connect();
        const keys = [scope.t, scope.e];
        const accounts = new Map<string, { asset: string; clearing: string }>();
        const enrol = async (company: string) => {
          const asset = randomUUID(),
            clearing = randomUUID();
          await db.query(
            'SELECT north_star_internal.ledger_provision_company($1)',
            [company],
          );
          await db.query(
            "SELECT north_star_internal.ledger_set_books_start($1,'2020-01-01')",
            [company],
          );
          for (const [id, kind] of [
            [asset, 'inventory_asset'],
            [clearing, 'accrued_liability'],
          ] as const)
            await db.query(
              'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$3,true)',
              [
                company,
                id,
                kind + id.slice(0, 4),
                'northstar.ledger:role.' + kind,
              ],
            );
          accounts.set(company, { asset, clearing });
          await designate(company);
        };
        const designate = (company: string) =>
          db.query('SELECT north_star_internal.stock_enrol_company($1,$2,$3)', [
            company,
            accounts.get(company)!.asset,
            accounts.get(company)!.clearing,
          ]);
        const reconcile = async (company: string = COMPANY) =>
          (
            await db.query<{
              currency_code: string;
              fact_minor: string;
              asset_minor: string;
              held_minor: string;
              entitlement_minor: string;
              clearing_minor: string;
              first_movement: string | null;
              difference: string;
            }>('SELECT * FROM north_star_internal.stock_books_reconcile($1)', [
              company,
            ])
          ).rows;
        const outcome = async (receipt: string) =>
          (
            await db.query<{
              transaction_id: string;
              disposition: string;
              known_minor: string;
              entry_id: string | null;
              hold_reason: string | null;
            }>(
              `SELECT DISTINCT o.transaction_id,o.disposition,o.known_minor,o.entry_id,o.hold_reason
                 FROM platform.stock_accounting_outcomes o JOIN platform.inventory_movement_facts m
                 USING (tenant_id,environment_id,company_id,transaction_id) WHERE m.source_record_id=$1`,
              [receipt],
            )
          ).rows;
        const lines = async (entry: string) =>
          (
            await db.query(
              'SELECT line_number AS n,account_id AS account,role_id AS role,side,amount::int FROM platform.ledger_lines WHERE entry_id=$1 ORDER BY line_number',
              [entry],
            )
          ).rows;
        const movements = async (receipt: string) =>
          (
            await db.query<{
              movement_id: string;
              quantity_delta: string;
              source_line_id: string;
            }>(
              'SELECT movement_id,quantity_delta::text,source_line_id FROM platform.inventory_movement_facts WHERE source_record_id=$1 ORDER BY source_line_id',
              [receipt],
            )
          ).rows;
        try {
          await db.query(
            "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false)",
            keys,
          );
          await enrol(COMPANY);
          const { asset, clearing } = accounts.get(COMPANY)!;
          const supplier = await master('party');
          const books = stockReceipts(w, supplier);

          let first: Awaited<ReturnType<typeof books.receive>>;
          await t.test(
            'a confirmed receipt books inventory and clearing to the cent',
            async () => {
              const drafted = await books.draft(
                [
                  { quantity: '10', unitCost: '8' },
                  { quantity: '3', unitCost: '0.3333' },
                ],
                COMPANY,
              );
              const reviewed = drafted.input;
              const key = randomUUID();
              const [posted, competing] = await Promise.all([
                books.submit(reviewed, key),
                books.submit(reviewed),
              ]);
              const retried = await books.submit(reviewed, key);
              assert.equal(posted.outcome, 'succeeded', JSON.stringify(posted));
              for (const again of [competing, retried])
                assert.deepEqual(again.trust, posted.trust);
              first = { ...drafted, result: posted };
              const decided = await outcome(drafted.receipt);
              assert.equal(
                decided.length,
                1,
                'a retried receipt wrote a second outcome',
              );
              // 80.00 + 3 x 0.3333 = 80.9999, rounded once for the document: 81.00.
              assert.deepEqual(
                decided.map((o) => [o.disposition, o.known_minor]),
                [['posted', '8100']],
                'the receipt did not book its cost once per document',
              );
              const entries = await db.query(
                'SELECT entry_id FROM platform.ledger_entries WHERE record_id=$1',
                [decided[0]!.transaction_id],
              );
              assert.equal(
                entries.rowCount,
                1,
                'a retried receipt wrote a second entry',
              );
              // One Dr asset / Cr clearing pair per movement, in stored line order.
              const booked = await lines(decided[0]!.entry_id!);
              assert.deepEqual(
                booked.map((l) => [l.n, l.account, l.role, l.side]),
                [
                  [1, asset, ASSET, 'D'],
                  [2, clearing, CLEARING, 'C'],
                  [3, asset, ASSET, 'D'],
                  [4, clearing, CLEARING, 'C'],
                ],
              );
              assert.equal(booked[0].amount, booked[1].amount);
              assert.equal(booked[2].amount, booked[3].amount);
              assert.deepEqual(
                [booked[0].amount, booked[2].amount].sort((x, y) => x - y),
                [100, 8000],
              );
              assert.deepEqual(
                (
                  await db.query(
                    `SELECT m.disposition,k.minor_delta::int,k.unit_cost,k.value_delta FROM platform.inventory_movement_facts m
                       JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
                      WHERE m.source_record_id=$1 ORDER BY k.minor_delta DESC`,
                    [drafted.receipt],
                  )
                ).rows,
                [
                  {
                    disposition: 'complete',
                    minor_delta: 8000,
                    unit_cost: { n: '8', d: '1' },
                    value_delta: { n: '80', d: '1' },
                  },
                  {
                    disposition: 'complete',
                    minor_delta: 100,
                    unit_cost: { n: '3333', d: '10000' },
                    value_delta: { n: '9999', d: '10000' },
                  },
                ],
              );
              assert.deepEqual(await reconcile(), [
                {
                  currency_code: 'CAD',
                  fact_minor: '8100',
                  asset_minor: '8100',
                  held_minor: '0',
                  entitlement_minor: '8100',
                  clearing_minor: '8100',
                  first_movement: null,
                  difference: '0',
                },
              ]);
            },
          );

          await t.test(
            'unknown cost and mixed currencies refuse before anything commits',
            async () => {
              for (const receiptLines of [
                [
                  { quantity: '4', unitCost: '8' },
                  { quantity: '1', unitCost: null },
                ],
                [
                  { quantity: '1', unitCost: '8', currency: 'CAD' },
                  { quantity: '1', unitCost: '8', currency: 'USD' },
                ],
              ]) {
                const drafted = await books.draft(receiptLines, COMPANY);
                await assert.rejects(
                  books.submit(drafted.input),
                  { code: 'INVENTORY_STOCK_ACCOUNTING_REFUSED' },
                  'an unpriced receipt reached the books',
                );
                assert.deepEqual(await movements(drafted.receipt), []);
              }
            },
          );

          await t.test(
            'a closed ledger day commits stock and holds the journal with zero writer calls',
            async () => {
              await db.query(
                'UPDATE platform.ledger_companies SET closed_through=current_date+1 WHERE company_id=$1',
                [COMPANY],
              );
              const [base] = await reconcile();
              let held: Awaited<ReturnType<typeof books.receive>>;
              try {
                held = await books
                  .receive([{ quantity: '5', unitCost: '2.5' }], COMPANY)
                  .catch((error: unknown) =>
                    assert.fail(
                      'a closed ledger day refused the stock: ' + String(error),
                    ),
                  );
                assert.equal(
                  held.result.outcome,
                  'succeeded',
                  'a closed ledger day refused the stock',
                );
              } finally {
                await db.query(
                  'UPDATE platform.ledger_companies SET closed_through=NULL WHERE company_id=$1',
                  [COMPANY],
                );
              }
              const [decided] = await outcome(held.receipt);
              assert.deepEqual(
                [
                  decided!.disposition,
                  decided!.hold_reason,
                  decided!.entry_id,
                  decided!.known_minor,
                ],
                ['held', 'ledgerClosed', null, '1250'],
              );
              // One claim precedes every writer call; none means the writer never ran.
              const claims = () =>
                db
                  .query(
                    'SELECT count(*)::int AS n FROM platform.stock_books_claims WHERE transaction_id=$1',
                    [decided!.transaction_id],
                  )
                  .then((r) => r.rows[0].n as number);
              assert.equal(
                await claims(),
                0,
                'a held receipt called the writer',
              );
              assert.equal((await movements(held.receipt)).length, 1);
              const [beforeRelease] = await reconcile();
              assert.deepEqual(
                [
                  beforeRelease!.held_minor,
                  beforeRelease!.asset_minor,
                  beforeRelease!.difference,
                ],
                ['1250', base!.asset_minor, '0'],
              );
              const release = () =>
                db.query(
                  'SELECT north_star_internal.stock_release_hold($1,$2,clock_timestamp())',
                  [COMPANY, decided!.transaction_id],
                );
              await release();
              await assert.rejects(release(), /stockAccounting\.notHeld/u);
              assert.equal(await claims(), 1);
              const released = await db.query(
                'SELECT r.entry_id FROM platform.stock_accounting_releases r WHERE transaction_id=$1',
                [decided!.transaction_id],
              );
              assert.deepEqual(
                (await lines(released.rows[0].entry_id)).map((l) => [
                  l.side,
                  l.amount,
                ]),
                [
                  ['D', 1250],
                  ['C', 1250],
                ],
              );
              const [after] = await reconcile();
              assert.deepEqual(
                [
                  BigInt(after!.fact_minor) - BigInt(base!.fact_minor),
                  BigInt(after!.asset_minor) - BigInt(base!.asset_minor),
                  after!.held_minor,
                ],
                [1250n, 1250n, '0'],
              );
            },
          );

          await t.test(
            'a full reversal mirrors the stored entry penny for penny',
            async () => {
              const original = await movements(first.receipt);
              const orderLine = (m: (typeof original)[number]) =>
                first.receiptLines.indexOf(m.source_line_id);
              const [base] = await reconcile();
              const partial = await books.reversal(
                first,
                [
                  {
                    orderLine: orderLine(original[0]!),
                    movement: original[0]!.movement_id,
                    quantity: '-1',
                  },
                ],
                COMPANY,
                'correction',
              );
              await assert.rejects(
                books.submit(partial),
                { code: 'INVENTORY_STOCK_ACCOUNTING_REFUSED' },
                'a partial reversal reached the books',
              );
              const full = await books.reversal(
                first,
                original.map((m) => ({
                  orderLine: orderLine(m),
                  movement: m.movement_id,
                  quantity: String(-Number(m.quantity_delta)),
                })),
                COMPANY,
              );
              const posted = await books.submit(full);
              assert.equal(posted.outcome, 'succeeded', JSON.stringify(posted));
              const [mirror] = await outcome(full.recordId);
              const [source] = await outcome(first.receipt);
              assert.equal(mirror!.disposition, 'posted');
              assert.equal(
                BigInt(mirror!.known_minor),
                -BigInt(source!.known_minor),
                'the reversal did not restore the original cents',
              );
              assert.deepEqual(
                (await lines(mirror!.entry_id!)).map((l) => [
                  l.n,
                  l.account,
                  l.side,
                  l.amount,
                ]),
                (await lines(source!.entry_id!)).map((l) => [
                  l.n,
                  l.account,
                  l.side === 'D' ? 'C' : 'D',
                  l.amount,
                ]),
              );
              const [after] = await reconcile();
              const less = (
                key:
                  | 'fact_minor'
                  | 'asset_minor'
                  | 'entitlement_minor'
                  | 'clearing_minor',
              ) => BigInt(base![key]) - BigInt(after![key]);
              assert.deepEqual(
                [
                  less('fact_minor'),
                  less('asset_minor'),
                  less('entitlement_minor'),
                  less('clearing_minor'),
                ],
                Array(4).fill(BigInt(source!.known_minor)),
                'the reversal did not restore the original cents',
              );
            },
          );

          await t.test(
            'reconcile names a one-cent change in a stored component',
            async () => {
              const [movement] = await movements(first.receipt);
              await db.query('BEGIN');
              try {
                await db.query(
                  'ALTER TABLE platform.inventory_cost_components DISABLE TRIGGER inventory_component_immutable',
                );
                const [base] = await reconcile();
                await db.query(
                  'UPDATE platform.inventory_cost_components SET minor_delta=minor_delta+1 WHERE movement_id=$1',
                  [movement!.movement_id],
                );
                const [row] = await reconcile();
                assert.deepEqual(
                  [
                    row!.first_movement,
                    BigInt(row!.difference) - BigInt(base!.difference),
                  ],
                  [movement!.movement_id, 1n],
                  'reconcile missed a one-cent component change',
                );
              } finally {
                await db.query('ROLLBACK');
              }
            },
          );

          await t.test(
            'an enrolled company keeps negative stock refused',
            async () => {
              const changed = db.query(
                "UPDATE platform.inventory_posting_configurations SET negative_stock='allowWithFlag',revision=revision+1 WHERE (tenant_id,environment_id,legal_entity_id)=($1,$2,$3)",
                [...keys, COMPANY],
              );
              await assert.rejects(
                changed,
                /stockAccounting\.negativePolicy/u,
                'an enrolled company allowed negative stock',
              );
            },
          );

          await t.test(
            'a manual journal still cannot touch the designated inventory account',
            async () => {
              await assert.rejects(
                db.query(
                  "SELECT north_star_internal.ledger_write_entry($1,$2,'manual',$3,'CAD',$4,$5,NULL)",
                  [
                    randomUUID(),
                    COMPANY,
                    { civil: '2026-01-01' },
                    JSON.stringify([
                      {
                        accountId: asset,
                        roleId: ASSET,
                        amount: 100,
                        side: 'D',
                      },
                      {
                        accountId: clearing,
                        roleId: CLEARING,
                        amount: 100,
                        side: 'C',
                      },
                    ]),
                    { operationReceiptId: randomUUID(), entryOrdinal: 1 },
                  ],
                ),
                /ledger\.originClaimRequired/u,
              );
            },
          );

          await t.test('reconcile reads one company only', async () => {
            const other = randomUUID();
            const [base] = await reconcile();
            const created = await w.world.invoke('legal_entity_create', {
              recordId: other,
              relations: {},
              values: {
                [w.field('legal_entity_name')]: 'Other books company',
                [w.field('legal_entity_code')]: 'BOOKS-OTHER',
                [w.field('legal_entity_is_default')]: false,
                [w.field('legal_entity_status')]:
                  w.ns + 'option.legal_entity_status_active',
              },
            });
            assert.equal(created.outcome, 'succeeded', JSON.stringify(created));
            await runtime.entry.run(manager, (view) =>
              provisionInventoryScope(
                pool,
                runtime.identity,
                view.release.contentHash,
                {
                  ...COMPOSED_APPLICATION_INVENTORY_SCOPE,
                  legalEntityId: other,
                  entityCode: 'BOOKS-OTHER',
                  entityName: 'Other books company',
                },
              ),
            );
            const policy = (value: string) =>
              db.query(
                'UPDATE platform.inventory_posting_configurations SET negative_stock=$4,revision=revision+1 WHERE (tenant_id,environment_id,legal_entity_id)=($1,$2,$3)',
                [...keys, other, value],
              );
            await policy('allowWithFlag');
            await assert.rejects(
              enrol(other),
              /stockAccounting\.negativePolicy/u,
              'a company allowing negative stock enrolled',
            );
            await policy('reject');
            await designate(other);
            const received = await books.receive(
              [{ quantity: '2', unitCost: '3' }],
              other,
            );
            assert.equal(
              received.result.outcome,
              'succeeded',
              JSON.stringify(received.result),
            );
            const [mine] = await reconcile();
            assert.deepEqual(
              [mine!.fact_minor, mine!.asset_minor],
              [base!.fact_minor, base!.asset_minor],
              "reconcile counted another company's stock",
            );
            assert.deepEqual(
              (await reconcile(other)).map((r) => [
                r.fact_minor,
                r.asset_minor,
                r.difference,
              ]),
              [['600', '600', '0']],
            );
          });
        } finally {
          db.release();
        }
      },
      false,
      'enrol',
    );
  },
);
