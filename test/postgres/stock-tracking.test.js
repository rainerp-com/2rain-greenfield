"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-556 (estimate 244 s)
/**
 * LOT-SERIAL-1 (ADR-0016 v2): the tracking number is the fourth
 * member of stock identity, and the posting kernel refuses it in-transaction:
 * a number on an untracked item, a missing number on a tracked one, a lot that
 * is not at the place, a serial received twice or shipped twice, and a serial
 * line that moves other than one. Existing untracked stock posts and reads as
 * before (v1, "Not tracked").
 *
 * Review fixes: the company switch "Track lots and serial numbers" (the door,
 * owner only, one-way); one canonical form of a number; the Tracking mode fixed
 * once the item has stock history, with the kernel failing closed if history
 * and mode ever disagree; serial transfers post; a tracked balance refuses
 * whatever the negative-stock dial says; the command's number must be the
 * reviewed line's.
 *
 * Each claim is its own subtest on its own item, so each expected-red control
 * kills exactly one subtest and names its refusal code.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const contracts_js_1 = require("../../packages/domain/src/inventory/contracts.js");
const fulfillment_js_1 = require("../../packages/postgres-provider/src/fulfillment.js");
const inventory_posting_error_js_1 = require("../../packages/postgres-provider/src/inventory-posting-error.js");
const inventory_write_invariants_js_1 = require("../../packages/postgres-provider/src/inventory-write-invariants.js");
const inventory_reconciliation_service_js_1 = require("../../packages/postgres-provider/src/inventory-reconciliation-service.js");
const module_runtime_interpreter_js_1 = require("../../packages/postgres-provider/src/module-runtime-interpreter.js");
const stock_tracking_switch_js_1 = require("../../packages/postgres-provider/src/stock-tracking-switch.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const governed_storage_target_js_1 = require("../helpers/governed-storage-target.js");
const order_entry_fixture_js_1 = require("../helpers/order-entry-fixture.js");
const stock_tracking_owner_js_1 = require("../helpers/stock-tracking-owner.js");
const ns = 'northstar.app';
const OTHER_PLACE = '71000000-0000-4000-8000-000000000023';
/** The posting is refused with exactly `code`. */
const refusal = (code) => (error) => {
    strict_1.default.ok(error instanceof inventory_posting_error_js_1.InventoryPostingError, `expected ${code}, got ${String(error)}`);
    strict_1.default.equal(error.code, code, `expected ${code}, got ${error.code}`);
    return true;
};
function canonical(value) {
    const text = String(value);
    return /^-?\d+\.\d+$/u.test(text)
        ? text.replace(/(\.\d*?[1-9])0+$|\.0+$/u, '$1')
        : text;
}
async function world(fixture) {
    const target = await (0, governed_storage_target_js_1.governedStorageTarget)();
    const entity = (local) => target.entities.find((value) => value.entityId === `${ns}:entity.${local}`);
    const movement = entity('inventory_movement');
    const line = entity('inventory_transaction_line');
    const item = entity('item');
    const column = (name) => (0, fulfillment_js_1.fulfillmentColumn)(movement, `inventory_movement_${name}`);
    const tenant = fixture.app.runtime.identity.tenantId;
    const environment = fixture.app.runtime.identity.environmentId;
    const scope = [tenant, environment, fixture.scope];
    /** Read from PostgreSQL directly: the ledger is the only truth. */
    const balance = async (itemId, place, tracking) => canonical((await fixture.pool.query(`SELECT coalesce(sum(${column('quantity_delta')}), 0)::text AS quantity
             FROM ${(0, fulfillment_js_1.fulfillmentTable)(movement)}
            WHERE tenant_id = $1 AND environment_id = $2
              AND ${movement.legalEntity.column} = $3
              AND ${column('item_id')} = $4 AND ${column('location_id')} = $5
              AND ${column('tracking_number')} IS NOT DISTINCT FROM $6`, [...scope, itemId, place, tracking])).rows[0].quantity);
    const stamps = async (document) => (await fixture.pool.query(`SELECT ${column('tracking_number')} AS tracking,
                ${column('stock_dimension_set_version')} AS version
           FROM ${(0, fulfillment_js_1.fulfillmentTable)(movement)}
          WHERE tenant_id = $1 AND environment_id = $2
            AND ${movement.legalEntity.column} = $3
            AND ${column('source_id')} = $4
          ORDER BY ${column('quantity_delta')}`, [...scope, document])).rows.map((row) => ({
        tracking: row.tracking,
        version: row.version.split(':option.stock_dimension_set_version_')[1],
    }));
    const movementCount = async () => Number((await fixture.pool.query(`SELECT count(*)::text AS count FROM ${(0, fulfillment_js_1.fulfillmentTable)(movement)}
            WHERE tenant_id = $1 AND environment_id = $2`, scope.slice(0, 2))).rows[0].count);
    const tracking = (mode) => `${ns}:option.item_tracking_${mode}`;
    const newItem = async (mode, sku) => await fixture.create('item', {
        sku,
        name: `Tracked specimen ${sku}`,
        base_unit: 'EA',
        tracking: tracking(mode),
    }, {}, false);
    const setTracking = (itemId, revision, mode) => fixture.invoke('item_update', {
        recordId: itemId,
        expectedRevision: revision,
        patch: { [`${ns}:field.item_tracking`]: tracking(mode) },
    });
    /** A stock document as the editor saves one, each line with its number. */
    const document = async (type, itemId, lines) => {
        const recordId = (0, node_crypto_1.randomUUID)();
        const header = await fixture.create('inventory_transaction', {
            actor_id: 'stock-tracking-test',
            effective_at: new Date().toISOString(),
            recorded_at: new Date().toISOString(),
            reason_code: 'COUNTED',
            reason_narrative: 'LOT-SERIAL-1 specimen',
            source_type: 'inventoryTransaction',
            source_id: recordId,
            state: `${ns}:option.inventory_transaction_state_draft`,
            type: `${ns}:option.inventory_transaction_type_${type}`,
        }, {}, true, recordId);
        const lineIds = [];
        for (const [index, [from, to, quantity, number]] of lines.entries())
            lineIds.push((await fixture.create('inventory_transaction_line', {
                from_location_id: from,
                to_location_id: to,
                item_id: itemId,
                line_number: String(index + 1),
                quantity,
                unit_id: 'EA',
                ...(number === undefined ? {} : { tracking_number: number }),
            }, { transaction: recordId })).recordId);
        return { recordId, revision: header.revision, lineIds };
    };
    const post = async (type, itemId, lines) => {
        const draft = await document(type, itemId, lines);
        return {
            draft,
            run: () => fixture.invoke('inventory_transaction_post', { recordId: draft.recordId, expectedRevision: draft.revision }, (0, node_crypto_1.randomUUID)()),
        };
    };
    const posted = async (type, itemId, lines) => {
        const { draft, run } = await post(type, itemId, lines);
        const result = await run();
        strict_1.default.equal(result.outcome, 'succeeded');
        return draft.recordId;
    };
    /**
     * A refused Post writes no movement anywhere. A Post that commits instead
     * fails with "<code> was not refused" -- the text each control expects.
     */
    const refused = async (code, type, itemId, lines) => {
        const before = await movementCount();
        const { run } = await post(type, itemId, lines);
        let outcome;
        try {
            outcome = await run();
        }
        catch (error) {
            refusal(code)(error);
            strict_1.default.equal(await movementCount(), before, `${code} wrote nothing`);
            return;
        }
        strict_1.default.fail(`${code} was not refused (outcome ${JSON.stringify(outcome.outcome)})`);
    };
    /** An item write refused by the item's own invariant, with its sentence. */
    const itemRefused = async (sentence, write, label) => {
        try {
            await write();
        }
        catch (error) {
            strict_1.default.ok(error instanceof module_runtime_interpreter_js_1.ModuleRuntimeInterpreterError, `${label}: expected a write refusal, got ${String(error)}`);
            strict_1.default.equal(error.code, 'MODULE_OPERATION_PRECONDITION_REFUSED');
            strict_1.default.equal(error.message.includes(sentence), true, error.message);
            return;
        }
        strict_1.default.fail(`${label} was not refused`);
    };
    const staffScope = { tenantId: tenant, environmentId: environment };
    /** An active staff account: the owner seat, or a colleague with every grant. */
    const principal = (roleKey) => (0, stock_tracking_owner_js_1.seatStaffAccount)(fixture.pool, staffScope, roleKey);
    const enable = (who, company, confirmation) => (0, stock_tracking_owner_js_1.switchStockTracking)(fixture.pool, staffScope, who, company, confirmation);
    const setNegativeStock = (mode) => fixture.pool.query('UPDATE platform.inventory_posting_configurations SET negative_stock=$4,revision=revision+1 WHERE (tenant_id,environment_id,legal_entity_id)=($1,$2,$3)', [...scope, mode]);
    const lineTable = (0, fulfillment_js_1.fulfillmentTable)(line);
    const lineTracking = (0, fulfillment_js_1.fulfillmentColumn)(line, 'inventory_transaction_line_tracking_number');
    const itemTable = (0, fulfillment_js_1.fulfillmentTable)(item);
    const itemTracking = (0, fulfillment_js_1.fulfillmentColumn)(item, 'item_tracking');
    return {
        balance,
        enable,
        itemRefused,
        itemTable,
        itemTracking,
        lineItem: (0, fulfillment_js_1.fulfillmentColumn)(line, 'inventory_transaction_line_item_id'),
        lineTable,
        lineTracking,
        movementCount,
        newItem,
        post,
        posted,
        principal,
        refused,
        scope: [tenant, environment],
        setNegativeStock,
        setTracking,
        stamps,
        target,
    };
}
(0, node_test_1.default)('LOT-SERIAL-1 tracked stock', { timeout: 900_000 }, async (t) => {
    await (0, order_entry_fixture_js_1.withOrderEntryFixture)(async (fixture) => {
        const w = await world(fixture);
        const main = fixture.location;
        const owner = await w.principal('staff-owner');
        const clerk = await w.principal('everything');
        await t.test('LOT-SERIAL-1 door, items: no item takes a tracking mode until the owner turns tracking on', async () => {
            // Off everywhere: no item can be given a tracking mode.
            await w.itemRefused(inventory_write_invariants_js_1.ITEM_TRACKING_SWITCH_OFF_REFUSAL, () => w.newItem('batch', 'DOOR-OFF'), 'item set to By batch while the switch is off');
            // Only the owner seat: not a colleague whose role holds every
            // permission there is, not an AI employee put in the owner's role.
            const robot = (0, node_crypto_1.randomUUID)();
            await fixture.pool.query(`INSERT INTO platform.ai_employee_accounts(tenant_id,environment_id,principal_id,display_name,created_by) VALUES ($1,$2,$3,'Assistant',$4)`, [...w.scope, robot, owner]);
            await fixture.pool.query(`INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
           SELECT tenant_id,environment_id,gen_random_uuid(),$3,role_id,NULL FROM platform.current_policy_memberships
            WHERE (tenant_id,environment_id,principal_id)=($1,$2,$4)`, [...w.scope, robot, owner]);
            await strict_1.default.rejects(w.enable(robot, fixture.scope, contracts_js_1.STOCK_TRACKING_SETTING.confirmation), (error) => error instanceof stock_tracking_switch_js_1.StockTrackingSwitchRefusal &&
                error.code === 'STOCK_TRACKING_DENIED');
            // Only for a company of this environment.
            await strict_1.default.rejects(w.enable(owner, (0, node_crypto_1.randomUUID)(), contracts_js_1.STOCK_TRACKING_SETTING.confirmation), (error) => error instanceof stock_tracking_switch_js_1.StockTrackingSwitchRefusal &&
                error.code === 'STOCK_TRACKING_COMPANY_UNKNOWN');
            // And only with the sentence word for word.
            await strict_1.default.rejects(w.enable(clerk, fixture.scope, contracts_js_1.STOCK_TRACKING_SETTING.confirmation), (error) => error instanceof stock_tracking_switch_js_1.StockTrackingSwitchRefusal &&
                error.code === 'STOCK_TRACKING_DENIED');
            await strict_1.default.rejects(w.enable(owner, fixture.scope, 'yes'), (error) => error instanceof stock_tracking_switch_js_1.StockTrackingSwitchRefusal &&
                error.code === 'STOCK_TRACKING_CONFIRMATION_REQUIRED');
        });
        await t.test('LOT-SERIAL-1 door, postings: no numbered movement posts in a company whose switch is off', async () => {
            // On for ANOTHER company: items may now be tracked, but this
            // company's postings still refuse a number.
            const other = await fixture.create('legal_entity', {
                code: 'TRACK-OTHER',
                name: 'Another company',
                status: `${ns}:option.legal_entity_status_active`,
                is_default: false,
            }, {}, false);
            await w.enable(owner, other.recordId, contracts_js_1.STOCK_TRACKING_SETTING.confirmation);
            const batch = await w.newItem('batch', 'DOOR-A');
            let first;
            try {
                await w.refused('INVENTORY_TRACKING_SWITCH_OFF', 'adjustment', batch.recordId, [[null, main, '1', 'L-DOOR']]);
            }
            finally {
                // On here (whatever happened above, so later claims stand alone).
                first = await w.enable(owner, fixture.scope, contracts_js_1.STOCK_TRACKING_SETTING.confirmation);
            }
            strict_1.default.equal(await w.enable(owner, fixture.scope, contracts_js_1.STOCK_TRACKING_SETTING.confirmation), first, 'a second enable changes nothing');
            await w.posted('adjustment', batch.recordId, [
                [null, main, '1', 'L-DOOR'],
            ]);
            // One-way: not even the database owner can take it back.
            await strict_1.default.rejects(fixture.pool.query('DELETE FROM platform.stock_tracking_switches WHERE company_id = $1', [fixture.scope]), /STOCK_TRACKING_SWITCH_ONE_WAY/u);
        });
        await t.test('LOT-SERIAL-1 untracked: posts v1 as before and refuses a number', async () => {
            const before = await w.balance(fixture.item, main, null);
            const plain = await w.posted('adjustment', fixture.item, [
                [main, null, '-1'],
            ]);
            strict_1.default.deepEqual(await w.stamps(plain), [
                { tracking: null, version: 'v1' },
            ]);
            strict_1.default.equal(await w.balance(fixture.item, main, null), canonical(String(Number(before) - 1)));
            // A cleared field (empty text) is no number.
            await w.posted('adjustment', fixture.item, [[null, main, '1', '']]);
            await w.refused('INVENTORY_TRACKING_NUMBER_NOT_TRACKED', 'adjustment', fixture.item, [[null, main, '1', 'L-1']]);
        });
        await t.test('LOT-SERIAL-1 required: a tracked item refuses a movement without a number', async () => {
            const batch = (await w.newItem('batch', 'REQ-A')).recordId;
            await w.refused('INVENTORY_TRACKING_NUMBER_REQUIRED', 'adjustment', batch, [[null, main, '1']]);
        });
        await t.test('LOT-SERIAL-1 stamp: a numbered movement is stamped v2', async () => {
            const batch = (await w.newItem('batch', 'STAMP-A')).recordId;
            const received = await w.posted('adjustment', batch, [
                [null, main, '10', 'L-17'],
                [null, main, '5', 'L-18'],
            ]);
            strict_1.default.deepEqual(await w.stamps(received), [
                { tracking: 'L-18', version: 'v2' },
                { tracking: 'L-17', version: 'v2' },
            ], 'stamped v2, not v1');
        });
        await t.test('LOT-SERIAL-1 lot: a lot that is not there, or short, refuses though the item has enough', async () => {
            const batch = (await w.newItem('batch', 'LOT-A')).recordId;
            await w.posted('adjustment', batch, [
                [null, main, '10', 'L-17'],
                [null, main, '5', 'L-18'],
            ]);
            await w.refused('INVENTORY_STOCK_NEGATIVE', 'adjustment', batch, [
                [main, null, '-1', 'L-99'],
            ]);
            await w.refused('INVENTORY_STOCK_NEGATIVE', 'adjustment', batch, [
                [main, null, '-6', 'L-18'],
            ]);
            await w.posted('adjustment', batch, [[main, null, '-3', 'L-17']]);
            // A transfer moves the lot it names, out and in.
            await w.posted('transfer', batch, [[main, OTHER_PLACE, '2', 'L-17']]);
            strict_1.default.equal(await w.balance(batch, main, 'L-17'), '5');
            strict_1.default.equal(await w.balance(batch, OTHER_PLACE, 'L-17'), '2');
            strict_1.default.equal(await w.balance(batch, main, 'L-18'), '5');
            await w.refused('INVENTORY_STOCK_NEGATIVE', 'transfer', batch, [
                [OTHER_PLACE, main, '3', 'L-17'],
            ]);
        });
        await t.test('LOT-SERIAL-1 dial: a tracked balance refuses below zero even when the company allows negative stock', async () => {
            const batch = (await w.newItem('batch', 'DIAL-A')).recordId;
            await w.posted('adjustment', batch, [[null, main, '2', 'L-1']]);
            await w.setNegativeStock('allow');
            try {
                // The dial is live: untracked stock may now go below zero ...
                const plain = (await w.newItem('none', 'DIAL-PLAIN')).recordId;
                await w.posted('adjustment', plain, [[main, null, '-1']]);
                // ... a lot never may.
                await w.refused('INVENTORY_STOCK_NEGATIVE', 'adjustment', batch, [
                    [main, null, '-3', 'L-1'],
                ]);
            }
            finally {
                await w.setNegativeStock('reject');
            }
        });
        await t.test('LOT-SERIAL-1 unit quantity: a serial line moves exactly one, never two or a half', async () => {
            const unit = (await w.newItem('unit', 'QTY-A')).recordId;
            // A half first: neither the on-hand-once bound nor the negative check
            // sees it, so the unit-quantity rule is its only guard.
            await w.refused('INVENTORY_TRACKING_UNIT_QUANTITY', 'adjustment', unit, [[null, main, '0.5', 'S-HALF']]);
            await w.refused('INVENTORY_TRACKING_UNIT_QUANTITY', 'adjustment', unit, [[null, main, '2', 'S-002']]);
        });
        await t.test('LOT-SERIAL-1 serial: received twice, here or elsewhere, or shipped twice, refuses', async () => {
            const unit = (await w.newItem('unit', 'SER-A')).recordId;
            await w.posted('adjustment', unit, [[null, main, '1', 'S-001']]);
            await w.refused('INVENTORY_TRACKING_UNIT_DUPLICATE', 'adjustment', unit, [[null, main, '1', 'S-001']]);
            await w.refused('INVENTORY_TRACKING_UNIT_DUPLICATE', 'adjustment', unit, [[null, OTHER_PLACE, '1', 'S-001']]);
            await w.posted('adjustment', unit, [[main, null, '-1', 'S-001']]);
            await w.refused('INVENTORY_STOCK_NEGATIVE', 'adjustment', unit, [
                [main, null, '-1', 'S-001'],
            ]);
            // Gone, it may come back once.
            await w.posted('adjustment', unit, [[null, OTHER_PLACE, '1', 'S-001']]);
            strict_1.default.equal(await w.balance(unit, OTHER_PLACE, 'S-001'), '1');
            strict_1.default.equal(await w.balance(unit, main, 'S-001'), '0');
        });
        await t.test('LOT-SERIAL-1 serial transfer: a serial moves between places', async () => {
            const unit = (await w.newItem('unit', 'SER-MOVE')).recordId;
            await w.posted('adjustment', unit, [[null, main, '1', 'S-MOVE']]);
            await w.posted('transfer', unit, [[main, OTHER_PLACE, '1', 'S-MOVE']]);
            await w.posted('transfer', unit, [[OTHER_PLACE, main, '1', 'S-MOVE']]);
            strict_1.default.equal(await w.balance(unit, main, 'S-MOVE'), '1');
            strict_1.default.equal(await w.balance(unit, OTHER_PLACE, 'S-MOVE'), '0');
        });
        await t.test('LOT-SERIAL-1 canonical: case, width, zero-width and spacing variants are one number', async () => {
            // Five spellings of one lot are one stock, stored under one key.
            const lot = (await w.newItem('batch', 'CANON-A')).recordId;
            const spellings = [
                'S-001',
                's-001',
                'S-0\u200B01',
                '\uFEFF S-001 ',
                'ｓ－００１',
            ];
            for (const spelling of spellings)
                await w.posted('adjustment', lot, [[null, main, '1', spelling]]);
            strict_1.default.equal(await w.balance(lot, main, 'S-001'), '5', 'five spellings are one stock under its canonical number');
            // Issued as typed in lower case: the one stock leaves.
            await w.posted('adjustment', lot, [[main, null, '-5', 's-001']]);
            strict_1.default.equal(await w.balance(lot, main, 'S-001'), '0');
            // Lots compare the same way; inner spaces collapse.
            const batch = (await w.newItem('batch', 'CANON-B')).recordId;
            await w.posted('adjustment', batch, [[null, main, '4', 'Lot  17']]);
            await w.posted('adjustment', batch, [[main, null, '-4', 'LOT 17']]);
            strict_1.default.equal(await w.balance(batch, main, 'LOT 17'), '0');
            // Nothing visible is no number.
            await w.refused('INVENTORY_TRACKING_NUMBER_INVALID', 'adjustment', batch, [[null, main, '1', '\u200B\u200D']]);
        });
        await t.test('LOT-SERIAL-1 mode fixed: Tracking cannot change once the item has stock history', async () => {
            // Tracked with stock: not to Not tracked, not batch <-> unit.
            const batch = await w.newItem('batch', 'FIX-A');
            await w.posted('adjustment', batch.recordId, [
                [null, main, '10', 'L-17'],
            ]);
            for (const mode of ['none', 'unit'])
                await w.itemRefused(inventory_write_invariants_js_1.ITEM_TRACKING_FIXED_REFUSAL, () => w.setTracking(batch.recordId, batch.revision, mode), `By batch with stock to ${mode}`);
            // Not tracked with stock: not to a tracking mode (no conversion yet).
            const plain = await w.newItem('none', 'FIX-B');
            await w.posted('adjustment', plain.recordId, [[null, main, '40']]);
            await w.itemRefused(inventory_write_invariants_js_1.ITEM_TRACKING_FIXED_REFUSAL, () => w.setTracking(plain.recordId, plain.revision, 'batch'), 'Not tracked with stock to By batch');
            // The same item named in upper case is the same item.
            await w.itemRefused(inventory_write_invariants_js_1.ITEM_TRACKING_FIXED_REFUSAL, () => w.setTracking(plain.recordId.toUpperCase(), plain.revision, 'batch'), 'Not tracked with stock to By batch, by its upper-case id');
            // A line on a stock document counts, even while it is a draft. (An
            // order line does not: it moves nothing.)
            const drafted = await w.newItem('none', 'FIX-C');
            await w.post('adjustment', drafted.recordId, [[null, main, '1']]);
            await w.itemRefused(inventory_write_invariants_js_1.ITEM_TRACKING_FIXED_REFUSAL, () => w.setTracking(drafted.recordId, drafted.revision, 'unit'), 'Not tracked with a drafted stock line to By unit');
            // A live hold counts: it names the item as text, not by a link.
            const held = await w.newItem('none', 'FIX-E');
            await fixture.create('reservation', {
                item_id: held.recordId,
                location_id: main,
                number: `RSV-${(0, node_crypto_1.randomUUID)()}`,
                quantity: '1',
                reason: 'LOT-SERIAL-2 hold',
                state: `${ns}:option.reservation_state_draft`,
                unit_id: 'EA',
            });
            await w.itemRefused(inventory_write_invariants_js_1.ITEM_TRACKING_FIXED_REFUSAL, () => w.setTracking(held.recordId, held.revision, 'unit'), 'Not tracked with a hold to By unit');
            // Empty and "Not tracked" are one mode: spelling an empty one out on
            // an item with stock changes nothing, so the edit saves.
            await fixture.pool.query(`UPDATE ${w.itemTable} SET ${w.itemTracking} = NULL WHERE record_id = $1`, [plain.recordId]);
            strict_1.default.equal((await w.setTracking(plain.recordId, plain.revision, 'none')).outcome, 'succeeded');
            // No history yet: the mode may still change.
            const fresh = await w.newItem('none', 'FIX-D');
            const changed = await w.setTracking(fresh.recordId, fresh.revision, 'unit');
            strict_1.default.equal(changed.outcome, 'succeeded');
        });
        await t.test('LOT-SERIAL-1 history mismatch: the kernel refuses when an item mode and its stock history disagree', async () => {
            // A mode that got past the write path (written behind it here).
            const behind = (mode, itemId) => fixture.pool.query(`UPDATE ${w.itemTable} SET ${w.itemTracking} = $2 WHERE record_id = $1`, [itemId, `${ns}:option.item_tracking_${mode}`]);
            const batch = (await w.newItem('batch', 'MIS-A')).recordId;
            await w.posted('adjustment', batch, [[null, main, '10', 'L-17']]);
            await behind('none', batch);
            await w.refused('INVENTORY_TRACKING_HISTORY_MISMATCH', 'adjustment', batch, [[null, main, '1']]);
            const plain = (await w.newItem('none', 'MIS-B')).recordId;
            await w.posted('adjustment', plain, [[null, main, '40']]);
            await behind('batch', plain);
            await w.refused('INVENTORY_TRACKING_HISTORY_MISMATCH', 'adjustment', plain, [[null, main, '1', 'L-1']]);
        });
        await t.test('LOT-SERIAL-2 reconciliation: a movement under another number than its line is found', async () => {
            const batch = (await w.newItem('batch', 'REC-A')).recordId;
            await w.posted('adjustment', batch, [[null, main, '4', ' l-rec ']]);
            const { host, port, database } = fixture.pool.options;
            const runtimePool = new pg_1.default.Pool({
                host,
                port,
                database,
                user: 'north_star_runtime',
                max: 2,
            });
            runtimePool.on('error', () => undefined);
            t.after(() => runtimePool.end());
            const reconcile = () => fixture.app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=buyer' } }, (view) => new inventory_reconciliation_service_js_1.PostgresInventoryReconciliationService(runtimePool, {
                storageTarget: w.target,
                aggregateQueryId: `${ns}:query.inventory_movement_on_hand`,
                aggregateParameterIds: {
                    atTime: `${ns}:parameter.on_hand_at_time`,
                    recordedAtHorizon: `${ns}:parameter.on_hand_recorded_at_horizon`,
                    itemId: `${ns}:parameter.on_hand_item_id`,
                    locationId: `${ns}:parameter.on_hand_location_id`,
                    legalEntityId: `${ns}:parameter.on_hand_legal_entity_id`,
                },
            }).reconcile((0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view), {
                legalEntityIds: [fixture.scope],
                scopeId: `tracking-${(0, node_crypto_1.randomUUID)()}`,
            }));
            const diverged = async () => (await reconcile()).findings.filter((finding) => finding.code === 'SOURCE_DOCUMENT_TRACKING_NUMBER_DIVERGED');
            strict_1.default.deepEqual(await diverged(), [], 'the typed form is the same');
            await fixture.pool.query(`UPDATE ${w.lineTable} SET ${w.lineTracking} = 'L-OTHER' WHERE ${w.lineItem} = $1`, [batch]);
            const found = await diverged();
            strict_1.default.equal(found.length, 1, 'a line whose number is not its movement was not found');
            strict_1.default.equal(found[0].declaredValue, 'L-OTHER');
            strict_1.default.equal(found[0].observedValue, 'L-REC');
        });
        await t.test('LOT-SERIAL-1 hold: a hold on a tracked item is refused until holds name a number', async () => {
            const batch = (await w.newItem('batch', 'HOLD-A')).recordId;
            await w.posted('adjustment', batch, [[null, main, '5', 'L-1']]);
            const now = new Date().toISOString();
            const order = await fixture.create('sales_order', {
                customer_party_id: fixture.customer,
                order_date: now,
                requested_date: now,
                currency: 'CAD',
                notes: null,
                ship_to_name: 'Receiving dock',
                ship_to_street: '100 Industrial Way',
                ship_to_city: 'Calgary',
                ship_to_region: 'AB',
                ship_to_postal_code: 'T2P 0A1',
                ship_to_country: 'Canada',
            });
            const line = await fixture.create('sales_order_line', {
                item_id: batch,
                line_number: '1',
                ordered_quantity: '2',
                unit_id: 'EA',
                unit_price: '12.5',
            }, { order: order.recordId });
            strict_1.default.equal((await fixture.invoke('sales_order_release', {
                recordId: order.recordId,
                expectedRevision: order.revision,
            })).outcome, 'succeeded');
            const hold = await fixture.create('reservation', {
                item_id: batch,
                location_id: main,
                number: `RSV-${(0, node_crypto_1.randomUUID)()}`,
                quantity: '2',
                reason: 'LOT-SERIAL-1 hold',
                state: `${ns}:option.reservation_state_draft`,
                unit_id: 'EA',
            }, { order_line: line.recordId });
            let outcome;
            try {
                outcome = await fixture.invoke('reservation_reserve', {
                    recordId: hold.recordId,
                    expectedRevision: hold.revision,
                });
            }
            catch (error) {
                refusal('INVENTORY_TRACKING_NUMBER_REQUIRED')(error);
                // The lot is untouched and free to move.
                await w.posted('adjustment', batch, [[main, null, '-5', 'L-1']]);
                return;
            }
            strict_1.default.fail(`INVENTORY_TRACKING_NUMBER_REQUIRED was not refused for a hold (outcome ${JSON.stringify(outcome.outcome)})`);
        });
        await t.test('LOT-SERIAL-1 reviewed line: the command number must be the stored line number', async () => {
            const batch = (await w.newItem('batch', 'REV-A')).recordId;
            await w.posted('adjustment', batch, [[null, main, '5', 'L-A']]);
            // The Post reads the line as L-A; while it waits for the header
            // lock, the stored line becomes L-B. The kernel compares under the
            // lock and refuses: the command may not name a lot the line does not.
            const { draft, run } = await w.post('adjustment', batch, [
                [main, null, '-1', 'L-A'],
            ]);
            const before = await w.movementCount();
            const editor = await fixture.pool.connect();
            let outcome;
            let failure;
            try {
                await editor.query('BEGIN');
                await editor.query(`SELECT 1 FROM ${(0, fulfillment_js_1.fulfillmentTable)((await (0, governed_storage_target_js_1.governedStorageTarget)()).entities.find((value) => value.entityId === `${ns}:entity.inventory_transaction`))} WHERE record_id = $1 FOR UPDATE`, [draft.recordId]);
                await editor.query(`UPDATE ${w.lineTable} SET ${w.lineTracking} = 'L-B' WHERE record_id = $1`, [draft.lineIds[0]]);
                const posting = run().then((value) => (outcome = value), (error) => (failure = error));
                // Commit once the Post is waiting on the header lock.
                for (let waited = 0; waited < 300; waited += 1) {
                    const waiting = await fixture.pool.query("SELECT count(*)::text AS count FROM pg_stat_activity WHERE wait_event_type = 'Lock'");
                    if (Number(waiting.rows[0].count) > 0)
                        break;
                    await new Promise((resolve) => setTimeout(resolve, 100));
                }
                await editor.query('COMMIT');
                await posting;
            }
            finally {
                editor.release();
            }
            if (failure === undefined)
                strict_1.default.fail(`INVENTORY_TRANSACTION_STATE_CONFLICT was not refused (outcome ${JSON.stringify(outcome.outcome)})`);
            refusal('INVENTORY_TRANSACTION_STATE_CONFLICT')(failure);
            strict_1.default.equal(await w.movementCount(), before);
            strict_1.default.equal(await w.balance(batch, main, 'L-A'), '5');
        });
    });
});
(0, node_test_1.default)('LOT-SERIAL-1: two sessions shipping the same serial, or receiving it at two places, commit exactly one', { timeout: 600_000 }, async () => {
    await (0, order_entry_fixture_js_1.withOrderEntryFixture)(async (fixture) => {
        const w = await world(fixture);
        const main = fixture.location;
        await w.enable(await w.principal('staff-owner'), fixture.scope, contracts_js_1.STOCK_TRACKING_SETTING.confirmation);
        const unit = (await w.newItem('unit', 'SER-RACE')).recordId;
        await w.posted('adjustment', unit, [[null, main, '1', 'S-RACE']]);
        for (const round of [1, 2, 3]) {
            const first = await w.post('adjustment', unit, [
                [main, null, '-1', 'S-RACE'],
            ]);
            const second = await w.post('adjustment', unit, [
                [main, null, '-1', 'S-RACE'],
            ]);
            const outcomes = await Promise.allSettled([first.run(), second.run()]);
            strict_1.default.equal(outcomes.filter((outcome) => outcome.status === 'fulfilled').length, 1, `ship round ${String(round)}: exactly one commits`);
            const loser = outcomes.find((outcome) => outcome.status === 'rejected');
            refusal('INVENTORY_STOCK_NEGATIVE')(loser.reason);
            strict_1.default.equal(await w.balance(unit, main, 'S-RACE'), '0');
            // Received at two places at once: the item row lock serializes them.
            const here = await w.post('adjustment', unit, [
                [null, main, '1', 'S-RACE'],
            ]);
            const there = await w.post('adjustment', unit, [
                [null, OTHER_PLACE, '1', 'S-RACE'],
            ]);
            const received = await Promise.allSettled([here.run(), there.run()]);
            strict_1.default.equal(received.filter((outcome) => outcome.status === 'fulfilled').length, 1, `receive round ${String(round)}: exactly one commits`);
            refusal('INVENTORY_TRACKING_UNIT_DUPLICATE')(received.find((outcome) => outcome.status === 'rejected').reason);
            const total = Number(await w.balance(unit, main, 'S-RACE')) +
                Number(await w.balance(unit, OTHER_PLACE, 'S-RACE'));
            strict_1.default.equal(total, 1, 'the serial is on hand exactly once');
            // Back to the main place, wherever the race landed it (a transfer
            // either way; the unconditional serial transfer is proven above).
            if ((await w.balance(unit, OTHER_PLACE, 'S-RACE')) === '1')
                await w.posted('transfer', unit, [
                    [OTHER_PLACE, main, '1', 'S-RACE'],
                ]);
        }
    });
});
