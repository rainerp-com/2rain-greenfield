"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-230 (estimate 72 s)
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const promises_1 = require("node:timers/promises");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const inventory_posting_service_js_1 = require("../../packages/postgres-provider/src/inventory-posting-service.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const document_stock_world_js_1 = require("../helpers/document-stock-world.js");
const ledger_closed_through_fixture_js_1 = require("../helpers/ledger-closed-through-fixture.js");
const stock_books_fixture_js_1 = require("../helpers/stock-books-fixture.js");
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
(0, node_test_1.default)('INV-BOOKS-RECEIVE: a goods receipt books its actual cost', { timeout: 900_000 }, async (t) => {
    await (0, document_stock_world_js_1.withStockDocuments)(false, async (w) => {
        const { pool, scope, runtime, manager, master } = w;
        const db = await pool.connect();
        const keys = [scope.t, scope.e];
        const accounts = new Map();
        const enrol = async (company) => {
            const asset = (0, node_crypto_1.randomUUID)(), clearing = (0, node_crypto_1.randomUUID)();
            await db.query('SELECT north_star_internal.ledger_provision_company($1)', [company]);
            await db.query("SELECT north_star_internal.ledger_set_books_start($1,'2020-01-01')", [company]);
            for (const [id, kind] of [
                [asset, 'inventory_asset'],
                [clearing, 'accrued_liability'],
            ])
                await db.query('SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$3,true)', [
                    company,
                    id,
                    kind + id.slice(0, 4),
                    'northstar.ledger:role.' + kind,
                ]);
            accounts.set(company, { asset, clearing });
            await designate(company);
        };
        const designate = (company) => db.query('SELECT north_star_internal.stock_enrol_company($1,$2,$3)', [
            company,
            accounts.get(company).asset,
            accounts.get(company).clearing,
        ]);
        const reconcile = async (company = agent_world_js_1.COMPANY) => (await db.query('SELECT * FROM north_star_internal.stock_books_reconcile($1)', [
            company,
        ])).rows;
        const outcome = async (receipt) => (await db.query(`SELECT DISTINCT o.transaction_id,o.disposition,o.known_minor,o.entry_id,o.hold_reason
                 FROM platform.stock_accounting_outcomes o JOIN platform.inventory_movement_facts m
                 USING (tenant_id,environment_id,company_id,transaction_id) WHERE m.source_record_id=$1`, [receipt])).rows;
        const lines = async (entry) => (await db.query('SELECT line_number AS n,account_id AS account,role_id AS role,side,amount::int FROM platform.ledger_lines WHERE entry_id=$1 ORDER BY line_number', [entry])).rows;
        const movements = async (receipt) => (await db.query('SELECT movement_id,quantity_delta::text,source_line_id FROM platform.inventory_movement_facts WHERE source_record_id=$1 ORDER BY source_line_id', [receipt])).rows;
        const count = (sql, args) => db.query(sql, [...args]).then((r) => Number(r.rows[0].n));
        const claims = (transaction) => count('SELECT count(*) AS n FROM platform.stock_books_claims WHERE transaction_id=$1', [transaction]);
        const entitlements = async (receipt) => (await db.query(`SELECT r.movement_id,r.amount_minor,r.quantity::text,r.original_line_number,r.clearing_account_id
                 FROM platform.stock_clearing_entitlements r WHERE r.source_record_id=$1 ORDER BY r.source_line_id`, [receipt])).rows;
        const components = async (receipt) => (await db.query(`SELECT m.movement_id,k.minor_delta::int AS minor FROM platform.inventory_movement_facts m
                 JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
                WHERE m.source_record_id=$1 ORDER BY m.source_line_id`, [receipt])).rows;
        const release = (transaction, at = 'clock_timestamp()') => db.query(`SELECT north_star_internal.stock_release_hold($1,$2,${at}) AS entry`, [agent_world_js_1.COMPANY, transaction]);
        try {
            await db.query("SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false)", keys);
            await enrol(agent_world_js_1.COMPANY);
            const { asset, clearing } = accounts.get(agent_world_js_1.COMPANY);
            const supplier = await master('party');
            const books = (0, stock_books_fixture_js_1.stockReceipts)(w, supplier);
            let first;
            await t.test('a confirmed receipt books inventory and clearing to the cent', async () => {
                const drafted = await books.draft([
                    { quantity: '10', unitCost: '8' },
                    { quantity: '3', unitCost: '0.3333' },
                ], agent_world_js_1.COMPANY);
                const reviewed = drafted.input;
                const key = (0, node_crypto_1.randomUUID)();
                const [posted, competing] = await Promise.all([
                    books.submit(reviewed, key),
                    books.submit(reviewed),
                ]);
                const retried = await books.submit(reviewed, key);
                strict_1.default.equal(posted.outcome, 'succeeded', JSON.stringify(posted));
                for (const again of [competing, retried])
                    strict_1.default.deepEqual(again.trust, posted.trust);
                first = { ...drafted, result: posted };
                const decided = await outcome(drafted.receipt);
                strict_1.default.equal(decided.length, 1, 'a retried receipt wrote a second outcome');
                // 80.00 + 3 x 0.3333 = 80.9999, rounded once for the document: 81.00.
                strict_1.default.deepEqual(decided.map((o) => [o.disposition, o.known_minor]), [['posted', '8100']], 'the receipt did not book its cost once per document');
                const entries = await db.query('SELECT entry_id FROM platform.ledger_entries WHERE record_id=$1', [decided[0].transaction_id]);
                strict_1.default.equal(entries.rowCount, 1, 'a retried receipt wrote a second entry');
                // One Dr asset / Cr clearing pair per movement, in stored line order.
                const booked = await lines(decided[0].entry_id);
                strict_1.default.deepEqual(booked.map((l) => [l.n, l.account, l.role, l.side]), [
                    [1, asset, ASSET, 'D'],
                    [2, clearing, CLEARING, 'C'],
                    [3, asset, ASSET, 'D'],
                    [4, clearing, CLEARING, 'C'],
                ]);
                strict_1.default.equal(booked[0].amount, booked[1].amount);
                strict_1.default.equal(booked[2].amount, booked[3].amount);
                strict_1.default.deepEqual([booked[0].amount, booked[2].amount].sort((x, y) => x - y), [100, 8000]);
                strict_1.default.deepEqual((await db.query(`SELECT m.disposition,k.minor_delta::int,k.unit_cost,k.value_delta FROM platform.inventory_movement_facts m
                       JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
                      WHERE m.source_record_id=$1 ORDER BY k.minor_delta DESC`, [drafted.receipt])).rows, [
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
                ]);
                strict_1.default.deepEqual(await reconcile(), [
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
                ], 'GRNI entitlements do not equal the clearing balance');
                // BILL-CLAIM 4.1: one entitlement per movement, at its own clearing line, with its quantity.
                const booked8000 = booked.findIndex((l) => l.amount === 8000);
                strict_1.default.deepEqual((await entitlements(drafted.receipt))
                    .map((r) => [
                    r.amount_minor,
                    r.quantity,
                    r.original_line_number,
                    r.clearing_account_id,
                ])
                    .sort(), [
                    [
                        '100',
                        '3.000000000000000000',
                        booked8000 === 0 ? 4 : 2,
                        clearing,
                    ],
                    ['8000', '10.000000000000000000', booked8000 + 2, clearing],
                ].sort());
            });
            await t.test('a confirmation re-used after a failed post re-reads the stored cost', async () => {
                const drafted = await books.draft([{ quantity: '10', unitCost: '8' }], agent_world_js_1.COMPANY);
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
                        .catch((error) => error);
                    strict_1.default.notEqual(failed.outcome, 'succeeded');
                }
                finally {
                    await db.query('DROP TRIGGER books_fail ON platform.stock_accounting_outcomes; DROP SCHEMA books_fail CASCADE');
                }
                strict_1.default.equal(await count("SELECT count(*) AS n FROM platform.inventory_legacy_grants WHERE reviewed->>'record'=$1", [drafted.receipt]), 1, 'the failed attempt left no attested image');
                strict_1.default.deepEqual(await movements(drafted.receipt), []);
                // The cost is corrected to 9.00 before the same confirmation is sent again.
                await books.editLineCost(drafted.receiptLines[0], '9');
                await strict_1.default.rejects(books.submitConfirmed(drafted.input, grant), {
                    code: REFUSED,
                    message: /cost changed after it was confirmed/u,
                }, 'a re-used confirmation booked the attested cost, not the stored one');
                strict_1.default.deepEqual(await movements(drafted.receipt), []);
                // A fresh confirmation of the corrected line books 90.00.
                const posted = await books.submit(drafted.input);
                strict_1.default.equal(posted.outcome, 'succeeded', JSON.stringify(posted));
                strict_1.default.deepEqual((await outcome(drafted.receipt)).map((o) => o.known_minor), ['9000']);
            });
            await t.test('two half cents round once and the cent goes to the lower line id', async () => {
                const [base] = await reconcile();
                const received = await books.receive([
                    { quantity: '1', unitCost: '0.005' },
                    { quantity: '1', unitCost: '0.005' },
                ], agent_world_js_1.COMPANY);
                strict_1.default.equal(received.result.outcome, 'succeeded', JSON.stringify(received.result));
                const parts = await components(received.receipt);
                strict_1.default.deepEqual(parts.map((p) => p.minor), [1, 0], 'the residual cent did not go to the lower line id');
                const [decided] = await outcome(received.receipt);
                strict_1.default.deepEqual((await lines(decided.entry_id)).map((l) => [
                    l.n,
                    l.side,
                    l.amount,
                ]), [
                    [1, 'D', 1],
                    [2, 'C', 1],
                ]);
                // A zero-cent line has no legs and no entitlement; numbering stays aligned.
                strict_1.default.deepEqual((await entitlements(received.receipt)).map((r) => [
                    r.movement_id,
                    r.original_line_number,
                    r.amount_minor,
                ]), [[parts[0].movement_id, 2, '1']], 'a booked movement did not open its own entitlement');
                const [after] = await reconcile();
                strict_1.default.deepEqual([
                    BigInt(after.fact_minor) - BigInt(base.fact_minor),
                    after.first_movement,
                    after.difference,
                ], [1n, base.first_movement, base.difference]);
            });
            await t.test('an all-zero receipt settles as zeroValue with no journal', async () => {
                const [base] = await reconcile();
                const received = await books
                    .receive([{ quantity: '5', unitCost: '0' }], agent_world_js_1.COMPANY)
                    .catch((error) => strict_1.default.fail('an all-zero receipt did not settle as zeroValue: ' +
                    String(error)));
                strict_1.default.equal(received.result.outcome, 'succeeded', 'an all-zero receipt did not settle as zeroValue');
                const [decided] = await outcome(received.receipt);
                strict_1.default.deepEqual([decided.disposition, decided.known_minor, decided.entry_id], ['zeroValue', '0', null], 'an all-zero receipt did not settle as zeroValue');
                strict_1.default.equal(await claims(decided.transaction_id), 0);
                strict_1.default.deepEqual(await entitlements(received.receipt), []);
                strict_1.default.deepEqual(await reconcile(), [base]);
            });
            await t.test('an unknown cost refuses by name before anything commits', async () => {
                const drafted = await books.draft([
                    { quantity: '4', unitCost: '8' },
                    { quantity: '1', unitCost: null },
                ], agent_world_js_1.COMPANY);
                await strict_1.default.rejects(books.submit(drafted.input), { code: REFUSED, message: /Enter the actual unit cost/u }, 'an unpriced receipt was not refused with the cost wording');
                strict_1.default.deepEqual(await movements(drafted.receipt), []);
            });
            await t.test('an unknown currency refuses before anything commits', async () => {
                const drafted = await books.draft([{ quantity: '2', unitCost: '8', currency: 'XQX' }], agent_world_js_1.COMPANY);
                await strict_1.default.rejects(books.submit(drafted.input), { code: REFUSED, message: /Enter the actual unit cost/u }, 'a receipt in an unknown currency reached the books');
                strict_1.default.deepEqual(await movements(drafted.receipt), []);
            });
            await t.test('mixed currencies refuse before anything commits', async () => {
                const drafted = await books.draft([
                    { quantity: '1', unitCost: '8', currency: 'CAD' },
                    { quantity: '1', unitCost: '8', currency: 'USD' },
                ], agent_world_js_1.COMPANY);
                await strict_1.default.rejects(books.submit(drafted.input), { code: REFUSED }, 'a mixed-currency receipt reached the books');
                strict_1.default.deepEqual(await movements(drafted.receipt), []);
            });
            await t.test('a back-dated receipt behind a later valued movement refuses', async () => {
                const drafted = await books.draft([{ quantity: '1', unitCost: '1' }], agent_world_js_1.COMPANY, new Date(Date.now() - 86_400_000).toISOString());
                await strict_1.default.rejects(books.submit(drafted.input), { code: REFUSED, message: /later valued stock movement/u }, 'a back-dated receipt reached the books behind a later valued movement');
                strict_1.default.deepEqual(await movements(drafted.receipt), []);
            });
            await t.test('a closed ledger day commits stock and holds the journal with zero writer calls', async () => {
                await (0, ledger_closed_through_fixture_js_1.setClosedThroughAsOwner)(db, 'UPDATE platform.ledger_companies SET closed_through=current_date+1 WHERE company_id=$1', [agent_world_js_1.COMPANY]);
                const [base] = await reconcile();
                let held;
                try {
                    held = await books
                        .receive([{ quantity: '5', unitCost: '2.5' }], agent_world_js_1.COMPANY)
                        .catch((error) => strict_1.default.fail('a closed ledger day refused the stock: ' + String(error)));
                    strict_1.default.equal(held.result.outcome, 'succeeded', 'a closed ledger day refused the stock');
                }
                finally {
                    await (0, ledger_closed_through_fixture_js_1.setClosedThroughAsOwner)(db, 'UPDATE platform.ledger_companies SET closed_through=NULL WHERE company_id=$1', [agent_world_js_1.COMPANY]);
                }
                const [decided] = await outcome(held.receipt);
                strict_1.default.deepEqual([
                    decided.disposition,
                    decided.hold_reason,
                    decided.entry_id,
                    decided.known_minor,
                ], ['held', 'ledgerClosed', null, '1250']);
                // One claim precedes every writer call; none means the writer never ran.
                strict_1.default.equal(await claims(decided.transaction_id), 0, 'a held receipt called the writer');
                strict_1.default.equal((await movements(held.receipt)).length, 1);
                const [beforeRelease] = await reconcile();
                strict_1.default.deepEqual([
                    beforeRelease.held_minor,
                    beforeRelease.asset_minor,
                    beforeRelease.difference,
                ], ['1250', base.asset_minor, '0']);
                // Reversing a receipt whose journal still waits refuses (claim 7).
                const original = await movements(held.receipt);
                const early = await books.reversal(held, original.map((m) => ({
                    orderLine: held.receiptLines.indexOf(m.source_line_id),
                    movement: m.movement_id,
                    quantity: String(-Number(m.quantity_delta)),
                })), agent_world_js_1.COMPANY);
                // Kept until the hold is released: a red here must leave nothing
                // held for the tests after it, which work on the same item.
                const heldFirst = await strict_1.default
                    .rejects(books.submit(early), { code: REFUSED, message: /Release the original receipt/u }, 'a held receipt was reversed before its release')
                    .then(() => null, (error) => error);
                // No journal dated before the goods arrived.
                await strict_1.default.rejects(release(decided.transaction_id, "clock_timestamp()-interval '3 days'"), /stockAccounting\.releaseBeforeReceipt/u, 'a release was dated before the receipt');
                await release(decided.transaction_id);
                if (heldFirst)
                    throw heldFirst;
                await strict_1.default.rejects(release(decided.transaction_id), /stockAccounting\.notHeld/u);
                strict_1.default.equal(await claims(decided.transaction_id), 1);
                const released = await db.query('SELECT r.entry_id FROM platform.stock_accounting_releases r WHERE transaction_id=$1', [decided.transaction_id]);
                strict_1.default.deepEqual((await lines(released.rows[0].entry_id)).map((l) => [
                    l.side,
                    l.amount,
                ]), [
                    ['D', 1250],
                    ['C', 1250],
                ]);
                const [after] = await reconcile();
                strict_1.default.deepEqual([
                    BigInt(after.fact_minor) - BigInt(base.fact_minor),
                    BigInt(after.asset_minor) - BigInt(base.asset_minor),
                    after.held_minor,
                ], [1250n, 1250n, '0']);
            });
            await t.test('an inactive designated account holds the journal until release', async () => {
                const [base] = await reconcile();
                const put = (active) => db.query('SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$3,$5)', [
                    agent_world_js_1.COMPANY,
                    clearing,
                    'accrued_liability' + clearing.slice(0, 4),
                    CLEARING,
                    active,
                ]);
                await put(false);
                let held;
                try {
                    held = await books
                        .receive([{ quantity: '3', unitCost: '2' }], agent_world_js_1.COMPANY)
                        .catch((error) => strict_1.default.fail('an inactive designated account refused the stock: ' +
                        String(error)));
                }
                finally {
                    await put(true);
                }
                strict_1.default.equal(held.result.outcome, 'succeeded', 'an inactive designated account refused the stock');
                const [decided] = await outcome(held.receipt);
                strict_1.default.deepEqual([decided.disposition, decided.hold_reason, decided.entry_id], ['held', 'missingMap', null], 'an inactive designated account did not hold the journal');
                strict_1.default.equal(await claims(decided.transaction_id), 0);
                await release(decided.transaction_id);
                const [after] = await reconcile();
                strict_1.default.deepEqual([
                    BigInt(after.asset_minor) - BigInt(base.asset_minor),
                    BigInt(after.entitlement_minor) -
                        BigInt(base.entitlement_minor),
                    BigInt(after.held_minor) - BigInt(base.held_minor),
                    after.difference,
                    after.first_movement,
                ], [600n, 600n, 0n, base.difference, base.first_movement], 'a released hold did not book its entitlement');
            });
            await t.test('a full reversal mirrors the stored entry penny for penny', async () => {
                const original = await movements(first.receipt);
                const orderLine = (m) => first.receiptLines.indexOf(m.source_line_id);
                const [base] = await reconcile();
                const partial = await books.reversal(first, [
                    {
                        orderLine: orderLine(original[0]),
                        movement: original[0].movement_id,
                        quantity: '-1',
                    },
                ], agent_world_js_1.COMPANY, 'correction');
                await strict_1.default.rejects(books.submit(partial), { code: 'INVENTORY_STOCK_ACCOUNTING_REFUSED' }, 'a partial reversal reached the books');
                const full = await books.reversal(first, original.map((m) => ({
                    orderLine: orderLine(m),
                    movement: m.movement_id,
                    quantity: String(-Number(m.quantity_delta)),
                })), agent_world_js_1.COMPANY);
                const posted = await books.submit(full);
                strict_1.default.equal(posted.outcome, 'succeeded', JSON.stringify(posted));
                const [mirror] = await outcome(full.recordId);
                const [source] = await outcome(first.receipt);
                strict_1.default.equal(mirror.disposition, 'posted');
                strict_1.default.equal(BigInt(mirror.known_minor), -BigInt(source.known_minor), 'the reversal did not restore the original cents');
                strict_1.default.deepEqual((await lines(mirror.entry_id)).map((l) => [
                    l.n,
                    l.account,
                    l.side,
                    l.amount,
                ]), (await lines(source.entry_id)).map((l) => [
                    l.n,
                    l.account,
                    l.side === 'D' ? 'C' : 'D',
                    l.amount,
                ]));
                const [after] = await reconcile();
                const less = (key) => BigInt(base[key]) - BigInt(after[key]);
                strict_1.default.deepEqual([
                    less('fact_minor'),
                    less('asset_minor'),
                    less('entitlement_minor'),
                    less('clearing_minor'),
                ], Array(4).fill(BigInt(source.known_minor)), 'the reversal did not restore the original cents');
            });
            await t.test('a receipt reversal waits for a bill holding its entitlement (X22 A8)', async () => {
                const received = await books.receive([{ quantity: '2', unitCost: '4' }], agent_world_js_1.COMPANY);
                strict_1.default.equal(received.result.outcome, 'succeeded');
                const original = await movements(received.receipt);
                const full = await books.reversal(received, original.map((m) => ({
                    orderLine: received.receiptLines.indexOf(m.source_line_id),
                    movement: m.movement_id,
                    quantity: String(-Number(m.quantity_delta)),
                })), agent_world_js_1.COMPANY);
                // A bill settling against the entitlement holds its row (no key change, so FK checks pass).
                const bill = await pool.connect();
                let waited = false;
                try {
                    await bill.query('BEGIN');
                    await bill.query('SELECT 1 FROM platform.stock_clearing_entitlements WHERE movement_id=$1 FOR NO KEY UPDATE', [original[0].movement_id]);
                    const holder = (await bill.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
                    const posting = books.submit(full);
                    for (let i = 0; i < 400 && !waited; i += 1) {
                        waited =
                            (await count('SELECT count(*) AS n FROM pg_stat_activity WHERE $1=ANY(pg_blocking_pids(pid))', [holder])) > 0;
                        if (!waited)
                            await (0, promises_1.setTimeout)(50);
                    }
                    await bill.query('ROLLBACK');
                    const posted = await posting;
                    strict_1.default.equal(posted.outcome, 'succeeded', JSON.stringify(posted));
                }
                finally {
                    await bill.query('ROLLBACK').catch(() => undefined);
                    bill.release();
                }
                strict_1.default.ok(waited, 'a receipt reversal did not wait for the entitlement a bill holds');
                strict_1.default.equal(await count('SELECT count(*) AS n FROM platform.stock_clearing_retirements WHERE movement_id=$1', [original[0].movement_id]), 1, 'a mirror did not retire the entitlement');
            });
            await t.test('releasing a held mirror waits for a bill holding a retired entitlement (X22 A8)', async () => {
                // TRAIN-7, INV-BOOKS-RECEIVE confirm ruling item 11: the release
                // side of claim 15. The held mirror's release locks the retired
                // entitlements FOR UPDATE before it writes, so a bill still
                // holding one serializes with it.
                const received = await books.receive([{ quantity: '3', unitCost: '2' }], agent_world_js_1.COMPANY);
                strict_1.default.equal(received.result.outcome, 'succeeded');
                const original = await movements(received.receipt);
                const full = await books.reversal(received, original.map((m) => ({
                    orderLine: received.receiptLines.indexOf(m.source_line_id),
                    movement: m.movement_id,
                    quantity: String(-Number(m.quantity_delta)),
                })), agent_world_js_1.COMPANY);
                await (0, ledger_closed_through_fixture_js_1.setClosedThroughAsOwner)(db, 'UPDATE platform.ledger_companies SET closed_through=current_date+1 WHERE company_id=$1', [agent_world_js_1.COMPANY]);
                try {
                    const posted = await books
                        .submit(full)
                        .catch((error) => strict_1.default.fail('a closed ledger day refused the stock: ' + String(error)));
                    strict_1.default.equal(posted.outcome, 'succeeded', 'a closed ledger day refused the stock');
                }
                finally {
                    await (0, ledger_closed_through_fixture_js_1.setClosedThroughAsOwner)(db, 'UPDATE platform.ledger_companies SET closed_through=NULL WHERE company_id=$1', [agent_world_js_1.COMPANY]);
                }
                const held = (await db.query(`SELECT DISTINCT o.transaction_id,o.disposition FROM platform.stock_accounting_outcomes o
                     JOIN platform.inventory_movement_facts m USING (tenant_id,environment_id,company_id,transaction_id)
                    WHERE m.source_record_id=$1`, [full.recordId])).rows[0];
                strict_1.default.equal(held.disposition, 'held');
                // Asked now, judged after the release: a red here must leave
                // nothing held for the test after it, on the same item.
                const retired = await count('SELECT count(*) AS n FROM platform.stock_clearing_retirements WHERE movement_id=$1', [original[0].movement_id]);
                const bill = await pool.connect();
                let waited = false;
                try {
                    await bill.query('BEGIN');
                    await bill.query('SELECT 1 FROM platform.stock_clearing_entitlements WHERE movement_id=$1 FOR NO KEY UPDATE', [original[0].movement_id]);
                    const holder = (await bill.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
                    const releasing = release(held.transaction_id);
                    for (let i = 0; i < 400 && !waited; i += 1) {
                        waited =
                            (await bill.query('SELECT count(*) AS n FROM pg_stat_activity WHERE $1=ANY(pg_blocking_pids(pid))', [holder])).rows[0].n !== '0';
                        if (!waited)
                            await (0, promises_1.setTimeout)(50);
                    }
                    await bill.query('ROLLBACK');
                    const { rows } = await releasing;
                    strict_1.default.ok(rows[0].entry, 'the held mirror was not released');
                }
                finally {
                    await bill.query('ROLLBACK').catch(() => undefined);
                    bill.release();
                }
                strict_1.default.equal(retired, 1, 'a mirror did not retire the entitlement');
                strict_1.default.ok(waited, 'releasing a held mirror did not wait for the entitlement a bill holds');
            });
            await t.test('a held mirror retires the entitlement at once and books at release', async () => {
                const received = await books.receive([
                    { quantity: '4', unitCost: '1.25' },
                    { quantity: '1', unitCost: '7' },
                ], agent_world_js_1.COMPANY);
                strict_1.default.equal(received.result.outcome, 'succeeded');
                const [source] = await outcome(received.receipt);
                const [base] = await reconcile();
                const original = await movements(received.receipt);
                const full = await books.reversal(received, original.map((m) => ({
                    orderLine: received.receiptLines.indexOf(m.source_line_id),
                    movement: m.movement_id,
                    quantity: String(-Number(m.quantity_delta)),
                })), agent_world_js_1.COMPANY);
                await (0, ledger_closed_through_fixture_js_1.setClosedThroughAsOwner)(db, 'UPDATE platform.ledger_companies SET closed_through=current_date+1 WHERE company_id=$1', [agent_world_js_1.COMPANY]);
                try {
                    const posted = await books
                        .submit(full)
                        .catch((error) => strict_1.default.fail('a closed ledger day refused the stock: ' + String(error)));
                    strict_1.default.equal(posted.outcome, 'succeeded', 'a closed ledger day refused the stock');
                }
                finally {
                    await (0, ledger_closed_through_fixture_js_1.setClosedThroughAsOwner)(db, 'UPDATE platform.ledger_companies SET closed_through=NULL WHERE company_id=$1', [agent_world_js_1.COMPANY]);
                }
                const mirror = (await db.query(`SELECT DISTINCT o.transaction_id,o.disposition,o.hold_reason,o.mirror_of FROM platform.stock_accounting_outcomes o
                     JOIN platform.inventory_movement_facts m USING (tenant_id,environment_id,company_id,transaction_id)
                    WHERE m.source_record_id=$1`, [full.recordId])).rows[0];
                strict_1.default.deepEqual([mirror.disposition, mirror.hold_reason, mirror.mirror_of], ['held', 'ledgerClosed', source.transaction_id]);
                strict_1.default.equal(await claims(mirror.transaction_id), 0);
                // Retired at once: no bill can claim goods already reversed; GRNI waits for the release.
                const [heldNow] = await reconcile();
                strict_1.default.equal(BigInt(base.entitlement_minor) -
                    BigInt(heldNow.entitlement_minor), BigInt(source.known_minor), 'a held mirror left the entitlement open');
                strict_1.default.deepEqual([
                    heldNow.clearing_minor,
                    BigInt(heldNow.held_minor) - BigInt(base.held_minor),
                    heldNow.first_movement,
                ], [
                    base.clearing_minor,
                    -BigInt(source.known_minor),
                    base.first_movement,
                ], 'a held mirror did not hold its negated cents');
                const { rows } = await release(mirror.transaction_id);
                strict_1.default.deepEqual((await lines(rows[0].entry)).map((l) => [
                    l.n,
                    l.account,
                    l.side,
                    l.amount,
                ]), (await lines(source.entry_id)).map((l) => [
                    l.n,
                    l.account,
                    l.side === 'D' ? 'C' : 'D',
                    l.amount,
                ]));
                const [after] = await reconcile();
                const less = (key) => BigInt(base[key]) - BigInt(after[key]);
                strict_1.default.deepEqual([
                    less('fact_minor'),
                    less('asset_minor'),
                    less('entitlement_minor'),
                    less('clearing_minor'),
                    BigInt(after.held_minor) - BigInt(base.held_minor),
                    after.first_movement,
                ], [
                    ...Array(4).fill(BigInt(source.known_minor)),
                    0n,
                    base.first_movement,
                ], 'a released mirror did not restore the original cents');
            });
            await t.test('reconcile names a one-cent change in a stored component', async () => {
                // The movement reconcile orders first, so no later movement can mask it.
                const [movement] = (await db.query('SELECT movement_id FROM platform.inventory_movement_facts WHERE source_record_id=$1 ORDER BY effective_at,recorded_at,movement_id LIMIT 1', [first.receipt])).rows;
                await db.query('BEGIN');
                try {
                    await db.query('ALTER TABLE platform.inventory_cost_components DISABLE TRIGGER inventory_component_immutable');
                    const [base] = await reconcile();
                    await db.query('UPDATE platform.inventory_cost_components SET minor_delta=minor_delta+1 WHERE movement_id=$1', [movement.movement_id]);
                    const [row] = await reconcile();
                    strict_1.default.deepEqual([
                        row.first_movement,
                        BigInt(row.difference) - BigInt(base.difference),
                    ], [movement.movement_id, 1n], 'reconcile missed a one-cent component change');
                }
                finally {
                    await db.query('ROLLBACK');
                }
            });
            await t.test('reconcile names a wrong entitlement on one movement when totals agree', async () => {
                const [high, low] = (await entitlements(first.receipt)).sort((x, y) => Number(y.amount_minor) - Number(x.amount_minor));
                await db.query('BEGIN');
                try {
                    await db.query('ALTER TABLE platform.stock_clearing_entitlements DISABLE TRIGGER immutable');
                    // 80.00 and 1.00 booked; the rights say 79.99 and 1.01. Totals still agree.
                    await db.query('UPDATE platform.stock_clearing_entitlements SET amount_minor=amount_minor+(CASE WHEN movement_id=$1 THEN -1 ELSE 1 END) WHERE movement_id IN ($1,$2)', [high.movement_id, low.movement_id]);
                    const [row] = await reconcile();
                    strict_1.default.ok(row.first_movement !== null &&
                        [high.movement_id, low.movement_id].includes(row.first_movement), 'reconcile missed a wrong entitlement amount');
                    await db.query('ROLLBACK');
                    await db.query('BEGIN');
                    await db.query('ALTER TABLE platform.stock_clearing_entitlements DISABLE TRIGGER immutable');
                    // The right points at the inventory account: its clearing line is not that account.
                    // The movement reconcile orders first, so no later movement can mask it.
                    const earliest = (await db.query('SELECT movement_id FROM platform.inventory_movement_facts WHERE source_record_id=$1 ORDER BY effective_at,recorded_at,movement_id LIMIT 1', [first.receipt])).rows[0].movement_id;
                    await db.query('UPDATE platform.stock_clearing_entitlements SET clearing_account_id=$2 WHERE movement_id=$1', [earliest, asset]);
                    const [moved] = await reconcile();
                    strict_1.default.equal(moved.first_movement, earliest, 'reconcile missed an entitlement on the wrong clearing account');
                }
                finally {
                    await db.query('ROLLBACK');
                }
            });
            await t.test('the writer digest is the 0103 digest byte for byte', async () => {
                // Every stock entry so far: posting kind, the provenance the stock adapter sends.
                const stock = await db.query(`SELECT entry_id,jsonb_build_object('sourceTypeId',source_type_id,'recordId',record_id,
                   'sourceHeaderRevision',source_header_revision,'sourceLineSetVersion',source_line_set_version,
                   'ruleId',rule_id,'ruleVersion',rule_version,'reasonCode',reason_code) AS provenance
                   FROM platform.ledger_entries WHERE company_id=$1 AND source_type_id='northstar.stock:transaction'`, [agent_world_js_1.COMPANY]);
                strict_1.default.ok(stock.rows.length >= 5);
                for (const entry of stock.rows) {
                    const [row] = (await db.query(DIGEST_0103, [
                        entry.entry_id,
                        entry.provenance,
                    ])).rows;
                    strict_1.default.equal(row.stored, row.golden, 'the writer digest changed');
                }
                // A manual entry: the role is the stored account's, not the caller's (the accepted normalisation).
                await db.query('BEGIN');
                try {
                    const cash = (0, node_crypto_1.randomUUID)(), spend = (0, node_crypto_1.randomUUID)();
                    for (const [id, kind] of [
                        [cash, 'cash'],
                        [spend, 'expense'],
                    ])
                        await db.query('SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$3,true)', [
                            agent_world_js_1.COMPANY,
                            id,
                            kind + id.slice(0, 4),
                            'northstar.ledger:role.' + kind,
                        ]);
                    const provenance = {
                        operationReceiptId: (0, node_crypto_1.randomUUID)(),
                        entryOrdinal: 1,
                    };
                    const written = await db.query("SELECT north_star_internal.ledger_write_entry($1,$2,'manual',$3,'CAD',$4,$5,NULL) AS entry", [
                        (0, node_crypto_1.randomUUID)(),
                        agent_world_js_1.COMPANY,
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
                    ]);
                    const [row] = (await db.query(DIGEST_0103, [
                        written.rows[0].entry,
                        provenance,
                    ])).rows;
                    strict_1.default.equal(row.stored, row.golden, 'the writer digest changed');
                }
                finally {
                    await db.query('ROLLBACK');
                }
            });
            await t.test('a second claim issuer appends its arm to the claim view', async () => {
                const columns = async () => (await db.query(`SELECT attname AS name,format_type(atttypid,atttypmod) AS type FROM pg_attribute
                      WHERE attrelid='north_star_internal.ledger_claimed_origins'::regclass AND attnum>0 ORDER BY attnum`)).rows.map((c) => `${c.name} ${c.type}`);
                const shape = [
                    'tenant_id uuid',
                    'environment_id uuid',
                    'company_id uuid',
                    'release_id uuid',
                    'claimed_xact xid8',
                    'original_entry_id uuid',
                    'inputs_digest text',
                ];
                strict_1.default.deepEqual(await columns(), shape);
                await db.query('BEGIN');
                try {
                    const current = (await db.query("SELECT pg_get_viewdef('north_star_internal.ledger_claimed_origins'::regclass) AS body")).rows[0].body
                        .trim()
                        .replace(/;$/u, '');
                    await db.query(`CREATE SCHEMA books_arm;
                  CREATE TABLE books_arm.claims AS SELECT * FROM platform.stock_books_claims WITH NO DATA;
                  CREATE OR REPLACE VIEW north_star_internal.ledger_claimed_origins AS ${current}
                    UNION ALL SELECT tenant_id,environment_id,company_id,release_id,claimed_xact,original_entry_id,inputs_digest
                      FROM books_arm.claims;`);
                    strict_1.default.deepEqual(await columns(), shape);
                }
                finally {
                    await db.query('ROLLBACK');
                }
            });
            await t.test('every stock refusal has its wording', () => {
                for (const [code, words] of [
                    ['stockAccounting.costChanged', /cost changed/u],
                    ['stockAccounting.notHeld', /not waiting/u],
                    ['stockAccounting.releaseBeforeReceipt', /on or after the day/u],
                    ['stockAccounting.negativePolicy', /refuse negative stock/u],
                ]) {
                    const translated = (0, inventory_posting_service_js_1.translateInventoryPostingError)(Object.assign(new Error(code), { code: 'P0001' }));
                    strict_1.default.equal(translated.code, REFUSED, code);
                    strict_1.default.match(translated.message ?? '', words, code);
                }
            });
            await t.test('an enrolled company keeps negative stock refused', async () => {
                const changed = db.query("UPDATE platform.inventory_posting_configurations SET negative_stock='allowWithFlag',revision=revision+1 WHERE (tenant_id,environment_id,legal_entity_id)=($1,$2,$3)", [...keys, agent_world_js_1.COMPANY]);
                await strict_1.default.rejects(changed, /stockAccounting\.negativePolicy/u, 'an enrolled company allowed negative stock');
            });
            await t.test('a manual journal still cannot touch the designated inventory account', async () => {
                await strict_1.default.rejects(db.query("SELECT north_star_internal.ledger_write_entry($1,$2,'manual',$3,'CAD',$4,$5,NULL)", [
                    (0, node_crypto_1.randomUUID)(),
                    agent_world_js_1.COMPANY,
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
                    { operationReceiptId: (0, node_crypto_1.randomUUID)(), entryOrdinal: 1 },
                ]), /ledger\.originClaimRequired/u);
            });
            await t.test('reconcile reads one company only', async () => {
                const other = (0, node_crypto_1.randomUUID)();
                const [base] = await reconcile();
                const created = await w.world.invoke('legal_entity_create', {
                    recordId: other,
                    relations: {},
                    values: {
                        [w.field('legal_entity_name')]: 'Other books company',
                        [w.field('legal_entity_code')]: 'BOOKS-OTHER',
                        [w.field('legal_entity_is_default')]: false,
                        [w.field('legal_entity_status')]: w.ns + 'option.legal_entity_status_active',
                    },
                });
                strict_1.default.equal(created.outcome, 'succeeded', JSON.stringify(created));
                await runtime.entry.run(manager, (view) => (0, composed_application_runtime_js_1.provisionInventoryScope)(pool, runtime.identity, view.release.contentHash, {
                    ...composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE,
                    legalEntityId: other,
                    entityCode: 'BOOKS-OTHER',
                    entityName: 'Other books company',
                }));
                const policy = (value) => db.query('UPDATE platform.inventory_posting_configurations SET negative_stock=$4,revision=revision+1 WHERE (tenant_id,environment_id,legal_entity_id)=($1,$2,$3)', [...keys, other, value]);
                await policy('allowWithFlag');
                await strict_1.default.rejects(enrol(other), /stockAccounting\.negativePolicy/u, 'a company allowing negative stock enrolled');
                await policy('reject');
                await designate(other);
                const received = await books.receive([{ quantity: '2', unitCost: '3' }], other);
                strict_1.default.equal(received.result.outcome, 'succeeded', JSON.stringify(received.result));
                const [mine] = await reconcile();
                strict_1.default.deepEqual([mine.fact_minor, mine.asset_minor], [base.fact_minor, base.asset_minor], "reconcile counted another company's stock");
                strict_1.default.deepEqual((await reconcile(other)).map((r) => [
                    r.fact_minor,
                    r.asset_minor,
                    r.difference,
                ]), [['600', '600', '0']]);
            });
        }
        finally {
            db.release();
        }
    }, false, 'enrol');
});
