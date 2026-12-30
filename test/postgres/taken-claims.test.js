"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-192 (estimate 6 s)
/**
 * BILL-TAKEN-1: the database's own rules for a billed stock quantity (supplied_quantity_claims),
 * called directly as the runtime role, so no check of the page or the press
 * can hide a missing one. Movements, receipts and issue grants are written as
 * the test owner; every rule is asked through the two functions every
 * supplier must use (`open_item_supply_lines`, `open_item_mark_supplied`).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const node_path_1 = require("node:path");
const migrations_js_1 = require("../../packages/postgres-provider/src/migrations.js");
const postgres_js_1 = require("../helpers/postgres.js");
const SUPPLIER = 'northstar.docgen:capability.generate';
const OTHER_SUPPLIER = 'northstar.billing:capability.generate';
const OPERATION = 'northstar.app:operation.press';
const DAY = '2026-01-05';
function world(pool) {
    const tenant = (0, node_crypto_1.randomUUID)(), environment = (0, node_crypto_1.randomUUID)(), principal = (0, node_crypto_1.randomUUID)(), company = (0, node_crypto_1.randomUUID)();
    const setUp = async () => {
        await pool.query('INSERT INTO platform.tenants(id,slug) VALUES ($1,$2)', [
            tenant,
            `t${tenant.slice(0, 8)}`,
        ]);
        await pool.query("INSERT INTO platform.environments(tenant_id,id,slug) VALUES ($1,$2,'main')", [tenant, environment]);
    };
    /** Written past foreign keys: only the rows the rules read are needed. */
    const asOwner = async (client, run) => {
        await client.query('SET LOCAL session_replication_role = replica');
        await run();
        await client.query('SET LOCAL session_replication_role = origin');
    };
    const transaction = async (run, beforeCommit) => {
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            await client.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)", [tenant, environment, principal]);
            const value = await run(client);
            await beforeCommit?.();
            await client.query('COMMIT');
            return value;
        }
        catch (error) {
            await client.query('ROLLBACK');
            throw error;
        }
        finally {
            client.release();
        }
    };
    /** Stock out of a slip line (negative) or back to it (positive). */
    const move = async (line, delta, of = company) => transaction((client) => asOwner(client, () => client.query(`INSERT INTO platform.inventory_movement_facts(tenant_id,environment_id,company_id,movement_id,transaction_id,
             operation_id,source_entity_id,source_record_id,source_line_entity_id,source_line_id,source_revision,effect,
             disposition,item_id,location_id,base_unit_id,quantity_delta,effective_at,recorded_at,business_day,reversal_of_movement_id)
           VALUES ($1,$2,$3,$4,$5,'x:operation.move','x:entity.slip',$6,'x:entity.slip_line',$7,1,
             CASE WHEN $8::numeric < 0 THEN 'issue' ELSE 'return' END,'quantityOnly',$9,$10,'EA',$8,now(),now(),$11,
             CASE WHEN $8::numeric < 0 THEN NULL ELSE $12::uuid END)`, [
        tenant,
        environment,
        of,
        (0, node_crypto_1.randomUUID)(),
        (0, node_crypto_1.randomUUID)(),
        (0, node_crypto_1.randomUUID)(),
        line,
        delta,
        (0, node_crypto_1.randomUUID)(),
        (0, node_crypto_1.randomUUID)(),
        DAY,
        (0, node_crypto_1.randomUUID)(),
    ])));
    const row = (claim) => ({
        legalEntityId: company,
        itemId: claim.item ?? (0, node_crypto_1.randomUUID)(),
        lineId: claim.line ?? (0, node_crypto_1.randomUUID)(),
        lineRevision: 1,
        counterpartyId: principal,
        currency: 'CAD',
        // Never the reason a second claim refuses: every key differs.
        supplyKey: JSON.stringify(['key', (0, node_crypto_1.randomUUID)()]),
        sources: [
            { entityId: 'x:entity.order_line', recordId: claim.origin, revision: 1 },
        ],
        earnedThrough: DAY,
        consumeOnce: true,
        ...(claim.slipLine && {
            quantityLineId: claim.slipLine,
            originLineId: claim.origin,
            quantity: claim.quantity,
            amountMinor: '100',
        }),
    });
    /** One accepted press, as the runtime role. */
    const supply = async (claims, { withdrawn = [], supplier = SUPPLIER, beforeCommit = undefined, } = {}) => {
        const rows = claims.map(row);
        await transaction(async (client) => {
            const request = (0, node_crypto_1.randomUUID)();
            await asOwner(client, () => client.query(`INSERT INTO platform.semantic_operation_receipts(tenant_id,environment_id,principal_id,release_id,
             release_content_hash,action_id,idempotency_key,input_digest,mutation_result,invocation_id,correlation_id,
             change_document_id,domain_event_id,outbox_id,recorded_at)
           VALUES ($1,$2,$3,$4,repeat('a',64),$5,$6,repeat('b',64),'{}',$7,$7,$7,$7,$7,now())`, [
                tenant,
                environment,
                principal,
                (0, node_crypto_1.randomUUID)(),
                OPERATION,
                request,
                (0, node_crypto_1.randomUUID)(),
            ]));
            await client.query('SET LOCAL ROLE north_star_runtime');
            await client.query('SELECT platform.open_item_supply_lines($1,$2,$3,$4::jsonb,$5::uuid[])', [supplier, OPERATION, request, JSON.stringify(rows), [...withdrawn]]);
        }, beforeCommit);
        return rows.map((r) => r.lineId);
    };
    /** One confirmed issue or void of an item, as the runtime role. */
    const settle = async (capability, item, lines) => transaction(async (client) => {
        const grant = (0, node_crypto_1.randomUUID)();
        await asOwner(client, () => client.query(`INSERT INTO platform.open_item_approval_grants(tenant_id,environment_id,grant_id,capability_id,principal_id,
             human_id,release_id,fence,operation_id,request_key,input,channel,consumed_at,invocation_id,consumed_xact)
           VALUES ($1,$2,$3,$4,$5,$5,$6,1,$7,$6,$8,'UI',now(),$6,pg_current_xact_id())`, [
            tenant,
            environment,
            grant,
            `northstar.openitem:capability.${capability}`,
            principal,
            (0, node_crypto_1.randomUUID)(),
            OPERATION,
            JSON.stringify({ recordId: item }),
        ]));
        await client.query('SET LOCAL ROLE north_star_runtime');
        await client.query('SELECT platform.open_item_mark_supplied($1,$2,$3::uuid[])', [grant, item, lines && [...lines]]);
    });
    const live = async (slipLine) => Number((await pool.query(`SELECT count(*)::text AS n FROM platform.open_item_supplied_lines
            WHERE tenant_id=$1 AND released_at IS NULL AND quantity_line_id=$2`, [tenant, slipLine])).rows[0].n);
    /** Waits until another session of this database waits for a lock. */
    const someoneWaits = async (done) => {
        for (let i = 0; i < 200 && !done(); i += 1) {
            const waiting = await pool.query("SELECT 1 FROM pg_stat_activity WHERE wait_event_type='Lock'");
            if (waiting.rowCount)
                return;
            await new Promise((ready) => setTimeout(ready, 10));
        }
    };
    return {
        company,
        live,
        move,
        settle,
        setUp,
        someoneWaits,
        supply,
        transaction,
    };
}
const refusal = async (run) => {
    try {
        await run;
    }
    catch (error) {
        return error instanceof Error ? error.message : String(error);
    }
    return 'accepted';
};
(0, node_test_1.default)('BILL-TAKEN-1: the database bills a taken quantity once, never more than is out', async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('taken-claims', async ({ pool }) => {
        const admin = await pool.connect();
        try {
            await (0, migrations_js_1.runMigrations)(admin, await (0, migrations_js_1.loadMigrations)((0, node_path_1.resolve)('db/migrations')));
        }
        finally {
            admin.release();
        }
        const w = world(pool);
        await w.setUp();
        const slip = async (quantity) => {
            const line = (0, node_crypto_1.randomUUID)();
            await w.move(line, `-${quantity}`);
            return line;
        };
        await t.test('one slip line has one live bill line', async () => {
            const origin = (0, node_crypto_1.randomUUID)();
            const slipLine = await slip('7');
            const claim = { origin, slipLine, quantity: '7' };
            // Two presses at once: the second waits for the first, then refuses.
            let second;
            let settled = false;
            const [first] = await w.supply([claim], {
                beforeCommit: async () => {
                    second = refusal(w.supply([claim])).finally(() => {
                        settled = true;
                    });
                    await w.someoneWaits(() => settled);
                },
            });
            strict_1.default.equal(await second, 'openItem.supplyDuplicate', 'two presses at once billed one slip line twice');
            // Another bill type's button is another supplier key, the same rule.
            strict_1.default.equal(await refusal(w.supply([claim], { supplier: OTHER_SUPPLIER })), 'openItem.supplyDuplicate');
            strict_1.default.equal(await w.live(slipLine), 1, 'one slip line is billed twice');
            // Withdrawn, the same quantity can be drafted again.
            await w.supply([claim], { withdrawn: [first] });
            strict_1.default.equal(await w.live(slipLine), 1);
        });
        await t.test('a claim is never more than is out', async () => {
            const slipLine = await slip('7');
            const origin = (0, node_crypto_1.randomUUID)();
            strict_1.default.equal(await refusal(w.supply([{ origin, slipLine, quantity: '7.000000001' }])), 'openItem.supplyOverTaken');
            strict_1.default.equal(await refusal(w.supply([{ origin, slipLine: (0, node_crypto_1.randomUUID)(), quantity: '1' }])), 'openItem.supplyOverTaken', 'stock that never moved was billed');
        });
        await t.test('a draft of goods that came back is not issued', async () => {
            const slipLine = await slip('7');
            const item = (0, node_crypto_1.randomUUID)();
            const lines = await w.supply([
                { origin: (0, node_crypto_1.randomUUID)(), slipLine, quantity: '7', item },
            ]);
            await w.move(slipLine, '7');
            strict_1.default.equal(await refusal(w.settle('open_item_issue', item, lines)), 'openItem.supplyOverTaken', 'a bill of goods that came back was issued');
            // Taken off the draft, the item issues without it.
            await w.supply([], { withdrawn: lines });
            await w.settle('open_item_issue', item, []);
        });
        await t.test('goods taken again are not billed while the first bill stands', async () => {
            const origin = (0, node_crypto_1.randomUUID)();
            const first = await slip('7');
            const item = (0, node_crypto_1.randomUUID)();
            const lines = await w.supply([
                { origin, slipLine: first, quantity: '7', item },
            ]);
            await w.settle('open_item_issue', item, lines);
            await w.move(first, '7');
            const again = await slip('7');
            const claim = { origin, slipLine: again, quantity: '7' };
            strict_1.default.equal(await refusal(w.supply([claim])), 'openItem.supplyReturnedUnsettled', 'the same goods were billed twice');
            // Another line of the order is not held by it.
            await w.supply([
                { origin: (0, node_crypto_1.randomUUID)(), slipLine: await slip('1'), quantity: '1' },
            ]);
            await w.settle('open_item_void', item, null);
            await w.supply([claim]);
        });
        await t.test('a line is billed whole or by slip, never both', async () => {
            const origin = (0, node_crypto_1.randomUUID)();
            const [whole] = await w.supply([{ origin }]);
            const claim = { origin, slipLine: await slip('7'), quantity: '7' };
            strict_1.default.equal(await refusal(w.supply([claim])), 'openItem.supplyBilledOtherWay', 'a line billed in full was billed again by slip');
            const [taken] = await w.supply([claim], { withdrawn: [whole] });
            strict_1.default.equal(await refusal(w.supply([{ origin }])), 'openItem.supplyBilledOtherWay', 'a line billed by slip was billed again in full');
            await w.supply([{ origin }], { withdrawn: [taken] });
        });
        await t.test('both ways at once: the second waits, then refuses', async () => {
            const origin = (0, node_crypto_1.randomUUID)();
            const slipLine = await slip('7');
            let second;
            let settled = false;
            await w.supply([{ origin }], {
                beforeCommit: async () => {
                    second = refusal(w.supply([{ origin, slipLine, quantity: '7' }])).finally(() => {
                        settled = true;
                    });
                    await w.someoneWaits(() => settled);
                },
            });
            strict_1.default.equal(await second, 'openItem.supplyBilledOtherWay', 'a whole line and a slip of it were billed at once');
        });
        await t.test('two issues sharing two lines never deadlock', async () => {
            for (let round = 0; round < 12; round += 1) {
                const origins = [(0, node_crypto_1.randomUUID)(), (0, node_crypto_1.randomUUID)()];
                const items = [(0, node_crypto_1.randomUUID)(), (0, node_crypto_1.randomUUID)()];
                const lines = [];
                for (const [k, item] of items.entries())
                    lines.push(await w.supply(await Promise.all((k ? [...origins].reverse() : origins).map(async (origin) => ({
                        origin,
                        slipLine: await slip('1'),
                        quantity: '1',
                        item,
                    })))));
                // A third press redrafts nothing but takes the same two locks.
                strict_1.default.deepEqual(await Promise.all([
                    ...items.map((item, k) => refusal(w.settle('open_item_issue', item, lines[k]))),
                    refusal(w.supply([
                        {
                            origin: origins[1],
                            slipLine: await slip('1'),
                            quantity: '1',
                        },
                        {
                            origin: origins[0],
                            slipLine: await slip('1'),
                            quantity: '1',
                        },
                    ])),
                ]), ['accepted', 'accepted', 'accepted']);
            }
        });
        await t.test('only this company’s movements count', async () => {
            const slipLine = await slip('7');
            await w.move(slipLine, '-5', (0, node_crypto_1.randomUUID)());
            const out = await w.transaction(async (client) => {
                await client.query('SET LOCAL ROLE north_star_runtime');
                return (await client.query('SELECT trim_scale(quantity_out)::text AS quantity FROM north_star_internal.stock_line_out($1,$2)', [w.company, [slipLine]])).rows;
            });
            strict_1.default.deepEqual(out, [{ quantity: '7' }], 'another company’s movement changed what is out');
        });
        await t.test('a claim is never edited, and grants stay narrow', async () => {
            const slipLine = await slip('2');
            const [line] = await w.supply([
                { origin: (0, node_crypto_1.randomUUID)(), slipLine, quantity: '2' },
            ]);
            for (const change of [
                'quantity = 1',
                'amount_minor = 1',
                'origin_line_id = gen_random_uuid()',
                'quantity_line_id = gen_random_uuid()',
            ])
                strict_1.default.equal(await refusal(pool.query(`UPDATE platform.open_item_supplied_lines SET ${change} WHERE line_id=$1`, [line])), 'openItem.suppliedImmutable', change);
            const granted = await pool.query(`SELECT p.proname AS name, array_agg(a.grantee::regrole::text ORDER BY 1) AS roles
           FROM pg_proc p, aclexplode(p.proacl) a
          WHERE p.proname IN ('stock_line_out','open_item_lock_origins') AND a.grantee <> p.proowner
          GROUP BY p.proname`);
            strict_1.default.deepEqual(granted.rows, [
                { name: 'stock_line_out', roles: ['north_star_runtime'] },
            ]);
        });
    });
});
