"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.POSTING_RULE_WRITER_CENSUS = exports.SQL_STATE_WRITERS = exports.RECORD_STATE_WRITERS = exports.OTHER_UPSERTS = void 0;
/**
 * Every managed UPDATE is classified. An admitted writer names the move.
 * The four remaining capability writers refuse workflow subscriptions:
 *  - no compiled caller-writable input contract admits a machine state field,
 *    so the generic update writer cannot move a machine either.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const workflows_js_1 = require("../../packages/compiler/src/workflows.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const UPDATE = /UPDATE\s+(?:north_star_module\.|\$\{)/giu;
/**
 * An upsert of a managed table writes columns as an UPDATE does (s1 review
 * finding 1): `INSERT INTO <managed> ... ON CONFLICT ... DO UPDATE SET`,
 * within one SQL template.
 */
const UPSERT = /INSERT\s+INTO\s+(?:north_star_module\.|\$\{)[^`;]*?ON\s+CONFLICT\b[^`;]*?DO\s+UPDATE\s+SET/giu;
/** Every ON CONFLICT DO UPDATE, whatever its target (s1b review finding 1). */
const DO_UPDATE = /DO\s+UPDATE\s+SET/giu;
/**
 * Upserts the managed-table pattern above does not count, each with what it
 * writes: platform and internal tables, or a managed balance projection whose
 * table name is a format placeholder. None writes a machine state column.
 */
exports.OTHER_UPSERTS = Object.freeze({
    'packages/postgres-provider/src/composed-application-runtime.ts': {
        count: 5,
        reason: 'Tenant, environment and local demo policy rows (platform tables).',
    },
    'packages/postgres-provider/src/customization-service.ts': {
        count: 1,
        reason: 'An upgrade refusal row (platform table).',
    },
    'packages/postgres-provider/src/module-storage-materializer.ts': {
        count: 4,
        reason: 'Attempt claims, backfill checkpoints and reference counts (internal tables), and the balance projection rebuild written through a %s table placeholder.',
    },
    'packages/postgres-provider/src/workflow-consumer.ts': {
        count: 2,
        reason: 'A receipt scan position and a date registration re-derived from the stored value (platform tables).',
    },
    'apps/api/src/staff-identity.ts': {
        count: 1,
        reason: 'A staff ceremony row (platform table).',
    },
    'apps/api/src/staff-decisions.ts': {
        count: 1,
        reason: "OWNER-ACTIVATION-3: the staff worker's waiting notice for one approved attempt, kept current (platform table).",
    },
});
/** A machine's derived state field named in source (s1 review finding 2). */
const MACHINE_LITERAL = /derived_state_field\.machine\.(?:([a-z][a-z0-9_]*)|\$\{spec\.entities\.order\}_lifecycle)/gu;
const SQL_UPDATE = /UPDATE\s+(?:north_star_module\.|%I|%s|%\d\$I)/giu;
const SUPPLIED = 'A supplied record type: Customize offers linked steps only on types an owner built, and this machine declares none, so its records never have another one.';
exports.RECORD_STATE_WRITERS = Object.freeze({
    'packages/postgres-provider/src/module-runtime-interpreter.ts': {
        updates: 5,
        names: true,
        reason: 'transitionRecordState names each move (recordTransitions). The updateRecord input contract excludes state fields. Archive and restore write the archive column. After rechecking the preview and live claims, executeLineFill increments only the locked header revision for the trusted tenant, environment and authorized company. LINK-SET-LATER-S1: setRecordLink writes one optional link column and the revision (never a state field).',
    },
    'packages/postgres-provider/src/billed-line-removal.ts': {
        updates: 1,
        reason: 'SEVERAL-UNITS-1: archives the draft invoice lines of a line that is removed. No machine moves.',
    },
    'packages/postgres-provider/src/purchasing-order-lifecycle.ts': {
        updates: 2,
        machines: ['purchase_order_lifecycle'],
        reason: 'Close, reopen and cancel of a purchase order; the second UPDATE amends a line quantity.',
        holdsNothing: SUPPLIED,
    },
    'packages/postgres-provider/src/fulfillment-lifecycle.ts': {
        updates: 4,
        upserts: 1,
        machines: ['sales_order_lifecycle'],
        namesChoice: true,
        reason: 'Close and cancel of a sales order; the other three write reservation_state, a choice field; the upsert writes a fulfilment balance projection. PART-FOR-JOB-1: Release of a hold an arrival made names its move, as every other release of a hold does.',
        holdsNothing: SUPPLIED,
    },
    'packages/postgres-provider/src/settlement-capability-executor.ts': {
        updates: 1,
        // Families: receivables (order: sales_order), payables (order: purchase_order).
        machines: ['sales_order_lifecycle', 'purchase_order_lifecycle'],
        reason: 'Confirm (draft to released) and reopen (closed to released).',
        holdsNothing: SUPPLIED,
    },
    'packages/postgres-provider/src/inventory-posting-service.ts': {
        updates: 6,
        upserts: 2,
        reason: 'Receipt, shipment, reservation, stock count and transaction state are choice fields, not machine state; the sales order machine is only read (assertReleasedSalesOrder); the upserts write shipped-progress and balance projections.',
    },
    'packages/postgres-provider/src/document-stock.ts': {
        updates: 1,
        names: true,
        reason: 'The guarded declared header update names its stored transition.',
    },
    'packages/postgres-provider/src/line-stock-owed.ts': {
        updates: 1,
        reason: 'The quantity a return line no longer owes, on the lines of a confirmed return; no state column is written.',
    },
    'packages/postgres-provider/src/stock-count-route.ts': {
        updates: 2,
        reason: 'Stock count state is a choice field; lines take counts.',
    },
    'packages/postgres-provider/src/open-item-capability-executor.ts': {
        updates: 3,
        names: true,
        reason: 'Every changed item returns its company and state to the command collector. The other updates archive application and supplied lines.',
    },
    'packages/postgres-provider/src/line-stock-draft.ts': {
        updates: 1,
        names: true,
        reason: 'PARTS-FROM-STOCK: the draft step readies the slip it made and discards a stale Ready slip or return, each a declared capability move (assertRecordStateMove) applied only from its from-state (recordTransitions).',
    },
    'packages/postgres-provider/src/line-stock-hold.ts': {
        updates: 5,
        namesChoice: true,
        reason: 'CUSTOM-RESERVATION-SOURCE-1: a hold (a supplied reservation row) moves Active -> Released only from Active, by a release move of its record or by the posting that takes it; each release names its move (recordTransitions). APPROVAL-COMPOSES-1 (review round 4, rule C): the third changes only the reason of holds already Released by a declined approval, once a later move has answered it; no state moves. PART-FOR-JOB-1: the fourth lowers the quantity of a hold that stays Active, when its line needs less. LINES-MOVE-1: the fifth gives a live hold the record its line went to; no state moves.',
        holdsNothing: 'A reservation has a choice field and no lifecycle, so no action of it does a linked step.',
    },
    'packages/postgres-provider/src/fulfillment-projections.ts': {
        updates: 1,
        upserts: 1,
        reason: 'Archives a fulfilment progress projection row; the upsert writes that projection.',
    },
    'packages/postgres-provider/src/received-quantity-projection.ts': {
        updates: 1,
        upserts: 1,
        reason: 'Archives a received-quantity projection row; the upsert writes that projection.',
    },
    'packages/postgres-provider/src/goods-receipt.ts': {
        updates: 0,
        upserts: 1,
        reason: 'The upsert (goods-receipt.ts ~536) writes a received quantity and unit on the received-progress projection; the purchase order machine is only read (released check).',
    },
    'packages/postgres-provider/src/module-storage-materializer.ts': {
        updates: 2,
        upserts: 1,
        initialStateBackfill: true,
        reason: 'Storage backfill fills only NULL cells of a new column (a new machine starts at its initial state, which is no declared transition) and archives and rebuilds a balance projection row, outside any governed command.',
    },
});
/** SQL definers that UPDATE a table named at run time. */
exports.SQL_STATE_WRITERS = Object.freeze({
    'db/migrations/0117_hosted_card_collection.sql': {
        updates: 3,
        names: true,
        reason: 'Issue and Apply name their declared state transitions. Re-review changes the draft posting date.',
        holdsNothing: "An open item is moved by its core alone: the compiler refuses an ordinary action on its machine ('Only the open-item core moves an open item's state'), and only an ordinary action does a linked step.",
    },
    'db/migrations/0079_ledger_document_post.sql': {
        updates: 1,
        machines: ['bookkeeping_draft_lifecycle'],
        names: true,
        reason: 'The effective definition of this writer is replaced by 0095, which records its guarded header move.',
        holdsNothing: SUPPLIED,
    },
    'db/migrations/0095_document_transition_occurrence.sql': {
        updates: 1,
        machines: ['bookkeeping_draft_lifecycle'],
        names: true,
        reason: 'The replacement definer names the move after the one-row check.',
        holdsNothing: SUPPLIED,
    },
    'db/migrations/0102_ledger_cost_objects.sql': {
        updates: 1,
        machines: ['bookkeeping_draft_lifecycle'],
        names: true,
        reason: 'The journal definer records the Ready-to-Posted move after its guarded header update.',
        holdsNothing: SUPPLIED,
    },
    'db/migrations/0154_ledger_scheduled_reversals.sql': {
        updates: 1,
        machines: ['bookkeeping_draft_lifecycle'],
        names: true,
        reason: 'REVERSE-1 re-declares the journal definer (0102): the same Ready-to-Posted move after its guarded header update, plus the reverse-on obligation row.',
        holdsNothing: SUPPLIED,
    },
    'db/migrations/0127_customer_link_decisions.sql': {
        updates: 1,
        names: true,
        reason: 'X14 Decide moves only a customer-designated edge, names it with north_star_internal.record_transitions and writes one trust receipt, as the generic transition writer does. Admission refuses any recordTransitioned or conditionOnRecord workflow on it.',
    },
    'db/migrations/0203_customer_decision_stock_moves.sql': {
        updates: 1,
        names: true,
        reason: 'HOLD-WRITERS-1 re-declares the customer decision definer (0127): the same single move of a customer-designated edge, named the same way, plus one refusal while a slip waits on the record.',
    },
    'db/migrations/0264_record_holds.sql': {
        updates: 1,
        names: true,
        reason: 'BOOKING-EDGES-1 re-declares the customer decision definer (0203): the same single move, which now also tells what the record has.',
    },
    'db/migrations/0317_supplier_tax.sql': {
        updates: 1,
        machines: ['bookkeeping_draft_lifecycle'],
        names: true,
        reason: 'SALES-TAX-T7A re-declares the journal definer (0154): the same Ready-to-Posted move after its guarded header update, plus what a hand line on a tax account is for.',
        holdsNothing: SUPPLIED,
    },
    'db/migrations/0302_credit_limit_closed.sql': {
        updates: 1,
        reason: 'CREDIT-LIMIT-2 turns a 0 into empty in the one limit column of a customer type, one time, when the rule first goes live. It moves no state.',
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
const design = (path) => JSON.parse((0, node_fs_1.readFileSync)(path, 'utf8'));
/**
 * The machines writers move. BUILT-IN-OUT-1: the orders the application no
 * longer ships are read from the frozen design until their writers go too.
 */
const authored = design('test/fixtures/orders-design/app.authored.json');
const shipped = design('apps/web/release/app.authored.json');
/** Settlement builds its machine from spec.entities.order: every family. */
function settlementFamilies() {
    return ['receivables', 'payables'].map((family) => {
        const order = /order: '([a-z_]+)'/u.exec((0, node_fs_1.readFileSync)(`packages/postgres-provider/src/${family}-capability-executor.ts`, 'utf8'))?.[1];
        strict_1.default.ok(order, `${family} names its order entity`);
        return `${order}_lifecycle`;
    });
}
/** The machines whose derived state field a source file names. */
function namedMachines(text) {
    // Only settlement's family template is expanded; any other run-time machine
    // name cannot be derived, so it fails closed here.
    strict_1.default.equal(text.match(/derived_state_field\.machine\.\$\{/gu)?.length ?? 0, text.match(/derived_state_field\.machine\.\$\{spec\.entities\.order\}_lifecycle/gu)?.length ?? 0, 'a writer names a machine state field by a template the census cannot expand');
    const found = new Set();
    for (const match of text.matchAll(MACHINE_LITERAL))
        for (const machine of match[1] ? [match[1]] : settlementFamilies())
            found.add(machine);
    return [...found].sort();
}
(0, node_test_1.default)('every UPDATE or upsert of a managed table is classified by the machines it moves', () => {
    const found = {};
    for (const path of [...sources('packages'), ...sources('apps')]) {
        const text = (0, node_fs_1.readFileSync)(path, 'utf8');
        const counts = [
            text.match(UPDATE)?.length ?? 0,
            text.match(UPSERT)?.length ?? 0,
        ];
        if (counts[0] || counts[1])
            found[path.replaceAll('\\', '/')] = counts;
    }
    strict_1.default.deepEqual(Object.fromEntries(Object.entries(found).sort()), Object.fromEntries(Object.entries(exports.RECORD_STATE_WRITERS)
        .map(([path, writer]) => [path, [writer.updates, writer.upserts ?? 0]])
        .sort()), 'a managed-table UPDATE or upsert was added or removed: classify it in RECORD_STATE_WRITERS');
    for (const [path, writer] of Object.entries(exports.RECORD_STATE_WRITERS)) {
        strict_1.default.ok(writer.reason, `${path} says what its UPDATEs write`);
        const named = namedMachines((0, node_fs_1.readFileSync)(path, 'utf8'));
        // The machines a writer moves are derived from the state fields it names,
        // so a listed writer that starts naming a second machine reds here.
        if (writer.machines)
            strict_1.default.deepEqual(named, [...writer.machines].sort(), `${path} names the state fields of exactly the machines it lists`);
        // A file that names a machine state field and is not listed as moving
        // one must say why it only reads it.
        else if (!writer.names && named.length)
            strict_1.default.match(writer.reason, /only read/u, `${path} names a machine state field: list the machines it moves`);
    }
});
(0, node_test_1.default)('every ON CONFLICT DO UPDATE is a counted managed upsert or a listed other upsert', () => {
    const found = {};
    for (const path of [...sources('packages'), ...sources('apps')]) {
        const count = (0, node_fs_1.readFileSync)(path, 'utf8').match(DO_UPDATE)?.length ?? 0;
        if (count)
            found[path.replaceAll('\\', '/')] = count;
    }
    const expected = {};
    for (const [path, writer] of Object.entries(exports.RECORD_STATE_WRITERS))
        if (writer.upserts)
            expected[path] = writer.upserts;
    for (const [path, other] of Object.entries(exports.OTHER_UPSERTS))
        expected[path] = (expected[path] ?? 0) + other.count;
    strict_1.default.deepEqual(Object.fromEntries(Object.entries(found).sort()), Object.fromEntries(Object.entries(expected).sort()), 'an upsert the managed-table pattern cannot see was added: count it or list it in OTHER_UPSERTS');
});
// s1b review finding 2, partly: a literal state field inside a write
// statement reds; a state column passed through a variable is still only the
// reason's word (named in the packet record).
(0, node_test_1.default)('a writer that only reads a machine writes no state field in an UPDATE or upsert', () => {
    for (const [path, writer] of Object.entries(exports.RECORD_STATE_WRITERS)) {
        if (writer.machines || writer.names)
            continue;
        const text = (0, node_fs_1.readFileSync)(path, 'utf8');
        for (const machine of namedMachines(text))
            for (const statement of text.match(/(?:UPDATE\s+(?:north_star_module\.|\$\{)|ON\s+CONFLICT\b)[^`;]*/giu) ?? [])
                strict_1.default.doesNotMatch(statement, new RegExp(`derived_state_field\\.machine\\.${machine}\\b`, 'u'), `${path} writes ${machine}'s state in a statement it says only reads`);
    }
});
(0, node_test_1.default)('only the storage backfill may write an initial state without naming a move', () => {
    strict_1.default.deepEqual(Object.entries(exports.RECORD_STATE_WRITERS)
        .filter(([, writer]) => writer.initialStateBackfill)
        .map(([path]) => path), ['packages/postgres-provider/src/module-storage-materializer.ts'], 'exactly one writer is an allowed initial-state backfill');
    const materializer = (0, node_fs_1.readFileSync)('packages/postgres-provider/src/module-storage-materializer.ts', 'utf8');
    strict_1.default.match(materializer, /AND \$\{quoted\(located\.column\.physicalName\)\} IS NULL/u, 'the backfill fills only NULL cells, so it never changes a stored state');
});
(0, node_test_1.default)('every SQL UPDATE of a run-time table is classified', () => {
    const found = {};
    for (const name of (0, node_fs_1.readdirSync)('db/migrations')) {
        const path = `db/migrations/${name}`;
        const count = (0, node_fs_1.readFileSync)(path, 'utf8').match(SQL_UPDATE)?.length ?? 0;
        if (count)
            found[path] = count;
    }
    const emitting = Object.keys(found).filter((path) => /PERFORM north_star_internal\.record_transitions\(/u.test((0, node_fs_1.readFileSync)(path, 'utf8')));
    strict_1.default.deepEqual(emitting, [
        'db/migrations/0095_document_transition_occurrence.sql',
        'db/migrations/0102_ledger_cost_objects.sql',
        'db/migrations/0117_hosted_card_collection.sql',
        'db/migrations/0127_customer_link_decisions.sql',
        'db/migrations/0154_ledger_scheduled_reversals.sql',
        'db/migrations/0203_customer_decision_stock_moves.sql',
        'db/migrations/0264_record_holds.sql',
        'db/migrations/0317_supplier_tax.sql',
    ]);
    strict_1.default.deepEqual(found, Object.fromEntries(Object.entries(exports.SQL_STATE_WRITERS).map(([path, writer]) => [
        path,
        writer.updates,
    ])), 'a SQL UPDATE of a run-time table was added: classify it in SQL_STATE_WRITERS');
});
(0, node_test_1.default)('every machine another writer moves is refused by recordTransitioned admission', () => {
    const admissible = (0, workflows_js_1.workflowTransitionTargets)(authored);
    const moved = new Set([
        ...Object.values(exports.RECORD_STATE_WRITERS),
        ...Object.values(exports.SQL_STATE_WRITERS),
    ].flatMap((writer) => (writer.names ? [] : (writer.machines ?? []))));
    strict_1.default.ok(moved.size > 0, 'the census lists the machines kernels move');
    for (const local of moved) {
        const machineId = `${authored.package.namespace}:machine.${local}`;
        const machine = authored.stateMachines.find((candidate) => candidate.machineId === machineId);
        strict_1.default.ok(machine, `${machineId} is declared by the first-party release`);
        strict_1.default.equal(admissible.has(machine.entity.targetId), false, `${machineId} is moved outside the generic writer but admission admits it`);
    }
});
// X3 A2: a transition guard binds only a machine no kernel writer moves; the
// compiler's list is this census, exactly, so the two cannot drift.
(0, node_test_1.default)('the compiler refuses a guard on exactly the machines the census lists as kernel-moved', () => {
    const moved = new Set([
        ...Object.values(exports.RECORD_STATE_WRITERS),
        ...Object.values(exports.SQL_STATE_WRITERS),
    ].flatMap((writer) => writer.machines ?? []));
    strict_1.default.deepEqual([...workflows_js_1.KERNEL_MOVED_MACHINES].sort(), [...moved].sort());
    const guardable = (0, workflows_js_1.guardableMachineIds)(authored);
    for (const local of moved)
        strict_1.default.equal(guardable.has(`${authored.package.namespace}:machine.${local}`), false, `${local} is moved outside the generic writer but a guard may bind it`);
});
// X30 (X15): every writer of a machine state column -- the generic writer
// and each capability that moves a machine -- runs the single state writer's
// check (record-state-move.ts) before its UPDATE: an approved edge moves only
// with a decision consumed in that transaction, and a capability only by the
// transitions it declares. Open-item machines are tenant-declared and carry
// no generic transition, so no approval can bind them (compiledApprovalBindings).
(0, node_test_1.default)('every machine writer runs the single state writer check (X15)', () => {
    for (const [path, writer] of Object.entries(exports.RECORD_STATE_WRITERS)) {
        if (!writer.machines && !writer.names)
            continue;
        strict_1.default.match((0, node_fs_1.readFileSync)(path, 'utf8'), /await assertRecordStateMove\(/u, `${path} moves a machine without the single state writer's check`);
    }
});
(0, node_test_1.default)('each admitted TypeScript writer names its moves at one call site', () => {
    const callers = {};
    for (const path of sources('packages')) {
        const count = (0, node_fs_1.readFileSync)(path, 'utf8').match(/await recordTransitions\(/gu)?.length ??
            0;
        if (count)
            callers[path.replaceAll('\\', '/')] = count;
    }
    strict_1.default.deepEqual(callers, Object.fromEntries(Object.entries(exports.RECORD_STATE_WRITERS)
        .filter(([, writer]) => writer.names || writer.namesChoice)
        .map(([path]) => [path, 1])), 'each admitted writer has one emitting call site');
});
/** The live body of every SQL function: the last definition of its name. */
function liveSqlFunctions() {
    const live = new Map();
    for (const name of (0, node_fs_1.readdirSync)('db/migrations').sort()) {
        const path = `db/migrations/${name}`;
        for (const match of (0, node_fs_1.readFileSync)(path, 'utf8').matchAll(/CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+([a-z_.]+)\s*\(.*?\bAS\s+(\$[a-z_]*\$)(.*?)\2/gsu))
            live.set(match[1], { path, body: match[3] });
    }
    return live;
}
// BOOKING-EDGES-1 (round 6, B1): the customer's door forgot it, and a unit
// that a job had was freed. A mover added later fails here until it tells,
// whether it is written with PERFORM or as one SELECT.
(0, node_test_1.default)('every mover of a record tells what that record has, or says why it never has anything', () => {
    const untold = [];
    /** Each named move is told before the next one, close behind it. */
    const tells = (source, names, told) => source
        .split(names)
        .slice(1)
        .every((after) => told.test(after.slice(0, 900)));
    const quiet = { ...exports.RECORD_STATE_WRITERS, ...exports.SQL_STATE_WRITERS };
    for (const path of [...sources('packages'), ...sources('apps')]) {
        const source = (0, node_fs_1.readFileSync)(path, 'utf8');
        const file = path.replaceAll('\\', '/');
        const writer = exports.RECORD_STATE_WRITERS[file];
        const moves = /await recordTransitions\(/u.test(source) ||
            (writer?.machines?.length ?? 0) > 0;
        if (!moves || writer?.holdsNothing)
            continue;
        if (!/await recordTransitions\(/u.test(source) ||
            !tells(source, /await recordTransitions\(/u, /await writeOwnMove\(/u))
            untold.push(file);
    }
    const movers = [...liveSqlFunctions()].filter(([, { body }]) => /\brecord_transitions\s*\(/u.test(body));
    strict_1.default.ok(movers.some(([name]) => name === 'platform.contact_decide'), 'the census reads the live SQL movers');
    for (const [name, { path, body }] of movers)
        if (!exports.SQL_STATE_WRITERS[path]?.holdsNothing &&
            !tells(body, /\brecord_transitions\s*\(/u, /\brecord_hold_answered\s*\(/u))
            untold.push(`${path}: ${name}`);
    strict_1.default.deepEqual(untold, [], 'a mover does not tell what its record has');
    // The reason is a fact of the design those records stand in, not only a sentence.
    for (const [path, writer] of Object.entries(quiet))
        for (const local of writer.holdsNothing ? (writer.machines ?? []) : []) {
            const machine = authored.stateMachines.find(({ machineId }) => machineId === `${authored.package.namespace}:machine.${local}`);
            strict_1.default.ok(machine?.transitions?.length, `${path}: ${local} is shipped`);
            strict_1.default.ok(machine.transitions.every((move) => move.linkedSteps === undefined), `${path} moves ${local}, whose actions do linked steps now: it must tell what its records have`);
        }
});
(0, node_test_1.default)('no compiled caller-writable input contract admits a machine state field', () => {
    const compiled = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled')).application.compiled;
    const stateFields = new Set(shipped.stateMachines.map(({ machineId }) => machineId.replace(':', ':derived_state_field.')));
    strict_1.default.ok(stateFields.size > 0, 'the first-party release declares machines');
    const reference = compiled.bundle.releaseManifest.projections.find((projection) => projection.familyId ===
        'northstar.compiler:projection-family.operation-catalog');
    strict_1.default.ok(reference, 'the operation catalog projection is present');
    const decode = (hash) => {
        const artifact = compiled.bundle.artifacts.find((candidate) => candidate.contentHash === hash);
        strict_1.default.ok(artifact, `artifact ${hash} is present`);
        return JSON.parse(new TextDecoder().decode(artifact.canonicalBytes));
    };
    const manifest = decode(reference.artifactRoot);
    const operations = manifest.chunks.flatMap(({ contentHash }) => decode(contentHash).operations ?? []);
    strict_1.default.ok(operations.length > 0, 'the catalog lists operations');
    for (const operation of operations)
        for (const fieldId of operation.inputContract?.writableFieldIds ?? [])
            strict_1.default.equal(stateFields.has(fieldId), false, `${operation.operationId} admits machine state ${fieldId} as caller input`);
});
/**
 * POSTING-RULES-2 (batch-246 review item 5): for every state writer above,
 * the check by which an owner's posting rule's post and reverse steps cannot
 * be skipped or doubled. A writer added to either list without a line here
 * reds; one that cannot be covered must be refused at save time first.
 */
exports.POSTING_RULE_WRITER_CENSUS = Object.freeze({
    'packages/postgres-provider/src/module-runtime-interpreter.ts': 'The press: a named step calls platform.posting_rule_step after its write (postRuleStep); every write prepares through the freeze and lock. #runLinkedMove (B of a linked step) never posts: a linked step on a ruled move is refused at compile (linkedStepBypassesRule, linked-step-admission).',
    'packages/postgres-provider/src/purchasing-order-lifecycle.ts': 'Engine-moved machine: postingRule.kernelMoved.',
    'packages/postgres-provider/src/fulfillment-lifecycle.ts': 'Engine-moved machine and choice fields: postingRule.kernelMoved.',
    'packages/postgres-provider/src/settlement-capability-executor.ts': 'Engine-moved machines: postingRule.kernelMoved.',
    'packages/postgres-provider/src/inventory-posting-service.ts': 'Choice fields of types with no lifecycle machine: postingRule.step.',
    'packages/postgres-provider/src/document-stock.ts': 'Moves only a stock documentPosting header: postingRule.postedElsewhere.',
    'packages/postgres-provider/src/billed-line-removal.ts': 'Archives draft invoice lines: moves no record.',
    'packages/postgres-provider/src/line-stock-owed.ts': 'A quantity of a stock documentPosting line: moves no record.',
    'packages/postgres-provider/src/stock-count-route.ts': 'Choice fields, no machine: postingRule.step.',
    'packages/postgres-provider/src/open-item-capability-executor.ts': 'An open item machine admits no generic step: postingRule.step.',
    'packages/postgres-provider/src/line-stock-draft.ts': 'Moves only slips and returns (stock documentPosting headers): postingRule.postedElsewhere.',
    'packages/postgres-provider/src/line-stock-hold.ts': 'Moves hold rows (a choice field), never the owner record: no rule step.',
    'packages/postgres-provider/src/fulfillment-projections.ts': 'Projection rows only.',
    'packages/postgres-provider/src/received-quantity-projection.ts': 'Projection rows only.',
    'packages/postgres-provider/src/goods-receipt.ts': 'Projection rows only.',
    'packages/postgres-provider/src/module-storage-materializer.ts': 'Fills a new machine with its initial state, never the posted state: postingRule.postedInitial.',
    'db/migrations/0117_hosted_card_collection.sql': 'Open items: postingRule.step.',
    'db/migrations/0079_ledger_document_post.sql': 'Bookkeeping draft: postingRule.kernelMoved.',
    'db/migrations/0095_document_transition_occurrence.sql': 'Bookkeeping draft: postingRule.kernelMoved.',
    'db/migrations/0102_ledger_cost_objects.sql': 'Bookkeeping draft: postingRule.kernelMoved.',
    'db/migrations/0154_ledger_scheduled_reversals.sql': 'Bookkeeping draft: postingRule.kernelMoved.',
    'db/migrations/0317_supplier_tax.sql': 'Bookkeeping draft: postingRule.kernelMoved.',
    'db/migrations/0127_customer_link_decisions.sql': 'Customer decision: postingRule.customerDecision and the compiler sentence.',
    'db/migrations/0203_customer_decision_stock_moves.sql': 'Customer decision: postingRule.customerDecision and the compiler sentence.',
    'db/migrations/0302_credit_limit_closed.sql': 'Empties a 0 in the limit field of a customer type; it moves no state, so no posting rule is met.',
    'db/migrations/0264_record_holds.sql': 'Customer decision: postingRule.customerDecision and the compiler sentence.',
});
(0, node_test_1.default)('every state writer says how a posting rule cannot be skipped or doubled (POSTING-RULES-2)', () => {
    strict_1.default.deepEqual(Object.keys(exports.POSTING_RULE_WRITER_CENSUS).sort(), [
        ...Object.keys(exports.RECORD_STATE_WRITERS),
        ...Object.keys(exports.SQL_STATE_WRITERS),
    ].sort(), 'a state writer has no posting-rule census line');
});
/**
 * POSTING-RULES-3 (review M-2): the census is file-level, so a new caller of
 * the shared executor inside a listed file would pass it unseen. Each caller
 * of `executeMutationOnClient(` in the interpreter is named here with how it
 * meets a posting rule; the linked move's run-time refusal is pinned before
 * its write.
 */
const EXECUTOR_CALLERS = Object.freeze({
    '#executeOperation': 'The press: recordMoveAfter posts after the write (post, reverse, or the edit guard).',
    '#runLinkedMove': 'A linked move: recordMoveAfter, built before the write, refuses a ruled step (linkedMoveBypassesRule; the compile refuses it first).',
});
(0, node_test_1.default)('every caller of the shared executor names how it meets a posting rule (POSTING-RULES-3, review M-2)', () => {
    const source = (0, node_fs_1.readFileSync)('packages/postgres-provider/src/module-runtime-interpreter.ts', 'utf8');
    const calls = [...source.matchAll(/await executeMutationOnClient\(/gu)].map((match) => {
        const before = source.slice(0, match.index);
        const method = [
            ...before.matchAll(/\n {2}(?:async )?(#[A-Za-z]+)\(/gu),
        ].at(-1)?.[1];
        return method ?? '(outside a method)';
    });
    strict_1.default.deepEqual(calls.sort(), Object.keys(EXECUTOR_CALLERS).sort(), 'a caller of the shared executor has no posting-rule line');
    // ONE-DOOR-1: both callers build the one door before they write, and run its
    // stages after; nobody posts or refreshes totals beside it.
    for (const [method, door] of [
        ['  async #executeOperation(', "door: 'press'"],
        ['  async #runLinkedMove(', "door: 'linkedMove'"],
    ]) {
        const start = source.indexOf(method);
        const body = source.slice(start, source.indexOf('\n  }\n', start));
        let at = 0;
        for (const call of [
            'recordMoveAfter({',
            door,
            'await executeMutationOnClient(',
            'after.totals({',
            'after.engines(',
        ]) {
            const found = body.indexOf(call, at);
            strict_1.default.ok(found > 0, `${method.trim()} does not reach ${call} in order`);
            at = found;
        }
    }
    strict_1.default.equal(source.match(/recordMoveAfter\(\{/gu)?.length, 2);
    strict_1.default.doesNotMatch(source, /postRuleStep\(|'SELECT platform\.posting_rule_step/u, 'the interpreter posts beside the one door');
    const door = (0, node_fs_1.readFileSync)('packages/postgres-provider/src/record-move-after.ts', 'utf8');
    strict_1.default.match(door, /linkedMoveBypassesRule\(/u);
    strict_1.default.doesNotMatch(door, /UPDATE |INSERT /u, 'the door writes no record');
});
