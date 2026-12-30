"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-497 (estimate 213 s)
/**
 * LOT-SERIAL-1 (ADR-0016 v2; review "upgrade is unproven"). A
 * database that posted stock under the release before the tracking member is
 * moved onto this release the way a deploy moves it: the server restarts on
 * the same database with the longer lineage and advances the active release.
 * Afterwards every movement, every posted balance and every cost component the
 * earlier release wrote reads exactly as before, and as "Not tracked" (v1, no
 * number); untracked stock still posts v1; a tracked movement posts only once
 * the owner has turned on "Track lots and serial numbers".
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_child_process_1 = require("node:child_process");
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_os_1 = require("node:os");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const fulfillment_js_1 = require("../../packages/postgres-provider/src/fulfillment.js");
const inventory_posting_error_js_1 = require("../../packages/postgres-provider/src/inventory-posting-error.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const archived_commit_js_1 = require("../helpers/archived-commit.js");
const close_fixture_app_js_1 = require("../helpers/close-fixture-app.js");
const governed_storage_target_js_1 = require("../helpers/governed-storage-target.js");
const postgres_js_1 = require("../helpers/postgres.js");
const stock_tracking_owner_js_1 = require("../helpers/stock-tracking-owner.js");
const ns = 'northstar.app';
const ITEM = '71000000-0000-4000-8000-000000000011';
const MAIN = '71000000-0000-4000-8000-000000000021';
const OTHER = '71000000-0000-4000-8000-000000000023';
const company = composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE.legalEntityId;
/** The last main whose release keeps its history: BUILT-IN-OUT-1 began it anew,
 * so the release from before the tracking member is read from there. */
const RELEASES_WITH_HISTORY = '0e3b8857dcf75b3ac07ce33fb9af94e678933b0e';
function releasesWithHistory() {
    (0, archived_commit_js_1.requireCommit)(RELEASES_WITH_HISTORY);
    const folder = (0, node_fs_1.mkdtempSync)((0, node_path_1.resolve)((0, node_os_1.tmpdir)(), 'stock-tracking-releases-'));
    try {
        const stored = 'apps/web/release/app.compiled';
        const tar = (0, node_child_process_1.execFileSync)('git', ['archive', RELEASES_WITH_HISTORY, stored], {
            maxBuffer: 512 * 1024 * 1024,
        });
        (0, node_child_process_1.execFileSync)('tar', ['-x', '-C', folder], { input: tar });
        return (0, compiled_release_files_js_1.readCompiledRelease)((0, node_path_1.resolve)(folder, stored));
    }
    finally {
        (0, node_fs_1.rmSync)(folder, { force: true, recursive: true });
    }
}
function operations(app) {
    const invoke = (local, input) => app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=buyer' } }, (view) => {
        const operationId = `${ns}:operation.${local}`;
        const operation = (0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)(view.projections.operation.payload).find((value) => value.operationId === operationId);
        return app.runtime.operationGateway.invoke(view, {
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input,
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
            confirmationGrant: operation.confirmation === 'humanRequired'
                ? app.runtime.operationMediation.issueConfirmationGrant(view, operationId, input)
                : null,
        }, app.runtime.operationMediation.issueInvocation(view, 'UI'));
    });
    const create = async (local, values, relations = {}, scoped = true, recordId = (0, node_crypto_1.randomUUID)()) => {
        const result = await invoke(`${local}_create`, {
            recordId,
            ...(scoped ? { legalEntityId: company } : {}),
            values: Object.fromEntries(Object.entries(values).map(([name, value]) => [
                `${ns}:field.${local}_${name}`,
                value,
            ])),
            relations: Object.fromEntries(Object.entries(relations).map(([name, value]) => [
                `${ns}:relation.${local}_${name}`,
                value,
            ])),
        });
        if (!result.readBack)
            throw new Error('create withheld');
        return result.readBack;
    };
    /** One stock document, posted. Lines: [from, to, quantity, number?]. */
    const post = async (type, item, lines) => {
        const recordId = (0, node_crypto_1.randomUUID)();
        const header = await create('inventory_transaction', {
            actor_id: 'stock-tracking-upgrade',
            effective_at: new Date().toISOString(),
            recorded_at: new Date().toISOString(),
            reason_code: 'COUNTED',
            reason_narrative: 'LOT-SERIAL-1 upgrade specimen',
            source_type: 'inventoryTransaction',
            source_id: recordId,
            state: `${ns}:option.inventory_transaction_state_draft`,
            type: `${ns}:option.inventory_transaction_type_${type}`,
        }, {}, true, recordId);
        for (const [index, [from, to, quantity, number]] of lines.entries())
            await create('inventory_transaction_line', {
                from_location_id: from,
                to_location_id: to,
                item_id: item,
                line_number: String(index + 1),
                quantity,
                unit_id: 'EA',
                ...(number === undefined ? {} : { tracking_number: number }),
            }, { transaction: recordId });
        const result = await invoke('inventory_transaction_post', {
            recordId,
            expectedRevision: header.revision,
        });
        strict_1.default.equal(result.outcome, 'succeeded');
        return recordId;
    };
    return { create, invoke, post };
}
(0, node_test_1.default)('LOT-SERIAL-1 upgrade: stock posted before the tracking member reads exactly as before, as Not tracked', { timeout: 900_000 }, async () => {
    const compiled = releasesWithHistory();
    const declaresTracking = (release) => Buffer.from(release.normalizedDefinitionBytesBase64, 'base64')
        .toString('utf8')
        .includes('inventory_movement_tracking_number');
    // The lineage up to the last release from before the tracking member.
    const previous = {
        ...compiled,
        applications: compiled.applications.slice(0, compiled.applications.findIndex(declaresTracking)),
    };
    strict_1.default.equal(declaresTracking(previous.applications.at(-1)), false);
    strict_1.default.equal(declaresTracking(compiled.applications.at(-1)), true);
    const target = await (0, governed_storage_target_js_1.governedStorageTarget)();
    const entity = (local) => target.entities.find((value) => value.entityId === `${ns}:entity.${local}`);
    const item = entity('item');
    const movement = entity('inventory_movement');
    const balance = entity('posted_stock_balance');
    const trackingColumn = (0, fulfillment_js_1.fulfillmentColumn)(movement, 'inventory_movement_tracking_number').replaceAll('"', '');
    const versionColumn = (0, fulfillment_js_1.fulfillmentColumn)(movement, 'inventory_movement_stock_dimension_set_version');
    await (0, postgres_js_1.withEphemeralPostgres)('stock-tracking-upgrade', async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const tenantSlug = 'stock-tracking-upgrade';
        const rows = async (table, tenant) => (await pool.query(`SELECT to_jsonb(r) AS row FROM ${table} r WHERE tenant_id = $1
                ORDER BY to_jsonb(r)::text`, [tenant])).rows.map((value) => value.row);
        const onHand = async (tenant) => (await pool.query(`SELECT ${(0, fulfillment_js_1.fulfillmentColumn)(movement, 'inventory_movement_item_id')}::text AS item,
                      ${(0, fulfillment_js_1.fulfillmentColumn)(movement, 'inventory_movement_location_id')}::text AS place,
                      sum(${(0, fulfillment_js_1.fulfillmentColumn)(movement, 'inventory_movement_quantity_delta')})::text AS quantity
                 FROM ${(0, fulfillment_js_1.fulfillmentTable)(movement)} WHERE tenant_id = $1
                GROUP BY 1, 2 ORDER BY 1, 2`, [tenant])).rows;
        // --- before: the previous release posts untracked stock -----------
        const before = await (0, composition_root_js_1.startComposedApplication)({
            compiledApplication: previous,
            databaseUrl,
            port: 0,
            tenantSlug,
        });
        const tenant = before.runtime.identity.tenantId;
        const environment = before.runtime.identity.environmentId;
        let movementsBefore;
        let balancesBefore;
        let costsBefore;
        let onHandBefore;
        try {
            const { post } = operations(before);
            await post('adjustment', ITEM, [[null, MAIN, '7']]);
            await post('transfer', ITEM, [[MAIN, OTHER, '2']]);
            await post('adjustment', ITEM, [[OTHER, null, '-1']]);
            movementsBefore = await rows((0, fulfillment_js_1.fulfillmentTable)(movement), tenant);
            balancesBefore = await rows((0, fulfillment_js_1.fulfillmentTable)(balance), tenant);
            costsBefore = await rows('platform.inventory_cost_components', tenant);
            onHandBefore = await onHand(tenant);
            strict_1.default.ok(movementsBefore.length >= 4, 'stock was posted before');
            for (const row of movementsBefore)
                strict_1.default.equal(Object.hasOwn(row, trackingColumn), false, 'the previous release has no tracking column');
        }
        finally {
            await (0, close_fixture_app_js_1.closeFixtureApp)(before, 'stock-tracking-upgrade-before');
        }
        // --- the deploy: same database, the longer lineage ----------------
        const after = await (0, composition_root_js_1.startComposedApplication)({
            compiledApplication: compiled,
            databaseUrl,
            port: 0,
            tenantSlug,
        });
        try {
            strict_1.default.equal(after.runtime.identity.tenantId, tenant);
            // Every prior row reads exactly as before; the one added member is
            // empty on each, and its v1 stamp resolves it to "Not tracked".
            const movementsAfter = await rows((0, fulfillment_js_1.fulfillmentTable)(movement), tenant);
            strict_1.default.equal(movementsAfter.length, movementsBefore.length);
            strict_1.default.deepEqual(movementsAfter.map((row) => {
                const { [trackingColumn]: number, ...rest } = row;
                strict_1.default.equal(number, null, 'Not tracked: no number');
                return rest;
            }), movementsBefore, 'every prior movement is byte-for-byte what it was');
            for (const row of movementsAfter)
                strict_1.default.match(String(row[versionColumn.replaceAll('"', '')]), /stock_dimension_set_version_v1$/u);
            // The balance rows hold the same values. The release advance
            // re-verifies the projection and moves each row's optimistic
            // revision on (inherited platform behaviour, not this packet's);
            // no quantity, identity or company changes.
            const withoutRevision = (list) => list.map((row) => Object.fromEntries(Object.entries(row).filter(([key]) => key !== 'revision')));
            const balancesAfter = await rows((0, fulfillment_js_1.fulfillmentTable)(balance), tenant);
            strict_1.default.deepEqual(withoutRevision(balancesAfter), withoutRevision(balancesBefore), 'every posted balance row holds what it held');
            strict_1.default.deepEqual(await rows('platform.inventory_cost_components', tenant), costsBefore, 'every cost component is what it was');
            strict_1.default.deepEqual(await onHand(tenant), onHandBefore);
            // Untracked stock still posts v1, with no number.
            const { create, invoke, post } = operations(after);
            const plain = await post('adjustment', ITEM, [[null, MAIN, '1']]);
            const stamped = await pool.query(`SELECT ${versionColumn} AS version, "${trackingColumn}" AS number
               FROM ${(0, fulfillment_js_1.fulfillmentTable)(movement)}
              WHERE tenant_id = $1 AND ${(0, fulfillment_js_1.fulfillmentColumn)(movement, 'inventory_movement_source_id')} = $2`, [tenant, plain]);
            strict_1.default.equal(stamped.rows.length, 1);
            strict_1.default.match(stamped.rows[0].version, /_v1$/u);
            strict_1.default.equal(stamped.rows[0].number, null);
            // LOT-SERIAL-2: the older item reads as "Not tracked", so an edit
            // whose form sends that choice saves although the item has stock.
            const older = (await pool.query(`SELECT revision::text AS revision, ${(0, fulfillment_js_1.fulfillmentColumn)(item, 'item_tracking')} AS tracking
                 FROM ${(0, fulfillment_js_1.fulfillmentTable)(item)} WHERE tenant_id = $1 AND record_id = $2`, [tenant, ITEM])).rows[0];
            strict_1.default.equal(older.tracking, `${ns}:option.item_tracking_none`);
            const edited = await invoke('item_update', {
                recordId: ITEM,
                expectedRevision: Number(older.revision),
                patch: {
                    [`${ns}:field.item_name`]: 'Older item, renamed',
                    [`${ns}:field.item_tracking`]: `${ns}:option.item_tracking_none`,
                },
            });
            strict_1.default.equal(edited.outcome, 'succeeded');
            // Only once the owner opens the door does a tracked movement post.
            await strict_1.default.rejects(create('item', {
                sku: 'UPG-LOT',
                name: 'Upgrade lot',
                base_unit: 'EA',
                tracking: `${ns}:option.item_tracking_batch`,
            }, {}, false), /Track lots and serial numbers/u);
            const staff = { tenantId: tenant, environmentId: environment };
            await (0, stock_tracking_owner_js_1.switchStockTracking)(pool, staff, await (0, stock_tracking_owner_js_1.seatStaffAccount)(pool, staff, 'staff-owner'), company);
            const lot = await create('item', {
                sku: 'UPG-LOT',
                name: 'Upgrade lot',
                base_unit: 'EA',
                tracking: `${ns}:option.item_tracking_batch`,
            }, {}, false);
            const tracked = await post('adjustment', lot.recordId, [
                [null, MAIN, '3', 'l-1'],
            ]);
            const lotRow = await pool.query(`SELECT ${versionColumn} AS version, "${trackingColumn}" AS number
               FROM ${(0, fulfillment_js_1.fulfillmentTable)(movement)}
              WHERE tenant_id = $1 AND ${(0, fulfillment_js_1.fulfillmentColumn)(movement, 'inventory_movement_source_id')} = $2`, [tenant, tracked]);
            strict_1.default.match(lotRow.rows[0].version, /_v2$/u);
            strict_1.default.equal(lotRow.rows[0].number, 'L-1');
            // The untracked item is still untracked and refuses a number.
            await strict_1.default.rejects(post('adjustment', ITEM, [[null, MAIN, '1', 'L-1']]), (error) => error instanceof inventory_posting_error_js_1.InventoryPostingError &&
                error.code === 'INVENTORY_TRACKING_NUMBER_NOT_TRACKED');
        }
        finally {
            await (0, close_fixture_app_js_1.closeFixtureApp)(after, 'stock-tracking-upgrade-after');
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
