"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.openStockDifferences = openStockDifferences;
exports.countBooks = countBooks;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const staff_open_kinds_js_1 = require("../../apps/api/src/staff-open-kinds.js");
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
/** Opened or closed by name with a ruling, as the installer's command does it. */
async function openStockDifferences(pool, opened = true, kind = 'stockDifferences') {
    const { rows } = await pool.query('SELECT tenant_id AS t,environment_id AS e FROM platform.active_release_pointers LIMIT 1');
    const { t, e } = rows[0];
    await pool.query("INSERT INTO platform.staff_relying_parties VALUES($1,$2,'localhost','https://localhost:6100','https://erp.localhost:6101') ON CONFLICT DO NOTHING", [t, e]);
    await (0, staff_open_kinds_js_1.recordStaffKinds)(pool, { tenantId: t, environmentId: e }, opened, {
        kinds: [kind],
        ruling: 'test ruling: the owner on counts in the books',
    });
}
/** A yes to figures nobody was shown: well formed, and not theirs. */
const GUESSED = {
    kind: 'preview',
    summary: '',
    columns: [],
    rows: [],
    carries: { stockDifference: { digest: 'a'.repeat(64) } },
};
/** COUNT-BOOKS-1: counts and stock documents posted as the page posts them:
 * the preview first, then the yes with exactly what the preview carries. */
async function countBooks(w, p, company = agent_world_js_1.COMPANY) {
    const { world, runtime, manager, ns, pool } = w;
    await openStockDifferences(pool);
    const differences = (0, node_crypto_1.randomUUID)();
    const account = (active = true, id = differences, code = '5200') => p.scoped((db) => p.account(db, id, code, 'stock_differences', active));
    const revisionOf = async (entity, record) => (await world.read(entity, record)).revision;
    const command = async (action, recordId, expectedRevision) => {
        const result = await world.invoke('stock_count_' + action, {
            recordId,
            expectedRevision,
        });
        strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
        return result.readBack.revision;
    };
    /** A count of these items alone, started and counted. */
    const counting = async (lines, options = {}) => {
        const id = options.id ?? (0, node_crypto_1.randomUUID)();
        await world.create('stock_count', {
            kind: `${ns}option.stock_count_kind_${options.kind ?? 'initial'}`,
            state: `${ns}option.stock_count_state_draft`,
            location_id: options.location ?? w.location,
            counted_at: new Date().toISOString(),
            reason_code: 'PHYSICAL_COUNT',
            reason_narrative: 'Monthly count',
            // Lists nothing by itself: only what this count names.
            count_type: `${ns}option.stock_count_count_type_opening`,
            counting_mode: `${ns}option.stock_count_counting_mode_open`,
        }, options.supersedes ? { supersedes: options.supersedes } : {}, id);
        const entered = [];
        for (const [index, line] of lines.entries()) {
            const made = await world.create('stock_count_line', {
                line_number: String(index + 1),
                item_id: line.item,
                unit_id: line.unit ?? 'EA',
                physical_quantity: line.physical,
                expected_quantity: '0',
                counted_quantity: '0',
                variance_quantity: '0',
                ...(line.number === undefined
                    ? {}
                    : { tracking_number: line.number }),
            }, { session: id });
            entered.push(made.recordId);
        }
        // A correction lists what the corrected count named by itself.
        return {
            recordId: id,
            lines: entered,
            revision: await command('start', id, 1),
        };
    };
    const review = async (count) => ({
        operation: 'stock_count_post',
        recordId: count.recordId,
        expectedRevision: await command('review', count.recordId, count.revision),
    });
    /** The same, reviewed. */
    const reviewed = async (...count) => review(await counting(...count));
    /** The physical count of one line, entered again. */
    const enterAgain = async (recordId, physical) => {
        for (const value of [null, physical])
            await world.invoke('stock_count_line_update', {
                recordId,
                expectedRevision: await revisionOf('stock_count_line', recordId),
                patch: { [ns + 'field.stock_count_line_physical_quantity']: value },
            });
    };
    /** Undo one posted count whole, up to its review. */
    const reversal = async (count, location = w.location) => {
        const id = (0, node_crypto_1.randomUUID)();
        await world.create('stock_count', {
            kind: `${ns}option.stock_count_kind_reversal`,
            state: `${ns}option.stock_count_state_counting`,
            location_id: location,
            counted_at: new Date().toISOString(),
            reason_code: 'REVERSE',
            reason_narrative: 'Counted in the wrong bay',
        }, { supersedes: count }, id);
        return {
            operation: 'stock_count_post',
            recordId: id,
            expectedRevision: await command('review', id, 1),
        };
    };
    /** A stock document with a reason: scrap and damage are negative. */
    const adjustment = async (lines, reason = 'SCRAP', at = new Date().toISOString(), id = (0, node_crypto_1.randomUUID)()) => {
        await world.create('inventory_transaction', {
            actor_id: 'fixture',
            effective_at: at,
            recorded_at: at,
            reason_code: reason,
            reason_narrative: 'Fell off the shelf',
            source_id: id,
            source_type: 'inventoryTransaction',
            state: `${ns}option.inventory_transaction_state_draft`,
            type: `${ns}option.inventory_transaction_type_adjustment`,
        }, {}, id);
        for (const [index, line] of lines.entries())
            await world.create('inventory_transaction_line', {
                item_id: line.item,
                [line.quantity.startsWith('-') !== (line.otherSide ?? false)
                    ? 'from_location_id'
                    : 'to_location_id']: line.location ?? w.location,
                line_number: String(index + 1),
                quantity: line.quantity,
                unit_id: line.unit ?? 'EA',
                ...(line.number === undefined
                    ? {}
                    : { tracking_number: line.number }),
            }, { transaction: id }, line.id);
        return {
            operation: 'inventory_transaction_post',
            recordId: id,
            expectedRevision: 1,
        };
    };
    const preview = (step, answers) => runtime.entry.run(manager, (view) => runtime.operationGateway.previewTaskStep(view, `${ns}operation.${step.operation}`, {
        recordId: step.recordId,
        expectedRevision: step.expectedRevision,
        company,
        ...(answers && { answers }),
    }));
    const said = (shown) => {
        strict_1.default.ok(shown?.kind === 'preview', JSON.stringify(shown));
        return shown;
    };
    /** The yes to what `shown` said. */
    const confirm = (step, shown, key = (0, node_crypto_1.randomUUID)()) => world.invoke(step.operation, {
        recordId: step.recordId,
        expectedRevision: step.expectedRevision,
        ...(shown?.kind === 'preview'
            ? shown.carries
            : {}),
    }, { idempotencyKey: key });
    /** Read, then post. */
    const post = async (step, answers) => {
        const shown = said(await preview(step, answers));
        const result = await confirm(step, shown);
        strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
        return shown;
    };
    /** Every line of the entries a document booked. */
    const entry = async (record) => (await pool.query(`SELECT x.reason_code||' '||l.side||' '||a.kind_role_id||' '||l.amount AS line
           FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id,environment_id,company_id,entry_id,currency_code)
           JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
          WHERE x.record_id IN (SELECT DISTINCT m.transaction_id FROM platform.inventory_movement_facts m WHERE m.source_record_id=$1)
          ORDER BY x.entry_number,l.line_number`, [record])).rows.map((row) => row.line.replace('northstar.ledger:role.', ''));
    /** Cents on Inventory and on Stock differences, debits less credits. */
    const balances = async () => {
        const { rows } = await pool.query(`SELECT a.kind_role_id AS role,sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::text AS net
         FROM platform.ledger_lines l JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
        WHERE l.company_id=$1 GROUP BY 1`, [agent_world_js_1.COMPANY]);
        const of = (role) => Number(rows.find((r) => r.role === 'northstar.ledger:role.' + role)?.net ?? 0);
        return {
            stock: of('inventory_asset'),
            differences: of('stock_differences'),
        };
    };
    /** The value page's own answer for one item. */
    const value = async (item) => {
        const read = await runtime.entry.run(manager, (view) => {
            const query = (0, semantic_query_gateway_js_1.registeredSemanticQueryFromPinnedView)(view, `${ns}query.inventory_value_get`);
            return runtime.queryGateway.invoke(view, {
                schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: query.queryId,
                arguments: {
                    recordId: item,
                    includeArchived: false,
                    [query.legalEntityScope.operand.parameterId]: agent_world_js_1.COMPANY,
                },
            });
        });
        return ['on_hand', 'inventory_value', 'unvalued_quantity'].map((name) => read.records[0].values[`${ns}metric.${name}`]);
    };
    /** The ledger, the stock books and the figures a test worked out are one. */
    const agree = async (when, stock, gone) => {
        strict_1.default.deepEqual(await balances(), { stock, differences: gone }, when);
        const row = await p.agrees(when);
        strict_1.default.deepEqual([row.fact_minor, row.asset_minor, row.held_minor], [String(stock), String(stock), '0'], when);
    };
    /** Refused before the yes and again past the page, in the same words. */
    const refused = async (step, words) => {
        const shown = await preview(step);
        strict_1.default.ok(shown?.kind === 'refused', JSON.stringify(shown));
        strict_1.default.match(shown.message, words);
        await strict_1.default.rejects(confirm(step, GUESSED), words);
    };
    const place = async (code) => {
        const recordId = (0, node_crypto_1.randomUUID)();
        const made = await world.invoke('location_create', {
            recordId,
            relations: {},
            values: {
                [ns + 'field.location_code']: code,
                [ns + 'field.location_name']: code + ' yard',
                [ns + 'field.location_type']: ns + 'option.warehouse',
            },
        });
        strict_1.default.equal(made.outcome, 'succeeded');
        return recordId;
    };
    const countedDaysAgo = (step, days) => pool.query(`UPDATE north_star_module.${(0, storage_js_1.physicalNameFor)('table', ns + 'entity.stock_count')}
          SET ${(0, storage_js_1.physicalNameFor)('column', ns + 'field.stock_count_counted_at')}=date_trunc('milliseconds',now()-$2*interval '1 day')
        WHERE record_id=$1`, [step.recordId, days]);
    /** What the page of a posted document says of the books. */
    const booked = (step) => runtime.entry.run(manager, (view) => runtime.stockDifferences(view, agent_world_js_1.COMPANY, step.operation === 'stock_count_post'
        ? `${ns}entity.stock_count`
        : `${ns}entity.inventory_transaction`, step.recordId));
    /** One permission taken from everybody while `check` runs. */
    const without = async (permission, check) => {
        const { rowCount } = await pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp()
        WHERE permission_id=$1 AND revoked_at IS NULL`, [ns + 'permission.' + permission]);
        strict_1.default.ok(rowCount, 'nobody held ' + permission);
        try {
            await check();
        }
        finally {
            await pool.query('UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE permission_id=$1', [ns + 'permission.' + permission]);
        }
    };
    return {
        agree,
        refused,
        place,
        booked,
        countedDaysAgo,
        without,
        differences,
        account,
        revisionOf,
        command,
        counting,
        review,
        enterAgain,
        reviewed,
        reversal,
        adjustment,
        preview,
        said,
        confirm,
        guess: (step) => confirm(step, GUESSED),
        post,
        entry,
        balances,
        value,
    };
}
