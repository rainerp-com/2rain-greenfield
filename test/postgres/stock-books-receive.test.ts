// postgres-suite: postgres-806 (estimate 110 s)
import '../helpers/use-orders-design.js';
import {
  asMany,
  movementFacts,
  oneLineMore,
  oneLineTwice,
  sent,
} from '../helpers/posting-statements.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { provisionInventoryScope } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { translateInventoryPostingError } from '../../packages/postgres-provider/src/inventory-posting-service.js';
import { COMPANY } from '../agent/agent-world.js';
import { withStockDocuments } from '../helpers/document-stock-world.js';
import { setClosedThroughAsOwner } from '../helpers/ledger-closed-through-fixture.js';
import { partReturns } from '../helpers/part-return-world.js';
import { stockReceipts } from '../helpers/stock-books-fixture.js';

const ASSET = 'northstar.ledger:role.inventory_asset';
const CLEARING = 'northstar.ledger:role.accrued_liability';
const REFUSED = 'INVENTORY_STOCK_ACCOUNTING_REFUSED';
/** The writer's inline digest as 0103 wrote it, over an entry's stored lines: the golden. */
const DIGEST_0103 = `SELECT x.inputs_digest AS stored, encode(sha256(convert_to(jsonb_build_object('company', x.company_id,
    'kind', x.entry_kind, 'currency', x.currency_code, 'accountingDate', to_char(x.accounting_date, 'YYYY-MM-DD'),
    'lines', (SELECT jsonb_agg(jsonb_build_object('n', l.line_number::bigint, 'accountId', l.account_id, 'roleId', l.role_id,
      'qualifier', to_jsonb(l.qualifier), 'side', l.side, 'amount', l.amount::bigint) ORDER BY l.line_number)
      FROM platform.ledger_lines l WHERE (l.tenant_id, l.environment_id, l.entry_id) = (x.tenant_id, x.environment_id, x.entry_id)),
    'provenance', coalesce($2::jsonb, '{}'))::text, 'UTF8')), 'hex') AS golden
  FROM platform.ledger_entries x WHERE x.entry_id = $1`;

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
        const count = (sql: string, args: readonly unknown[]) =>
          db.query(sql, [...args]).then((r) => Number(r.rows[0].n));
        const claims = (transaction: string) =>
          count(
            'SELECT count(*) AS n FROM platform.stock_books_claims WHERE transaction_id=$1',
            [transaction],
          );
        const entitlements = async (receipt: string) =>
          (
            await db.query<{
              movement_id: string;
              amount_minor: string;
              quantity: string;
              original_line_number: number;
              clearing_account_id: string;
            }>(
              `SELECT r.movement_id,r.amount_minor,r.quantity::text,r.original_line_number,r.clearing_account_id
                 FROM platform.stock_clearing_entitlements r WHERE r.source_record_id=$1 ORDER BY r.source_line_id`,
              [receipt],
            )
          ).rows;
        const components = async (receipt: string) =>
          (
            await db.query<{ movement_id: string; minor: number }>(
              `SELECT m.movement_id,k.minor_delta::int AS minor FROM platform.inventory_movement_facts m
                 JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
                WHERE m.source_record_id=$1 ORDER BY m.source_line_id`,
              [receipt],
            )
          ).rows;
        const release = (transaction: string, at = 'clock_timestamp()') =>
          db.query(
            `SELECT north_star_internal.stock_release_hold($1,$2,${at}) AS entry`,
            [COMPANY, transaction],
          );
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
              assert.deepEqual(
                await reconcile(),
                [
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
                ],
                'GRNI entitlements do not equal the clearing balance',
              );
              // BILL-CLAIM 4.1: one entitlement per movement, at its own clearing line, with its quantity.
              const booked8000 = booked.findIndex((l) => l.amount === 8000);
              assert.deepEqual(
                (await entitlements(drafted.receipt))
                  .map((r) => [
                    r.amount_minor,
                    r.quantity,
                    r.original_line_number,
                    r.clearing_account_id,
                  ])
                  .sort(),
                [
                  [
                    '100',
                    '3.000000000000000000',
                    booked8000 === 0 ? 4 : 2,
                    clearing,
                  ],
                  ['8000', '10.000000000000000000', booked8000 + 2, clearing],
                ].sort(),
              );
            },
          );

          await t.test(
            'a confirmation re-used after a failed post re-reads the stored cost',
            async () => {
              const drafted = await books.draft(
                [{ quantity: '10', unitCost: '8' }],
                COMPANY,
              );
              const grant = await books.confirm(drafted.input);
              // Attempt one is attested, then fails before commit (a lock timeout or a dropped connection).
              await db.query(`CREATE SCHEMA books_fail;
                CREATE FUNCTION books_fail.fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
                  RAISE EXCEPTION 'test.injectedFailure'; END $$;
                CREATE TRIGGER books_fail BEFORE INSERT ON platform.stock_accounting_outcomes
                  FOR EACH ROW EXECUTE FUNCTION books_fail.fail();`);
              try {
                const failed = await books
                  .submitConfirmed(drafted.input, grant)
                  .catch((error: unknown) => error);
                assert.notEqual(
                  (failed as { outcome?: string }).outcome,
                  'succeeded',
                );
              } finally {
                await db.query(
                  'DROP TRIGGER books_fail ON platform.stock_accounting_outcomes; DROP SCHEMA books_fail CASCADE',
                );
              }
              assert.equal(
                await count(
                  "SELECT count(*) AS n FROM platform.inventory_legacy_grants WHERE reviewed->>'record'=$1",
                  [drafted.receipt],
                ),
                1,
                'the failed attempt left no attested image',
              );
              assert.deepEqual(await movements(drafted.receipt), []);
              // The cost is corrected to 9.00 before the same confirmation is sent again.
              await books.editLineCost(drafted.receiptLines[0]!, '9');
              await assert.rejects(
                books.submitConfirmed(drafted.input, grant),
                {
                  code: REFUSED,
                  message: /cost changed after it was confirmed/u,
                },
                'a re-used confirmation booked the attested cost, not the stored one',
              );
              assert.deepEqual(await movements(drafted.receipt), []);
              // A fresh confirmation of the corrected line books 90.00.
              const posted = await books.submit(drafted.input);
              assert.equal(posted.outcome, 'succeeded', JSON.stringify(posted));
              assert.deepEqual(
                (await outcome(drafted.receipt)).map((o) => o.known_minor),
                ['9000'],
              );
            },
          );

          await t.test(
            'two half cents round once and the cent goes to the lower line id',
            async () => {
              const [base] = await reconcile();
              const received = await books.receive(
                [
                  { quantity: '1', unitCost: '0.005' },
                  { quantity: '1', unitCost: '0.005' },
                ],
                COMPANY,
              );
              assert.equal(
                received.result.outcome,
                'succeeded',
                JSON.stringify(received.result),
              );
              const parts = await components(received.receipt);
              assert.deepEqual(
                parts.map((p) => p.minor),
                [1, 0],
                'the residual cent did not go to the lower line id',
              );
              const [decided] = await outcome(received.receipt);
              assert.deepEqual(
                (await lines(decided!.entry_id!)).map((l) => [
                  l.n,
                  l.side,
                  l.amount,
                ]),
                [
                  [1, 'D', 1],
                  [2, 'C', 1],
                ],
              );
              // A zero-cent line has no legs and no entitlement; numbering stays aligned.
              assert.deepEqual(
                (await entitlements(received.receipt)).map((r) => [
                  r.movement_id,
                  r.original_line_number,
                  r.amount_minor,
                ]),
                [[parts[0]!.movement_id, 2, '1']],
                'a booked movement did not open its own entitlement',
              );
              const [after] = await reconcile();
              assert.deepEqual(
                [
                  BigInt(after!.fact_minor) - BigInt(base!.fact_minor),
                  after!.first_movement,
                  after!.difference,
                ],
                [1n, base!.first_movement, base!.difference],
              );
            },
          );

          await t.test(
            'an all-zero receipt settles as zeroValue with no journal',
            async () => {
              const [base] = await reconcile();
              const received = await books
                .receive([{ quantity: '5', unitCost: '0' }], COMPANY)
                .catch((error: unknown) =>
                  assert.fail(
                    'an all-zero receipt did not settle as zeroValue: ' +
                      String(error),
                  ),
                );
              assert.equal(
                received.result.outcome,
                'succeeded',
                'an all-zero receipt did not settle as zeroValue',
              );
              const [decided] = await outcome(received.receipt);
              assert.deepEqual(
                [decided!.disposition, decided!.known_minor, decided!.entry_id],
                ['zeroValue', '0', null],
                'an all-zero receipt did not settle as zeroValue',
              );
              assert.equal(await claims(decided!.transaction_id), 0);
              assert.deepEqual(await entitlements(received.receipt), []);
              assert.deepEqual(await reconcile(), [base]);
            },
          );

          await t.test(
            'an unknown cost refuses by name before anything commits',
            async () => {
              const drafted = await books.draft(
                [
                  { quantity: '4', unitCost: '8' },
                  { quantity: '1', unitCost: null },
                ],
                COMPANY,
              );
              await assert.rejects(
                books.submit(drafted.input),
                { code: REFUSED, message: /Enter the actual unit cost/u },
                'an unpriced receipt was not refused with the cost wording',
              );
              assert.deepEqual(await movements(drafted.receipt), []);
            },
          );

          await t.test(
            'an unknown currency refuses before anything commits',
            async () => {
              const drafted = await books.draft(
                [{ quantity: '2', unitCost: '8', currency: 'XQX' }],
                COMPANY,
              );
              await assert.rejects(
                books.submit(drafted.input),
                { code: REFUSED, message: /Enter the actual unit cost/u },
                'a receipt in an unknown currency reached the books',
              );
              assert.deepEqual(await movements(drafted.receipt), []);
            },
          );

          await t.test(
            'mixed currencies refuse before anything commits',
            async () => {
              const drafted = await books.draft(
                [
                  { quantity: '1', unitCost: '8', currency: 'CAD' },
                  { quantity: '1', unitCost: '8', currency: 'USD' },
                ],
                COMPANY,
              );
              await assert.rejects(
                books.submit(drafted.input),
                { code: REFUSED },
                'a mixed-currency receipt reached the books',
              );
              assert.deepEqual(await movements(drafted.receipt), []);
            },
          );

          await t.test(
            'a back-dated receipt behind a later valued movement refuses',
            async () => {
              const drafted = await books.draft(
                [{ quantity: '1', unitCost: '1' }],
                COMPANY,
                new Date(Date.now() - 86_400_000).toISOString(),
              );
              await assert.rejects(
                books.submit(drafted.input),
                { code: REFUSED, message: /later valued stock movement/u },
                'a back-dated receipt reached the books behind a later valued movement',
              );
              assert.deepEqual(await movements(drafted.receipt), []);
            },
          );

          await t.test(
            'a closed ledger day commits stock and holds the journal with zero writer calls',
            async () => {
              await setClosedThroughAsOwner(
                db,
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
                await setClosedThroughAsOwner(
                  db,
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
              assert.equal(
                await claims(decided!.transaction_id),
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
              // Reversing a receipt whose journal still waits refuses (claim 7).
              const original = await movements(held.receipt);
              const early = await books.reversal(
                held,
                original.map((m) => ({
                  orderLine: held.receiptLines.indexOf(m.source_line_id),
                  movement: m.movement_id,
                  quantity: String(-Number(m.quantity_delta)),
                })),
                COMPANY,
              );
              // Kept until the hold is released: a red here must leave nothing
              // held for the tests after it, which work on the same item.
              const heldFirst = await assert
                .rejects(
                  books.submit(early),
                  { code: REFUSED, message: /Release the original receipt/u },
                  'a held receipt was reversed before its release',
                )
                .then(
                  () => null,
                  (error: unknown) => error,
                );
              // No journal dated before the goods arrived.
              await assert.rejects(
                release(
                  decided!.transaction_id,
                  "clock_timestamp()-interval '3 days'",
                ),
                /stockAccounting\.releaseBeforeReceipt/u,
                'a release was dated before the receipt',
              );
              await release(decided!.transaction_id);
              if (heldFirst) throw heldFirst;
              await assert.rejects(
                release(decided!.transaction_id),
                /stockAccounting\.notHeld/u,
              );
              assert.equal(await claims(decided!.transaction_id), 1);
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
            'an inactive designated account holds the journal until release',
            async () => {
              const [base] = await reconcile();
              const put = (active: boolean) =>
                db.query(
                  'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$3,$5)',
                  [
                    COMPANY,
                    clearing,
                    'accrued_liability' + clearing.slice(0, 4),
                    CLEARING,
                    active,
                  ],
                );
              await put(false);
              let held: Awaited<ReturnType<typeof books.receive>>;
              try {
                held = await books
                  .receive([{ quantity: '3', unitCost: '2' }], COMPANY)
                  .catch((error: unknown) =>
                    assert.fail(
                      'an inactive designated account refused the stock: ' +
                        String(error),
                    ),
                  );
              } finally {
                await put(true);
              }
              assert.equal(
                held.result.outcome,
                'succeeded',
                'an inactive designated account refused the stock',
              );
              const [decided] = await outcome(held.receipt);
              assert.deepEqual(
                [decided!.disposition, decided!.hold_reason, decided!.entry_id],
                ['held', 'missingMap', null],
                'an inactive designated account did not hold the journal',
              );
              assert.equal(await claims(decided!.transaction_id), 0);
              await release(decided!.transaction_id);
              const [after] = await reconcile();
              assert.deepEqual(
                [
                  BigInt(after!.asset_minor) - BigInt(base!.asset_minor),
                  BigInt(after!.entitlement_minor) -
                    BigInt(base!.entitlement_minor),
                  BigInt(after!.held_minor) - BigInt(base!.held_minor),
                  after!.difference,
                  after!.first_movement,
                ],
                [600n, 600n, 0n, base!.difference, base!.first_movement],
                'a released hold did not book its entitlement',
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
            'a receipt reversal waits for a bill holding its entitlement (X22 A8)',
            async () => {
              const received = await books.receive(
                [{ quantity: '2', unitCost: '4' }],
                COMPANY,
              );
              assert.equal(received.result.outcome, 'succeeded');
              const original = await movements(received.receipt);
              const full = await books.reversal(
                received,
                original.map((m) => ({
                  orderLine: received.receiptLines.indexOf(m.source_line_id),
                  movement: m.movement_id,
                  quantity: String(-Number(m.quantity_delta)),
                })),
                COMPANY,
              );
              // A bill settling against the entitlement holds its row (no key change, so FK checks pass).
              const bill = await pool.connect();
              let waited = false;
              try {
                await bill.query('BEGIN');
                await bill.query(
                  'SELECT 1 FROM platform.stock_clearing_entitlements WHERE movement_id=$1 FOR NO KEY UPDATE',
                  [original[0]!.movement_id],
                );
                const holder = (
                  await bill.query<{ pid: number }>(
                    'SELECT pg_backend_pid() AS pid',
                  )
                ).rows[0]!.pid;
                const posting = books.submit(full);
                for (let i = 0; i < 400 && !waited; i += 1) {
                  waited =
                    (await count(
                      'SELECT count(*) AS n FROM pg_stat_activity WHERE $1=ANY(pg_blocking_pids(pid))',
                      [holder],
                    )) > 0;
                  if (!waited) await sleep(50);
                }
                await bill.query('ROLLBACK');
                const posted = await posting;
                assert.equal(
                  posted.outcome,
                  'succeeded',
                  JSON.stringify(posted),
                );
              } finally {
                await bill.query('ROLLBACK').catch(() => undefined);
                bill.release();
              }
              assert.ok(
                waited,
                'a receipt reversal did not wait for the entitlement a bill holds',
              );
              assert.equal(
                await count(
                  'SELECT count(*) AS n FROM platform.stock_clearing_retirements WHERE movement_id=$1',
                  [original[0]!.movement_id],
                ),
                1,
                'a mirror did not retire the entitlement',
              );
            },
          );

          await t.test(
            'releasing a held mirror waits for a bill holding a retired entitlement (X22 A8)',
            async () => {
              // TRAIN-7, INV-BOOKS-RECEIVE confirm ruling item 11: the release
              // side of claim 15. The held mirror's release locks the retired
              // entitlements FOR UPDATE before it writes, so a bill still
              // holding one serializes with it.
              const received = await books.receive(
                [{ quantity: '3', unitCost: '2' }],
                COMPANY,
              );
              assert.equal(received.result.outcome, 'succeeded');
              const original = await movements(received.receipt);
              const full = await books.reversal(
                received,
                original.map((m) => ({
                  orderLine: received.receiptLines.indexOf(m.source_line_id),
                  movement: m.movement_id,
                  quantity: String(-Number(m.quantity_delta)),
                })),
                COMPANY,
              );
              await setClosedThroughAsOwner(
                db,
                'UPDATE platform.ledger_companies SET closed_through=current_date+1 WHERE company_id=$1',
                [COMPANY],
              );
              try {
                const posted = await books
                  .submit(full)
                  .catch((error: unknown) =>
                    assert.fail(
                      'a closed ledger day refused the stock: ' + String(error),
                    ),
                  );
                assert.equal(
                  posted.outcome,
                  'succeeded',
                  'a closed ledger day refused the stock',
                );
              } finally {
                await setClosedThroughAsOwner(
                  db,
                  'UPDATE platform.ledger_companies SET closed_through=NULL WHERE company_id=$1',
                  [COMPANY],
                );
              }
              const held = (
                await db.query<{ transaction_id: string; disposition: string }>(
                  `SELECT DISTINCT o.transaction_id,o.disposition FROM platform.stock_accounting_outcomes o
                     JOIN platform.inventory_movement_facts m USING (tenant_id,environment_id,company_id,transaction_id)
                    WHERE m.source_record_id=$1`,
                  [full.recordId],
                )
              ).rows[0]!;
              assert.equal(held.disposition, 'held');
              // Asked now, judged after the release: a red here must leave
              // nothing held for the test after it, on the same item.
              const retired = await count(
                'SELECT count(*) AS n FROM platform.stock_clearing_retirements WHERE movement_id=$1',
                [original[0]!.movement_id],
              );
              const bill = await pool.connect();
              let waited = false;
              try {
                await bill.query('BEGIN');
                await bill.query(
                  'SELECT 1 FROM platform.stock_clearing_entitlements WHERE movement_id=$1 FOR NO KEY UPDATE',
                  [original[0]!.movement_id],
                );
                const holder = (
                  await bill.query<{ pid: number }>(
                    'SELECT pg_backend_pid() AS pid',
                  )
                ).rows[0]!.pid;
                const releasing = release(held.transaction_id);
                for (let i = 0; i < 400 && !waited; i += 1) {
                  waited =
                    (
                      await bill.query<{ n: string }>(
                        'SELECT count(*) AS n FROM pg_stat_activity WHERE $1=ANY(pg_blocking_pids(pid))',
                        [holder],
                      )
                    ).rows[0]!.n !== '0';
                  if (!waited) await sleep(50);
                }
                await bill.query('ROLLBACK');
                const { rows } = await releasing;
                assert.ok(rows[0].entry, 'the held mirror was not released');
              } finally {
                await bill.query('ROLLBACK').catch(() => undefined);
                bill.release();
              }
              assert.equal(
                retired,
                1,
                'a mirror did not retire the entitlement',
              );
              assert.ok(
                waited,
                'releasing a held mirror did not wait for the entitlement a bill holds',
              );
            },
          );

          await t.test(
            'a held mirror retires the entitlement at once and books at release',
            async () => {
              const received = await books.receive(
                [
                  { quantity: '4', unitCost: '1.25' },
                  { quantity: '1', unitCost: '7' },
                ],
                COMPANY,
              );
              assert.equal(received.result.outcome, 'succeeded');
              const [source] = await outcome(received.receipt);
              const [base] = await reconcile();
              const original = await movements(received.receipt);
              const full = await books.reversal(
                received,
                original.map((m) => ({
                  orderLine: received.receiptLines.indexOf(m.source_line_id),
                  movement: m.movement_id,
                  quantity: String(-Number(m.quantity_delta)),
                })),
                COMPANY,
              );
              await setClosedThroughAsOwner(
                db,
                'UPDATE platform.ledger_companies SET closed_through=current_date+1 WHERE company_id=$1',
                [COMPANY],
              );
              try {
                const posted = await books
                  .submit(full)
                  .catch((error: unknown) =>
                    assert.fail(
                      'a closed ledger day refused the stock: ' + String(error),
                    ),
                  );
                assert.equal(
                  posted.outcome,
                  'succeeded',
                  'a closed ledger day refused the stock',
                );
              } finally {
                await setClosedThroughAsOwner(
                  db,
                  'UPDATE platform.ledger_companies SET closed_through=NULL WHERE company_id=$1',
                  [COMPANY],
                );
              }
              const mirror = (
                await db.query<{
                  transaction_id: string;
                  disposition: string;
                  hold_reason: string;
                  mirror_of: string;
                }>(
                  `SELECT DISTINCT o.transaction_id,o.disposition,o.hold_reason,o.mirror_of FROM platform.stock_accounting_outcomes o
                     JOIN platform.inventory_movement_facts m USING (tenant_id,environment_id,company_id,transaction_id)
                    WHERE m.source_record_id=$1`,
                  [full.recordId],
                )
              ).rows[0]!;
              assert.deepEqual(
                [mirror.disposition, mirror.hold_reason, mirror.mirror_of],
                ['held', 'ledgerClosed', source!.transaction_id],
              );
              assert.equal(await claims(mirror.transaction_id), 0);
              // Retired at once: no bill can claim goods already reversed; GRNI waits for the release.
              const [heldNow] = await reconcile();
              assert.equal(
                BigInt(base!.entitlement_minor) -
                  BigInt(heldNow!.entitlement_minor),
                BigInt(source!.known_minor),
                'a held mirror left the entitlement open',
              );
              assert.deepEqual(
                [
                  heldNow!.clearing_minor,
                  BigInt(heldNow!.held_minor) - BigInt(base!.held_minor),
                  heldNow!.first_movement,
                ],
                [
                  base!.clearing_minor,
                  -BigInt(source!.known_minor),
                  base!.first_movement,
                ],
                'a held mirror did not hold its negated cents',
              );
              const { rows } = await release(mirror.transaction_id);
              assert.deepEqual(
                (await lines(rows[0].entry)).map((l) => [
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
                  BigInt(after!.held_minor) - BigInt(base!.held_minor),
                  after!.first_movement,
                ],
                [
                  ...Array(4).fill(BigInt(source!.known_minor)),
                  0n,
                  base!.first_movement,
                ],
                'a released mirror did not restore the original cents',
              );
            },
          );

          await t.test(
            'reconcile names a one-cent change in a stored component',
            async () => {
              // The movement reconcile orders first, so no later movement can mask it.
              const [movement] = (
                await db.query<{ movement_id: string }>(
                  'SELECT movement_id FROM platform.inventory_movement_facts WHERE source_record_id=$1 ORDER BY effective_at,recorded_at,movement_id LIMIT 1',
                  [first.receipt],
                )
              ).rows;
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
            'reconcile names a wrong entitlement on one movement when totals agree',
            async () => {
              const [high, low] = (await entitlements(first.receipt)).sort(
                (x, y) => Number(y.amount_minor) - Number(x.amount_minor),
              );
              await db.query('BEGIN');
              try {
                await db.query(
                  'ALTER TABLE platform.stock_clearing_entitlements DISABLE TRIGGER immutable',
                );
                // 80.00 and 1.00 booked; the rights say 79.99 and 1.01. Totals still agree.
                await db.query(
                  'UPDATE platform.stock_clearing_entitlements SET amount_minor=amount_minor+(CASE WHEN movement_id=$1 THEN -1 ELSE 1 END) WHERE movement_id IN ($1,$2)',
                  [high!.movement_id, low!.movement_id],
                );
                const [row] = await reconcile();
                assert.ok(
                  row!.first_movement !== null &&
                    [high!.movement_id, low!.movement_id].includes(
                      row!.first_movement,
                    ),
                  'reconcile missed a wrong entitlement amount',
                );
                await db.query('ROLLBACK');
                await db.query('BEGIN');
                await db.query(
                  'ALTER TABLE platform.stock_clearing_entitlements DISABLE TRIGGER immutable',
                );
                // The right points at the inventory account: its clearing line is not that account.
                // The movement reconcile orders first, so no later movement can mask it.
                const earliest = (
                  await db.query<{ movement_id: string }>(
                    'SELECT movement_id FROM platform.inventory_movement_facts WHERE source_record_id=$1 ORDER BY effective_at,recorded_at,movement_id LIMIT 1',
                    [first.receipt],
                  )
                ).rows[0]!.movement_id;
                await db.query(
                  'UPDATE platform.stock_clearing_entitlements SET clearing_account_id=$2 WHERE movement_id=$1',
                  [earliest, asset],
                );
                const [moved] = await reconcile();
                assert.equal(
                  moved!.first_movement,
                  earliest,
                  'reconcile missed an entitlement on the wrong clearing account',
                );
              } finally {
                await db.query('ROLLBACK');
              }
            },
          );

          await t.test(
            'the writer digest is the 0103 digest byte for byte',
            async () => {
              // Every stock entry so far: posting kind, the provenance the stock adapter sends.
              const stock = await db.query<{
                entry_id: string;
                provenance: Record<string, unknown>;
              }>(
                `SELECT entry_id,jsonb_build_object('sourceTypeId',source_type_id,'recordId',record_id,
                   'sourceHeaderRevision',source_header_revision,'sourceLineSetVersion',source_line_set_version,
                   'ruleId',rule_id,'ruleVersion',rule_version,'reasonCode',reason_code) AS provenance
                   FROM platform.ledger_entries WHERE company_id=$1 AND source_type_id='northstar.stock:transaction'`,
                [COMPANY],
              );
              assert.ok(stock.rows.length >= 5);
              for (const entry of stock.rows) {
                const [row] = (
                  await db.query(DIGEST_0103, [
                    entry.entry_id,
                    entry.provenance,
                  ])
                ).rows;
                assert.equal(
                  row.stored,
                  row.golden,
                  'the writer digest changed',
                );
              }
              // A manual entry: the role is the stored account's, not the caller's (the accepted normalisation).
              await db.query('BEGIN');
              try {
                const cash = randomUUID(),
                  spend = randomUUID();
                for (const [id, kind] of [
                  [cash, 'cash'],
                  [spend, 'expense'],
                ] as const)
                  await db.query(
                    'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$3,true)',
                    [
                      COMPANY,
                      id,
                      kind + id.slice(0, 4),
                      'northstar.ledger:role.' + kind,
                    ],
                  );
                const provenance = {
                  operationReceiptId: randomUUID(),
                  entryOrdinal: 1,
                };
                const written = await db.query(
                  "SELECT north_star_internal.ledger_write_entry($1,$2,'manual',$3,'CAD',$4,$5,NULL) AS entry",
                  [
                    randomUUID(),
                    COMPANY,
                    { civil: '2026-01-02' },
                    JSON.stringify([
                      {
                        accountId: spend,
                        roleId: 'northstar.ledger:role.cash',
                        qualifier: 'q',
                        amount: 250,
                        side: 'D',
                      },
                      {
                        accountId: cash,
                        roleId: 'northstar.ledger:role.cash',
                        amount: 250,
                        side: 'C',
                      },
                    ]),
                    provenance,
                  ],
                );
                const [row] = (
                  await db.query(DIGEST_0103, [
                    written.rows[0].entry,
                    provenance,
                  ])
                ).rows;
                assert.equal(
                  row.stored,
                  row.golden,
                  'the writer digest changed',
                );
              } finally {
                await db.query('ROLLBACK');
              }
            },
          );

          await t.test(
            'a second claim issuer appends its arm to the claim view',
            async () => {
              const columns = async () =>
                (
                  await db.query(
                    `SELECT attname AS name,format_type(atttypid,atttypmod) AS type FROM pg_attribute
                      WHERE attrelid='north_star_internal.ledger_claimed_origins'::regclass AND attnum>0 ORDER BY attnum`,
                  )
                ).rows.map((c) => `${c.name} ${c.type}`);
              const shape = [
                'tenant_id uuid',
                'environment_id uuid',
                'company_id uuid',
                'release_id uuid',
                'claimed_xact xid8',
                'original_entry_id uuid',
                'inputs_digest text',
              ];
              assert.deepEqual(await columns(), shape);
              await db.query('BEGIN');
              try {
                const current = (
                  await db.query(
                    "SELECT pg_get_viewdef('north_star_internal.ledger_claimed_origins'::regclass) AS body",
                  )
                ).rows[0].body
                  .trim()
                  .replace(/;$/u, '');
                await db.query(`CREATE SCHEMA books_arm;
                  CREATE TABLE books_arm.claims AS SELECT * FROM platform.stock_books_claims WITH NO DATA;
                  CREATE OR REPLACE VIEW north_star_internal.ledger_claimed_origins AS ${current}
                    UNION ALL SELECT tenant_id,environment_id,company_id,release_id,claimed_xact,original_entry_id,inputs_digest
                      FROM books_arm.claims;`);
                assert.deepEqual(await columns(), shape);
              } finally {
                await db.query('ROLLBACK');
              }
            },
          );

          await t.test('every stock refusal has its wording', () => {
            for (const [code, words] of [
              ['stockAccounting.costChanged', /cost changed/u],
              ['stockAccounting.notHeld', /not waiting/u],
              ['stockAccounting.releaseBeforeReceipt', /on or after the day/u],
              ['stockAccounting.negativePolicy', /refuse negative stock/u],
            ] as const) {
              const translated = translateInventoryPostingError(
                Object.assign(new Error(code), { code: 'P0001' }),
              ) as { code?: string; message?: string };
              assert.equal(translated.code, REFUSED, code);
              assert.match(translated.message ?? '', words, code);
            }
          });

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

test(
  'COUNT-SPEED-1: a goods receipt in the books asks once for all its lines',
  { timeout: 600_000 },
  async () =>
    withStockDocuments(
      'part',
      async (w) => {
        const p = await partReturns(w, true);
        const party = w.f.storage.entities.find(({ entityId }) =>
          entityId.endsWith(':entity.party'),
        )!;
        const { rows } = await w.pool.query<{ id: string }>(
          `SELECT record_id::text AS id FROM ${w.table(party.entityId)} LIMIT 1`,
        );
        const supplier = rows[0]!.id;
        const drafted = async (
          count: number,
          // Thirds of a cent, so that a share that is off would show.
          cost = (k: number) => `${String(k + 1)}.3333`,
        ) => {
          const receipts = stockReceipts(
            { ...w, item: await p.newItem() },
            supplier,
          );
          const { input } = await receipts.draft(
            Array.from({ length: count }, (_, k) => ({
              quantity: '3',
              unitCost: cost(k),
            })),
            COMPANY,
          );
          return async () => {
            const done = await receipts.submit(input);
            assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
          };
        };
        // The first posting of a process also reads what is kept afterwards.
        await (
          await drafted(1)
        )();
        asMany(
          await sent(await drafted(3)),
          await sent(await drafted(12)),
          'a receipt',
        );
        // A confirmed line that has no movement: nothing of it is posted.
        await oneLineMore(await drafted(1), 'a receipt', () =>
          movementFacts(w.pool),
        );
        // Two equal lines, one of them moved twice and the other not at all.
        await oneLineTwice(w.pool, await drafted(2, () => '1'), 'a receipt');
        await p.agrees('after the receipts');
      },
      true,
      'enrol',
    ),
);
