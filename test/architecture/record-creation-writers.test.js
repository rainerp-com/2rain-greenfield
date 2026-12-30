"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.RECORD_CREATION_WRITERS = exports.SQL_RECORD_WRITERS = void 0;
/**
 * ADR-0073 A1, owner ruling 2026-11-21: every governed writer that creates a
 * company-owned record names it (`recordCreations`), so a recordCreated
 * workflow never misses a creation. This census fails closed: every source
 * file that inserts into a managed table, or into a table named at run time,
 * is listed with its insert count and either the number of those inserts that
 * record their creations or the reason its rows are not record creations. A
 * new insert reds here until it is classified.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const INSERT = /INSERT INTO\s+(?:north_star_module\.|\$\{)/gu;
/**
 * SQL definer functions that insert into a table named at run time. Hosted collection names the receipt draft and application.
 * The older writers maintain storage and projection rows.
 */
const SQL_INSERT = /'INSERT INTO (?:%s|north_star_module\.)/gu;
exports.SQL_RECORD_WRITERS = Object.freeze({
    'db/migrations/0117_hosted_card_collection.sql': { inserts: 2, records: 2 },
    'db/migrations/0015_inventory_storage_foundation.sql': {
        inserts: 2,
        records: 0,
        reason: 'Inventory projection rebuild and period-lock provisioning, superseded by 0033: no create operation.',
    },
    'db/migrations/0020_semantic_aggregate_anchors.sql': {
        inserts: 1,
        records: 0,
        reason: 'Aggregate anchor rows are platform bookkeeping, not records.',
    },
    'db/migrations/0033_definer_search_paths.sql': {
        inserts: 1,
        records: 0,
        reason: 'provision_inventory_period_lock creates a company-owned lock row; the lock type has no create operation, so admission refuses it.',
    },
    'db/migrations/0108_custody_events.sql': {
        inserts: 1,
        records: 0,
        reason: 'custody_project installs the read image of a confirmed custody fact (an event or position row) from the approved grant mapping; the platform.custody_events journal row, checked against its receipt at commit, is the fact. It records no creation, so a recordCreated workflow on a custody history type is owed until a later slice names these rows.',
    },
});
exports.RECORD_CREATION_WRITERS = Object.freeze({
    'packages/postgres-provider/src/module-runtime-interpreter.ts': {
        inserts: 1,
        records: 1,
    },
    'packages/postgres-provider/src/stock-count-route.ts': {
        inserts: 1,
        records: 1,
    },
    'packages/postgres-provider/src/module-storage-materializer.ts': {
        inserts: 3,
        records: 0,
        reason: 'Seeds and projection rebuilds run outside a governed command; they write no trust event, so they cannot be an ADR-0073 source.',
    },
    'packages/postgres-provider/src/inventory-posting-service.ts': {
        inserts: 5,
        records: 2,
        reason: 'Companion transactions and their lines record their creations. Movements have no create operation (admission refuses the type); fulfilment progress and balances are projections.',
    },
    'packages/postgres-provider/src/settlement-capability-executor.ts': {
        inserts: 1,
        records: 1,
    },
    'packages/postgres-provider/src/open-item-capability-executor.ts': {
        // Application lines (apply), and the supply API's draft header and
        // lines (BILLING-1 s3b); each records its creations.
        inserts: 3,
        records: 3,
    },
    'packages/postgres-provider/src/line-stock-draft.ts': {
        // The issue, its lines, the return and the lines of a return
        // (RETURN-PART-2) each record their creations.
        inserts: 4,
        records: 4,
    },
    'packages/postgres-provider/src/line-stock-hold.ts': {
        // CUSTOM-RESERVATION-SOURCE-1: a hold is a supplied reservation row and
        // records its creation (a hold move, or the rest held again when a
        // slip's posting relieves part of a hold).
        inserts: 1,
        records: 1,
    },
    'packages/postgres-provider/src/goods-receipt.ts': {
        inserts: 1,
        records: 0,
        reason: 'Receipt progress is a projection row, not a record.',
    },
    'packages/postgres-provider/src/fulfillment-lifecycle.ts': {
        inserts: 1,
        records: 0,
        reason: 'Reservation balances are projection rows, not records.',
    },
    'packages/postgres-provider/src/fulfillment-projections.ts': {
        inserts: 1,
        records: 0,
        reason: 'Fulfilment progress is a projection row, not a record.',
    },
    'packages/postgres-provider/src/composed-application-runtime.ts': {
        // STAFF-APPROVAL-MERGE-1 (STAFF-DRAFTS-1 review R1): clientRowWriter
        // names its table from a fixed two-entry map at run time.
        inserts: 1,
        records: 0,
        reason: 'A release preparation and its transition receipt are platform rows (platform.release_activation_preparations, platform.transition_preparation_receipts), not records.',
    },
    'packages/postgres-provider/src/received-quantity-projection.ts': {
        inserts: 1,
        records: 0,
        reason: 'Received quantities are projection rows, not records.',
    },
});
function sources(directory) {
    return (0, node_fs_1.readdirSync)(directory).flatMap((name) => {
        const path = (0, node_path_1.join)(directory, name);
        if ((0, node_fs_1.statSync)(path).isDirectory())
            return name === 'node_modules' || name === 'dist' ? [] : sources(path);
        return path.endsWith('.ts') && !path.endsWith('.d.ts') ? [path] : [];
    });
}
(0, node_test_1.default)('every SQL insert into a run-time table is classified', () => {
    const found = {};
    for (const name of (0, node_fs_1.readdirSync)('db/migrations')) {
        const path = `db/migrations/${name}`;
        const count = (0, node_fs_1.readFileSync)(path, 'utf8').match(SQL_INSERT)?.length ?? 0;
        if (count)
            found[path] = count;
    }
    for (const [path, writer] of Object.entries(exports.SQL_RECORD_WRITERS)) {
        const recorded = (0, node_fs_1.readFileSync)(path, 'utf8').match(/PERFORM north_star_internal\.record_creations\(/gu)?.length ?? 0;
        strict_1.default.equal(recorded, writer.records, path + ' names its record creations');
    }
    strict_1.default.deepEqual(found, Object.fromEntries(Object.entries(exports.SQL_RECORD_WRITERS).map(([path, writer]) => [
        path,
        writer.inserts,
    ])), 'a SQL insert into a run-time table was added: classify it in SQL_RECORD_WRITERS');
});
(0, node_test_1.default)('every insert into a managed table records its creations or says why not', () => {
    const found = {};
    for (const path of sources('packages')) {
        const count = (0, node_fs_1.readFileSync)(path, 'utf8').match(INSERT)?.length ?? 0;
        if (count)
            found[path.replaceAll('\\', '/')] = count;
    }
    strict_1.default.deepEqual(Object.fromEntries(Object.entries(found).sort()), Object.fromEntries(Object.entries(exports.RECORD_CREATION_WRITERS)
        .map(([path, writer]) => [path, writer.inserts])
        .sort()), 'a managed-table insert was added or removed: classify it in RECORD_CREATION_WRITERS');
    for (const [path, writer] of Object.entries(exports.RECORD_CREATION_WRITERS)) {
        const calls = (0, node_fs_1.readFileSync)(path, 'utf8').match(/await recordCreations\(/gu)?.length ??
            0;
        strict_1.default.equal(calls, writer.records, `${path} records its creations`);
        strict_1.default.ok(writer.records === writer.inserts || writer.reason, `${path} says why its other inserts record nothing`);
    }
});
