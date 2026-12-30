"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-588 (estimate 103 s)
/**
 * OPEN-ITEM-1 slices 1 and 2 on PostgreSQL: tenant-declared receivables (a
 * fee note with lines, a line-less receipt, a credit note with lines, and an
 * application type for each credit-side type) go draft -> issue (numbered
 * per company and series) -> applied -> unapplied or void, on two companies
 * of one tenant. Each assertion message names the check whose removal reds
 * it (rule 8; test/evidence/OPEN-ITEM-1-s1.expected-red.json and -s2).
 * One install, self-contained subtests: each creates its own records.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = require("pg");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const inventory_provider_error_mappings_js_1 = require("../../packages/postgres-provider/src/inventory-provider-error-mappings.js");
const inventory_write_invariants_js_1 = require("../../packages/postgres-provider/src/inventory-write-invariants.js");
const inventory_posting_capability_executor_js_1 = require("../../packages/postgres-provider/src/inventory-posting-capability-executor.js");
const open_item_capability_executor_js_1 = require("../../packages/postgres-provider/src/open-item-capability-executor.js");
const receiving_capability_executor_js_1 = require("../../packages/postgres-provider/src/receiving-capability-executor.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const NS = 'northstar.app:';
/** An input decimal in canonical spelling ("40.00" is sent as "40"). */
const canonical = (value) => value.includes('.') ? value.replace(/0+$/u, '').replace(/\.$/u, '') : value;
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
const outcome = (promise) => promise.then((result) => result.outcome === 'succeeded' ? 'succeeded' : JSON.stringify(result), (error) => `${String(error.code)} ${error.message}`);
(0, node_test_1.default)('OPEN-ITEM-1-s1: draft -> issue (numbered per company) -> one receipt applied, on two companies', { timeout: 1_800_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('open-items', async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const tenantSlug = 'open-items';
        const runtime = await (0, composed_application_runtime_js_1.createComposedApplicationRuntime)({
            // The base release's own capabilities (startRuntime's list) and
            // the open-item core.
            capabilityOperationExecutorFactories: [
                inventory_posting_capability_executor_js_1.INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY,
                receiving_capability_executor_js_1.RECEIVING_CAPABILITY_EXECUTOR_FACTORY,
                ...open_item_capability_executor_js_1.OPEN_ITEM_CAPABILITY_EXECUTOR_FACTORIES,
            ],
            // Slice 3: the role is declared by the Customize members (the same
            // compiled release as the hand-declared role; unit-proved), with a
            // fee-note validation rule beside it.
            compiledApplication: (0, open_item_fixture_js_1.openItemApplication)({
                customize: [open_item_fixture_js_1.noteValidation],
            }),
            databaseUrl,
            inventoryScopeProvisioning: composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE,
            localDemoIdentity: true,
            migrationsDirectory: customization_fixture_js_1.migrationsDirectory,
            providerErrorMappings: inventory_provider_error_mappings_js_1.INVENTORY_PROVIDER_ERROR_MAPPINGS,
            writeInvariants: inventory_write_invariants_js_1.INVENTORY_WRITE_INVARIANTS,
            tenantSlug,
        });
        try {
            await run(t, runtime, pool, databaseUrl, tenantSlug, String(connection.database));
        }
        finally {
            await runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
async function run(t, runtime, pool, databaseUrl, tenantSlug, databaseName) {
    const world = (0, agent_world_js_1.worldOver)(runtime, databaseName, databaseUrl, tenantSlug);
    const { tenant, environment } = (await pool.query(`SELECT p.tenant_id AS tenant, p.environment_id AS environment
         FROM platform.active_release_pointers p JOIN platform.tenants tn ON tn.id = p.tenant_id
        WHERE tn.slug = $1`, [tenantSlug])).rows[0];
    // The released storage plan, read as the core reads it.
    const plan = (await pool.query(`SELECT convert_from(blob.canonical_bytes, 'UTF8')::jsonb AS plan
         FROM platform.active_release_pointers p
         JOIN platform.tenant_release_projection_links projection USING (tenant_id, environment_id, release_id)
         JOIN platform.tenant_release_chunk_links chunk USING (tenant_id, environment_id, release_id, projection_instance_id)
         JOIN platform.release_artifact_blobs blob ON blob.content_hash = chunk.chunk_hash
           AND blob.artifact_kind = 'projectionChunk'
        WHERE (p.tenant_id, p.environment_id) = ($1,$2)
          AND projection.projection_family_id = 'northstar.compiler:projection-family.storage-target'`, [tenant, environment])).rows[0].plan;
    const physical = (entityId) => {
        const entity = plan.entities.find((entry) => entry.entityId === entityId);
        return {
            table: `north_star_module.${(0, pg_1.escapeIdentifier)(entity.physicalTableName)}`,
            column: (fieldId) => (0, pg_1.escapeIdentifier)(entity.columns.find((entry) => entry.canonicalFieldId === fieldId)
                .physicalName),
            relation: (relationId) => (0, pg_1.escapeIdentifier)(plan.relations.find((entry) => entry.relationId === relationId)
                .relationColumn.physicalName),
        };
    };
    const stateField = (local) => `${NS}derived_state_field.machine.custom_${local}`;
    const stored = async (kind, recordId) => {
        const entity = kind === 'fee_note' ? open_item_fixture_js_1.NOTE : kind === 'receipt' ? open_item_fixture_js_1.RECEIPT : open_item_fixture_js_1.CREDIT;
        const f = kind === 'fee_note' ? open_item_fixture_js_1.note : kind === 'receipt' ? open_item_fixture_js_1.receipt : open_item_fixture_js_1.credit;
        const p = physical(entity);
        const row = (await pool.query(`SELECT revision::text AS revision, ${p.column(f('number'))} AS number,
                ${p.column(f('total'))}::text AS total, ${p.column(f('applied'))}::text AS applied,
                ${p.column(f('balance'))}::text AS balance, ${p.column(stateField(kind))} AS state
           FROM ${p.table} WHERE (tenant_id, environment_id, record_id) = ($1,$2,$3)`, [tenant, environment, recordId])).rows[0];
        return {
            number: row.number ?? null,
            total: row.total ?? null,
            applied: row.applied ?? null,
            balance: row.balance ?? null,
            revision: Number(row.revision),
            state: String(row.state).replace(`${NS}state.custom_${kind}_`, ''),
        };
    };
    /** The live lines of a fee note (or a credit note): ID and revision. */
    const liveLines = async (noteId, lines = open_item_fixture_js_1.NOTE_LINES, parent = open_item_fixture_js_1.NOTE_LINES_PARENT) => {
        const p = physical(lines);
        return (await pool.query(`SELECT record_id::text AS "recordId", revision::int AS revision FROM ${p.table}
          WHERE (tenant_id, environment_id) = ($1,$2) AND ${p.relation(parent)} = $3
            AND archived_at IS NULL`, [tenant, environment, noteId])).rows;
    };
    /** Sum of the live application amounts naming `recordId` on one end. */
    const appliedSum = async (end, recordId, entity = open_item_fixture_js_1.APPLICATION, amount = (0, open_item_fixture_js_1.applied)('amount')) => {
        const p = physical(entity);
        return (await pool.query(`SELECT coalesce(sum(${p.column(amount)}), 0.00)::text AS sum FROM ${p.table}
          WHERE (tenant_id, environment_id) = ($1,$2) AND ${p.relation(end)} = $3 AND archived_at IS NULL`, [tenant, environment, recordId])).rows[0].sum;
    };
    const creditSum = (end, recordId) => appliedSum(end, recordId, open_item_fixture_js_1.CREDIT_APPLICATION, (0, open_item_fixture_js_1.credited)('amount'));
    // A second company of the same tenant and environment.
    const companyB = (0, node_crypto_1.randomUUID)();
    const created = await world.invoke('legal_entity_create', {
        recordId: companyB,
        relations: {},
        values: {
            [`${NS}field.legal_entity_name`]: 'Second company',
            [`${NS}field.legal_entity_code`]: 'OPENB',
            [`${NS}field.legal_entity_is_default`]: false,
            [`${NS}field.legal_entity_status`]: `${NS}option.legal_entity_status_active`,
        },
    });
    strict_1.default.equal(created.outcome, 'succeeded', JSON.stringify(created));
    const account = async (name) => {
        const result = await world.invoke('custom_account_create', {
            recordId: (0, node_crypto_1.randomUUID)(),
            relations: {},
            values: { [`${NS}field.custom_account_name`]: name },
        });
        strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
        return result.readBack.recordId;
    };
    const accountA = await account('Harbour Clinic');
    const accountB = await account('Ridge Rentals');
    let lineNumber = 0;
    const addLine = async (noteId, amount, company = agent_world_js_1.COMPANY) => {
        const result = await world.invoke('custom_fee_note_lines_create', {
            recordId: (0, node_crypto_1.randomUUID)(),
            legalEntityId: company,
            values: {
                [(0, open_item_fixture_js_1.line)('line_number')]: String(++lineNumber),
                [(0, open_item_fixture_js_1.line)('item')]: 'Service',
                [(0, open_item_fixture_js_1.line)('amount')]: canonical(amount),
            },
            relations: { [open_item_fixture_js_1.NOTE_LINES_PARENT]: noteId },
        });
        strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
        return result.readBack;
    };
    /** A draft fee note with lines. */
    const draftNote = async (amounts, options = {}) => {
        const company = options.company ?? agent_world_js_1.COMPANY;
        const result = await world.invoke('custom_fee_note_create', {
            recordId: (0, node_crypto_1.randomUUID)(),
            legalEntityId: company,
            values: {
                [(0, open_item_fixture_js_1.note)('name')]: options.name ?? 'Visit',
                [(0, open_item_fixture_js_1.note)('currency')]: options.currency ?? 'CAD',
            },
            relations: { [open_item_fixture_js_1.NOTE_ACCOUNT]: options.party ?? accountA },
        });
        strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
        const noteId = result.readBack.recordId;
        for (const amount of amounts)
            await addLine(noteId, amount, company);
        return noteId;
    };
    const issueInput = async (noteId, total) => ({
        recordId: noteId,
        expectedRevision: (await stored('fee_note', noteId)).revision,
        arguments: {
            total,
            lineSetDigest: (0, index_js_1.openItemLineSetDigest)(await liveLines(noteId)),
        },
    });
    const issueNote = async (noteId, total) => outcome(world.invoke('custom_fee_note_action_issue', await issueInput(noteId, total)));
    const draftReceipt = async (amount, options = {}) => {
        const result = await world.invoke('custom_receipt_create', {
            recordId: (0, node_crypto_1.randomUUID)(),
            legalEntityId: options.company ?? agent_world_js_1.COMPANY,
            values: {
                [(0, open_item_fixture_js_1.receipt)('name')]: 'Bank transfer',
                [(0, open_item_fixture_js_1.receipt)('currency')]: options.currency ?? 'CAD',
                [(0, open_item_fixture_js_1.receipt)('amount')]: canonical(amount),
            },
            relations: { [open_item_fixture_js_1.RECEIPT_ACCOUNT]: options.party ?? accountA },
        });
        strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
        return result.readBack.recordId;
    };
    const issueReceipt = async (receiptId, total) => outcome(world.invoke('custom_receipt_action_issue', {
        recordId: receiptId,
        expectedRevision: (await stored('receipt', receiptId)).revision,
        arguments: { total },
    }));
    const applyInput = async (receiptId, lines) => ({
        recordId: receiptId,
        expectedRevision: (await stored('receipt', receiptId)).revision,
        arguments: {
            lines: lines.map((entry) => ({ applicationId: (0, node_crypto_1.randomUUID)(), ...entry })),
        },
    });
    const apply = async (receiptId, lines) => outcome(world.invoke('custom_receipt_application_create', await applyInput(receiptId, lines)));
    await t.test('an issue numbers per company and series, freezes the figures, and a receipt applies', async () => {
        const first = await draftNote(['40.00', '60.00']);
        const draft = await stored('fee_note', first);
        strict_1.default.equal(draft.number, null, 'a draft fee note carries a number');
        strict_1.default.equal(draft.state, 'draft');
        strict_1.default.equal(await issueNote(first, '100.00'), 'succeeded');
        const issued = await stored('fee_note', first);
        strict_1.default.equal(issued.number, 'FN-000001', 'the first issue in company A is not FN-000001');
        strict_1.default.equal(issued.total, '100.00', 'the stored total is not the sum of the live lines');
        strict_1.default.equal(issued.applied, '0.00');
        strict_1.default.equal(issued.balance, '100.00');
        strict_1.default.equal(issued.state, 'open');
        const second = await draftNote(['5.00']);
        strict_1.default.equal(await issueNote(second, '5.00'), 'succeeded');
        strict_1.default.equal((await stored('fee_note', second)).number, 'FN-000002');
        const other = await draftNote(['7.50'], {
            company: companyB,
            party: accountA,
        });
        strict_1.default.equal(await issueNote(other, '7.50'), 'succeeded');
        strict_1.default.equal((await stored('fee_note', other)).number, 'FN-000001', 'company B did not start its own series: numbers are counted tenant-wide');
        const money = await draftReceipt('30.00');
        strict_1.default.equal(await issueReceipt(money, '30.00'), 'succeeded');
        strict_1.default.equal((await stored('receipt', money)).number, 'RC-000001');
        strict_1.default.equal(await apply(money, [{ target: first, amount: '30.00' }]), 'succeeded');
        const paid = await stored('fee_note', first);
        strict_1.default.deepEqual([paid.applied, paid.balance, paid.state], ['30.00', '70.00', 'partially_settled']);
        const spent = await stored('receipt', money);
        strict_1.default.deepEqual([spent.applied, spent.balance, spent.state], ['30.00', '0.00', 'settled']);
        strict_1.default.equal(await appliedSum(open_item_fixture_js_1.APPLICATION_TARGET, first), '30.00', 'applied is not the sum of the application lines');
        strict_1.default.equal(await appliedSum(open_item_fixture_js_1.APPLICATION_SOURCE, money), '30.00');
    });
    await t.test('a rolled-back issue returns its number: no gap', async () => {
        const before = await draftNote(['1.00']);
        strict_1.default.equal(await issueNote(before, '1.00'), 'succeeded');
        const last = Number(String((await stored('fee_note', before)).number).slice(3));
        // Fail the issue after the number is drawn: the item update refuses.
        const failing = await draftNote(['2.00'], { name: 'Rollback' });
        const p = physical(open_item_fixture_js_1.NOTE);
        await pool.query(`CREATE FUNCTION public.open_item_test_refuse() RETURNS trigger
      LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'test refusal after the number'; END $$`);
        await pool.query(`CREATE TRIGGER open_item_test_refuse BEFORE UPDATE ON ${p.table}
      FOR EACH ROW WHEN (OLD.${p.column((0, open_item_fixture_js_1.note)('name'))} = 'Rollback')
      EXECUTE FUNCTION public.open_item_test_refuse()`);
        try {
            strict_1.default.match(await issueNote(failing, '2.00'), /test refusal after the number/u);
        }
        finally {
            await pool.query(`DROP TRIGGER open_item_test_refuse ON ${p.table}`);
            await pool.query('DROP FUNCTION public.open_item_test_refuse()');
        }
        strict_1.default.equal((await stored('fee_note', failing)).number, null);
        const after = await draftNote(['3.00']);
        strict_1.default.equal(await issueNote(after, '3.00'), 'succeeded');
        strict_1.default.equal((await stored('fee_note', after)).number, `FN-${String(last + 1).padStart(6, '0')}`, 'a rolled-back issue left a gap in the series');
    });
    await t.test("generic writes stay on drafts: core figures are nobody's input", async () => {
        const draft = await draftNote(['10.00']);
        const patched = await outcome(world.invoke('custom_fee_note_update', {
            recordId: draft,
            expectedRevision: (await stored('fee_note', draft)).revision,
            patch: { [(0, open_item_fixture_js_1.note)('balance')]: '0' },
        }));
        strict_1.default.notEqual(patched, 'succeeded', "a generic update wrote a draft fee note's balance");
        const forged = await outcome(world.invoke('custom_receipt_create', {
            recordId: (0, node_crypto_1.randomUUID)(),
            legalEntityId: agent_world_js_1.COMPANY,
            values: {
                [(0, open_item_fixture_js_1.receipt)('name')]: 'Forged',
                [(0, open_item_fixture_js_1.receipt)('currency')]: 'CAD',
                [(0, open_item_fixture_js_1.receipt)('amount')]: '10',
                [(0, open_item_fixture_js_1.receipt)('applied')]: '10',
            },
            relations: { [open_item_fixture_js_1.RECEIPT_ACCOUNT]: accountA },
        }));
        strict_1.default.notEqual(forged, 'succeeded', "a generic create wrote a receipt's applied");
        strict_1.default.equal(await issueNote(draft, '10.00'), 'succeeded');
        const issued = await stored('fee_note', draft);
        const renamed = await outcome(world.invoke('custom_fee_note_update', {
            recordId: draft,
            expectedRevision: issued.revision,
            patch: { [(0, open_item_fixture_js_1.note)('name')]: 'Renamed' },
        }));
        strict_1.default.notEqual(renamed, 'succeeded', 'a generic update changed an issued fee note');
        const archived = await outcome(world.invoke('custom_fee_note_archive', {
            recordId: draft,
            expectedRevision: issued.revision,
        }));
        strict_1.default.notEqual(archived, 'succeeded', 'a generic archive removed an issued fee note');
        // A generic transition on an open-item machine does not compile.
        const { authored, bindings } = (0, open_item_fixture_js_1.openItemAuthored)({ genericIssue: true });
        const generic = (0, open_item_fixture_js_1.compileOpenItems)(authored, bindings);
        strict_1.default.notEqual(generic.status, 'compiled', 'a generic issue transition compiled');
    });
    await t.test('the line set is frozen: a changed line refuses the issue, a line write after issue refuses', async () => {
        const draft = await draftNote(['20.00', '30.00']);
        const previewed = await issueInput(draft, '50.00');
        // Same total, different lines: 20 + 30 becomes 25 + 25.
        const lines = await liveLines(draft);
        for (const entry of lines) {
            const result = await world.invoke('custom_fee_note_lines_update', {
                recordId: entry.recordId,
                expectedRevision: entry.revision,
                patch: { [(0, open_item_fixture_js_1.line)('amount')]: '25' },
            });
            strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
        }
        const refusedIssue = await outcome(world.invoke('custom_fee_note_action_issue', previewed));
        strict_1.default.match(refusedIssue, /openItem\.linesChanged/u, `an issue froze a line set other than the one confirmed: ${refusedIssue}`);
        strict_1.default.equal(await issueNote(draft, '50.00'), 'succeeded');
        strict_1.default.equal((await stored('fee_note', draft)).total, '50.00');
        const late = await outcome(world.invoke('custom_fee_note_lines_create', {
            recordId: (0, node_crypto_1.randomUUID)(),
            legalEntityId: agent_world_js_1.COMPANY,
            values: {
                [(0, open_item_fixture_js_1.line)('line_number')]: String(++lineNumber),
                [(0, open_item_fixture_js_1.line)('item')]: 'Late',
                [(0, open_item_fixture_js_1.line)('amount')]: '1',
            },
            relations: { [open_item_fixture_js_1.NOTE_LINES_PARENT]: draft },
        }));
        strict_1.default.notEqual(late, 'succeeded', 'a line was added to an issued fee note');
        strict_1.default.equal((await stored('fee_note', draft)).total, '50.00');
    });
    await t.test('two receipts over-applying one fee note: exactly one succeeds', async () => {
        const target = await draftNote(['100.00']);
        strict_1.default.equal(await issueNote(target, '100.00'), 'succeeded');
        const first = await draftReceipt('60.00');
        const second = await draftReceipt('60.00');
        strict_1.default.equal(await issueReceipt(first, '60.00'), 'succeeded');
        strict_1.default.equal(await issueReceipt(second, '60.00'), 'succeeded');
        const inputs = await Promise.all([
            applyInput(first, [{ target, amount: '60.00' }]),
            applyInput(second, [{ target, amount: '60.00' }]),
        ]);
        const results = await Promise.all(inputs.map((input) => outcome(world.invoke('custom_receipt_application_create', input))));
        strict_1.default.equal(results.filter((result) => result === 'succeeded').length, 1, `two receipts over-applied one fee note: ${results.join(' | ')}`);
        strict_1.default.ok(results.some((result) => /openItem\.exceedsBalance/u.test(result)), results.join(' | '));
        const settled = await stored('fee_note', target);
        strict_1.default.deepEqual([settled.applied, settled.balance], ['60.00', '40.00']);
        strict_1.default.equal(await appliedSum(open_item_fixture_js_1.APPLICATION_TARGET, target), settled.applied);
    });
    await t.test('one receipt across three fee notes against a crossing pair: no deadlock', async () => {
        const notes = [
            await draftNote(['50.00']),
            await draftNote(['50.00']),
            await draftNote(['50.00']),
        ];
        for (const id of notes)
            strict_1.default.equal(await issueNote(id, '50.00'), 'succeeded');
        const left = await draftReceipt('60.00');
        const right = await draftReceipt('60.00');
        strict_1.default.equal(await issueReceipt(left, '60.00'), 'succeeded');
        strict_1.default.equal(await issueReceipt(right, '60.00'), 'succeeded');
        const inputs = await Promise.all([
            applyInput(left, notes.map((target) => ({ target, amount: '20.00' }))),
            applyInput(right, [...notes].reverse().map((target) => ({ target, amount: '20.00' }))),
        ]);
        const results = await Promise.all(inputs.map((input) => outcome(world.invoke('custom_receipt_application_create', input))));
        strict_1.default.deepEqual(results, ['succeeded', 'succeeded']);
        for (const id of notes) {
            const item = await stored('fee_note', id);
            strict_1.default.deepEqual([item.applied, item.balance], ['40.00', '10.00']);
            strict_1.default.equal(await appliedSum(open_item_fixture_js_1.APPLICATION_TARGET, id), '40.00');
        }
    });
    await t.test('only an open receipt applies, within one currency, counterparty and direction', async () => {
        const target = await draftNote(['80.00']);
        strict_1.default.equal(await issueNote(target, '80.00'), 'succeeded');
        const draft = await draftReceipt('10.00');
        const fromDraft = await apply(draft, [{ target, amount: '10.00' }]);
        strict_1.default.match(fromDraft, /openItem\.sourceNotOpen/u, `a draft receipt was applied: ${fromDraft}`);
        const dollars = await draftReceipt('10.00', { currency: 'USD' });
        strict_1.default.equal(await issueReceipt(dollars, '10.00'), 'succeeded');
        const crossCurrency = await apply(dollars, [{ target, amount: '10.00' }]);
        strict_1.default.match(crossCurrency, /openItem\.currencyMismatch/u, `a receipt settled a fee note in another currency: ${crossCurrency}`);
        const stranger = await draftReceipt('10.00', { party: accountB });
        strict_1.default.equal(await issueReceipt(stranger, '10.00'), 'succeeded');
        const crossParty = await apply(stranger, [{ target, amount: '10.00' }]);
        strict_1.default.match(crossParty, /openItem\.counterpartyMismatch/u, `a receipt settled another counterparty's fee note: ${crossParty}`);
        strict_1.default.equal((await stored('fee_note', target)).applied, '0.00');
        const { authored, bindings } = (0, open_item_fixture_js_1.openItemAuthored)({ payableReceipt: true });
        strict_1.default.notEqual((0, open_item_fixture_js_1.compileOpenItems)(authored, bindings).status, 'compiled', 'a receivable fee note could be settled by a payable item');
    });
    await t.test('one grant confirms one request, and a request needs a grant', async () => {
        const draft = await draftNote(['12.00']);
        const input = await issueInput(draft, '12.00');
        const viaGateway = (grant, idempotencyKey) => outcome(runtime.entry.run(MANAGER, (view) => runtime.operationGateway.invoke(view, {
            confirmationGrant: grant,
            idempotencyKey,
            input,
            operationId: open_item_fixture_js_1.ISSUE_NOTE,
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
        }, runtime.operationMediation.issueInvocation(view, 'UI'))));
        const unconfirmed = await viaGateway(null, (0, node_crypto_1.randomUUID)());
        strict_1.default.notEqual(unconfirmed, 'succeeded', 'an issue ran without a confirmation');
        const grant = await runtime.entry.run(MANAGER, (view) => Promise.resolve(runtime.operationMediation.issueConfirmationGrant(view, open_item_fixture_js_1.ISSUE_NOTE, input)));
        strict_1.default.equal(await viaGateway(grant, (0, node_crypto_1.randomUUID)()), 'succeeded');
        const replay = await viaGateway(grant, (0, node_crypto_1.randomUUID)());
        strict_1.default.match(replay, /openItem\.approvalRequired/u, `one confirmation was consumed by a second request: ${replay}`);
    });
    await t.test('a principal of company B is refused on company A records', async () => {
        const draft = await draftNote(['9.00']);
        const principal = await runtime.entry.run(MANAGER, (view) => Promise.resolve(view.principalId));
        const memberships = (await pool.query(`SELECT membership_id::text AS id, legal_entity_id::text AS company FROM platform.current_policy_memberships
          WHERE (tenant_id, environment_id, principal_id) = ($1,$2,$3) AND revoked_at IS NULL`, [tenant, environment, principal])).rows;
        await pool.query(`UPDATE platform.current_policy_memberships SET legal_entity_id = $4
        WHERE (tenant_id, environment_id, principal_id) = ($1,$2,$3) AND revoked_at IS NULL`, [tenant, environment, principal, companyB]);
        let scoped;
        try {
            scoped = await issueNote(draft, '9.00');
        }
        finally {
            for (const membership of memberships)
                await pool.query('UPDATE platform.current_policy_memberships SET legal_entity_id = $2 WHERE membership_id = $1', [membership.id, membership.company]);
        }
        strict_1.default.notEqual(scoped, 'succeeded', 'a company-B principal issued a company-A fee note');
        strict_1.default.equal((await stored('fee_note', draft)).number, null);
        // A company-B receipt naming a company-A fee note.
        const target = await draftNote(['9.00']);
        strict_1.default.equal(await issueNote(target, '9.00'), 'succeeded');
        const foreign = await draftReceipt('9.00', { company: companyB });
        strict_1.default.equal(await issueReceipt(foreign, '9.00'), 'succeeded');
        const across = await apply(foreign, [{ target, amount: '9.00' }]);
        strict_1.default.match(across, /openItem\.companyMismatch/u, `a company-B receipt settled a company-A fee note: ${across}`);
        strict_1.default.equal((await stored('fee_note', target)).applied, '0.00');
    });
    // ---- OPEN-ITEM-1 s2: void, unapply, credit notes, named refusals ----
    const voidInput = async (kind, recordId) => ({
        recordId,
        expectedRevision: (await stored(kind, recordId)).revision,
        arguments: {},
    });
    const voidItem = async (kind, recordId) => outcome(world.invoke(`custom_${kind}_action_void`, await voidInput(kind, recordId)));
    /** Apply with chosen application IDs (unapply names them later). */
    const applyLines = async (local, sourceId, lines) => outcome(world.invoke(local === 'receipt'
        ? 'custom_receipt_application_create'
        : 'custom_credit_application_create', {
        recordId: sourceId,
        expectedRevision: (await stored(local, sourceId)).revision,
        arguments: { lines },
    }));
    const unapply = async (local, sourceId, applicationIds) => outcome(world.invoke(local === 'receipt'
        ? 'custom_receipt_application_archive'
        : 'custom_credit_application_archive', {
        recordId: sourceId,
        expectedRevision: (await stored(local, sourceId)).revision,
        arguments: { applicationIds },
    }));
    /** A draft credit note with lines. */
    const draftCredit = async (amounts) => {
        const result = await world.invoke('custom_credit_note_create', {
            recordId: (0, node_crypto_1.randomUUID)(),
            legalEntityId: agent_world_js_1.COMPANY,
            values: {
                [(0, open_item_fixture_js_1.credit)('name')]: 'Returned service',
                [(0, open_item_fixture_js_1.credit)('currency')]: 'CAD',
            },
            relations: { [open_item_fixture_js_1.CREDIT_ACCOUNT]: accountA },
        });
        strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
        const creditId = result.readBack.recordId;
        for (const amount of amounts) {
            const added = await world.invoke('custom_credit_note_lines_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [(0, open_item_fixture_js_1.creditLine)('line_number')]: String(++lineNumber),
                    [(0, open_item_fixture_js_1.creditLine)('item')]: 'Returned',
                    [(0, open_item_fixture_js_1.creditLine)('amount')]: canonical(amount),
                },
                relations: { [open_item_fixture_js_1.CREDIT_LINES_PARENT]: creditId },
            });
            strict_1.default.equal(added.outcome, 'succeeded', JSON.stringify(added));
        }
        return creditId;
    };
    const issueCredit = async (creditId, total) => outcome(world.invoke('custom_credit_note_action_issue', {
        recordId: creditId,
        expectedRevision: (await stored('credit_note', creditId)).revision,
        arguments: {
            total,
            lineSetDigest: (0, index_js_1.openItemLineSetDigest)(await liveLines(creditId, open_item_fixture_js_1.CREDIT_LINES, open_item_fixture_js_1.CREDIT_LINES_PARENT)),
        },
    }));
    const issuedNote = async (amount) => {
        const id = await draftNote([amount]);
        strict_1.default.equal(await issueNote(id, amount), 'succeeded');
        return id;
    };
    const issuedReceipt = async (amount) => {
        const id = await draftReceipt(amount);
        strict_1.default.equal(await issueReceipt(id, amount), 'succeeded');
        return id;
    };
    await t.test('void: an open item with nothing applied is voided and keeps its number; an applied one is refused', async () => {
        const draft = await draftNote(['15.00']);
        strict_1.default.match(await voidItem('fee_note', draft), /openItem\.notOpen/u);
        strict_1.default.equal(await issueNote(draft, '15.00'), 'succeeded');
        const number = (await stored('fee_note', draft)).number;
        strict_1.default.equal(await voidItem('fee_note', draft), 'succeeded');
        const voided = await stored('fee_note', draft);
        strict_1.default.deepEqual([voided.state, voided.number, voided.total, voided.applied], ['void', number, '15.00', '0.00'], 'a voided fee note lost its number or its figures');
        strict_1.default.equal(voided.balance, '0.00', 'a voided fee note still owes its balance');
        strict_1.default.match(await voidItem('fee_note', draft), /openItem\.notOpen/u);
        const money = await issuedReceipt('5.00');
        const onVoid = await apply(money, [{ target: draft, amount: '5.00' }]);
        strict_1.default.match(onVoid, /openItem\.targetNotOpen/u, `a receipt was applied to a void fee note: ${onVoid}`);
        const paid = await issuedNote('20.00');
        strict_1.default.equal(await apply(money, [{ target: paid, amount: '5.00' }]), 'succeeded');
        const appliedVoid = await voidItem('fee_note', paid);
        strict_1.default.match(appliedVoid, /openItem\.notOpen/u, `a fee note with an applied amount was voided: ${appliedVoid}`);
        const spentVoid = await voidItem('receipt', money);
        strict_1.default.match(spentVoid, /openItem\.notOpen/u, `a receipt with an applied amount was voided: ${spentVoid}`);
        const after = await stored('fee_note', paid);
        strict_1.default.deepEqual([after.state, after.applied], ['partially_settled', '5.00']);
    });
    await t.test('void racing apply: exactly one succeeds, never a void item with applied != 0', async () => {
        for (let round = 0; round < 3; round += 1) {
            const target = await issuedNote('10.00');
            const money = await issuedReceipt('10.00');
            const [voiding, applying] = await Promise.all([
                voidInput('fee_note', target),
                applyInput(money, [{ target, amount: '10.00' }]),
            ]);
            const results = await Promise.all([
                outcome(world.invoke('custom_fee_note_action_void', voiding)),
                outcome(world.invoke('custom_receipt_application_create', applying)),
            ]);
            strict_1.default.equal(results.filter((result) => result === 'succeeded').length, 1, `void and apply both ran or both refused: ${results.join(' | ')}`);
            const item = await stored('fee_note', target);
            const live = await appliedSum(open_item_fixture_js_1.APPLICATION_TARGET, target);
            strict_1.default.ok(item.state !== 'void' || (item.applied === '0.00' && live === '0.00'), `a void fee note carries an applied amount: ${JSON.stringify(item)} live ${live}`);
            strict_1.default.equal(live, item.applied);
        }
    });
    await t.test('unapply recovers only the original accepted request after archiving its lines', async () => {
        const target = await issuedNote('10.00');
        const money = await issuedReceipt('10.00');
        const applicationId = (0, node_crypto_1.randomUUID)();
        strict_1.default.equal(await applyLines('receipt', money, [
            { applicationId, target, amount: '10.00' },
        ]), 'succeeded');
        const input = {
            recordId: money,
            expectedRevision: (await stored('receipt', money)).revision,
            arguments: { applicationIds: [applicationId] },
        };
        const idempotencyKey = (0, node_crypto_1.randomUUID)();
        const operation = 'custom_receipt_application_archive';
        const release = () => world.invoke(operation, input, { idempotencyKey });
        const original = await release();
        strict_1.default.equal(original.outcome, 'succeeded');
        strict_1.default.ok(original.trust?.invocationId);
        const after = async () => [
            await stored('receipt', money),
            await stored('fee_note', target),
        ];
        const released = await after();
        const replay = await release().catch(() => null);
        strict_1.default.deepEqual(replay?.trust, original.trust, 'exact retry lost its accepted release');
        strict_1.default.match(await outcome(world.invoke(operation, input)), /openItem\.recordMissing/u, 'different key reached an archived release');
        strict_1.default.match(await outcome(world.invoke(operation, { ...input, expectedRevision: input.expectedRevision + 1 }, { idempotencyKey })), /openItem\.recordMissing/u, 'different input reached an archived release');
        strict_1.default.match(await outcome(world.invoke(operation, input, { idempotencyKey, actor: 'buyer' })), /openItem\.recordMissing/u, 'another principal reached an archived release');
        strict_1.default.deepEqual(await after(), released, 'replay changed a released balance or revision');
    });
    await t.test('unapply returns the amounts to both ends; a line is unapplied once, by its own source', async () => {
        const target = await issuedNote('100.00');
        const money = await issuedReceipt('60.00');
        const first = (0, node_crypto_1.randomUUID)();
        const second = (0, node_crypto_1.randomUUID)();
        strict_1.default.equal(await applyLines('receipt', money, [
            { applicationId: first, target, amount: '40.00' },
        ]), 'succeeded');
        strict_1.default.equal(await applyLines('receipt', money, [
            { applicationId: second, target, amount: '20.00' },
        ]), 'succeeded');
        strict_1.default.equal(await unapply('receipt', money, [first]), 'succeeded');
        const note1 = await stored('fee_note', target);
        strict_1.default.deepEqual([note1.applied, note1.balance, note1.state], ['20.00', '80.00', 'partially_settled'], 'an unapply did not return the amount to the target');
        const receipt1 = await stored('receipt', money);
        strict_1.default.deepEqual([receipt1.applied, receipt1.balance, receipt1.state], ['20.00', '40.00', 'partially_settled'], 'an unapply did not return the amount to the source');
        strict_1.default.equal(await appliedSum(open_item_fixture_js_1.APPLICATION_TARGET, target), '20.00');
        strict_1.default.equal(await appliedSum(open_item_fixture_js_1.APPLICATION_SOURCE, money), '20.00');
        const twice = await unapply('receipt', money, [first]);
        strict_1.default.notEqual(twice, 'succeeded', 'one line was unapplied twice');
        strict_1.default.equal((await stored('fee_note', target)).applied, '20.00');
        // Another source's line cannot be unapplied through this one.
        const other = await issuedReceipt('5.00');
        const foreignLine = (0, node_crypto_1.randomUUID)();
        strict_1.default.equal(await applyLines('receipt', other, [
            { applicationId: foreignLine, target, amount: '5.00' },
        ]), 'succeeded');
        const foreign = await unapply('receipt', money, [foreignLine]);
        strict_1.default.match(foreign, /openItem\.applicationMismatch/u, `a source unapplied another source's line: ${foreign}`);
        strict_1.default.equal(await unapply('receipt', other, [foreignLine]), 'succeeded');
        strict_1.default.equal(await unapply('receipt', money, [second]), 'succeeded');
        const cleared = await stored('fee_note', target);
        strict_1.default.deepEqual([cleared.applied, cleared.balance, cleared.state], ['0.00', '100.00', 'open'], 'a fully unapplied fee note did not return to open');
        strict_1.default.deepEqual([
            (await stored('receipt', money)).state,
            (await stored('receipt', money)).balance,
        ], ['open', '60.00']);
        // Nothing applied any more, so it may be voided now.
        strict_1.default.equal(await voidItem('fee_note', target), 'succeeded');
    });
    await t.test('a credit note, its own document and series, settles a fee note beside a receipt', async () => {
        const target = await issuedNote('100.00');
        const money = await issuedReceipt('30.00');
        strict_1.default.equal(await apply(money, [{ target, amount: '30.00' }]), 'succeeded');
        const note1 = await draftCredit(['20.00', '30.00']);
        strict_1.default.equal((await stored('credit_note', note1)).number, null);
        strict_1.default.equal(await issueCredit(note1, '50.00'), 'succeeded');
        const issued = await stored('credit_note', note1);
        strict_1.default.deepEqual([issued.number, issued.total, issued.balance, issued.state], ['CN-000001', '50.00', '50.00', 'open'], 'a credit note is not numbered in its own series');
        const line1 = (0, node_crypto_1.randomUUID)();
        const credit1 = await applyLines('credit_note', note1, [
            { applicationId: line1, target, amount: '50.00' },
        ]);
        strict_1.default.equal(credit1, 'succeeded', `a credit note could not settle a fee note a receipt part-settled: ${credit1}`);
        const after = await stored('fee_note', target);
        strict_1.default.deepEqual([after.applied, after.balance, after.state], ['80.00', '20.00', 'partially_settled'], "a fee note's applied is not the sum across both application types");
        strict_1.default.equal(await appliedSum(open_item_fixture_js_1.APPLICATION_TARGET, target), '30.00');
        strict_1.default.equal(await creditSum(open_item_fixture_js_1.CREDIT_TARGET, target), '50.00');
        const spent = await stored('credit_note', note1);
        strict_1.default.deepEqual([spent.applied, spent.balance, spent.state], ['50.00', '0.00', 'settled']);
        // The receipt's and the credit note's amounts share one balance.
        const note2 = await draftCredit(['30.00']);
        strict_1.default.equal(await issueCredit(note2, '30.00'), 'succeeded');
        const over = await applyLines('credit_note', note2, [
            { applicationId: (0, node_crypto_1.randomUUID)(), target, amount: '30.00' },
        ]);
        strict_1.default.match(over, /openItem\.exceedsBalance/u, `a credit note over-applied a fee note a receipt part-settled: ${over}`);
        strict_1.default.equal(await unapply('credit_note', note1, [line1]), 'succeeded');
        const back = await stored('fee_note', target);
        strict_1.default.deepEqual([back.applied, back.balance, back.state], ['30.00', '70.00', 'partially_settled']);
        strict_1.default.equal(await creditSum(open_item_fixture_js_1.CREDIT_TARGET, target), '0.00');
        strict_1.default.deepEqual([
            (await stored('credit_note', note1)).state,
            (await stored('credit_note', note1)).balance,
        ], ['open', '50.00'], 'a fully unapplied credit note did not return to open');
    });
    await t.test('named refusals: currency missing, policy changed, isolation, direction mismatch', async () => {
        // Two stored items with no currency are not one currency: absent
        // never equals absent.
        const target = await issuedNote('10.00');
        const blank = await issuedReceipt('10.00');
        for (const [entity, fieldId, recordId] of [
            [open_item_fixture_js_1.RECEIPT, (0, open_item_fixture_js_1.receipt)('currency'), blank],
            [open_item_fixture_js_1.NOTE, (0, open_item_fixture_js_1.note)('currency'), target],
        ]) {
            const p = physical(entity);
            await pool.query(`UPDATE ${p.table} SET ${p.column(fieldId)} = ''
            WHERE (tenant_id, environment_id, record_id) = ($1,$2,$3)`, [tenant, environment, recordId]);
        }
        const noCurrency = await apply(blank, [{ target, amount: '10.00' }]);
        strict_1.default.match(noCurrency, /openItem\.currencyMissing/u, `a receipt with no stored currency was applied: ${noCurrency}`);
        strict_1.default.equal((await stored('fee_note', target)).applied, '0.00');
        // The policy moves after the gateway decided: the write refuses.
        const draft = await draftNote(['4.00']);
        await pool.query(`CREATE FUNCTION public.open_item_test_policy_moves() RETURNS trigger
        LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$ BEGIN
          UPDATE platform.current_policy_epochs SET policy_version = policy_version + 1
           WHERE (tenant_id, environment_id) = (NEW.tenant_id, NEW.environment_id);
          RETURN NULL; END $$`);
        await pool.query(`CREATE TRIGGER open_item_test_policy_moves
        AFTER INSERT ON platform.open_item_approval_grants
        FOR EACH ROW EXECUTE FUNCTION public.open_item_test_policy_moves()`);
        let moved;
        try {
            moved = await issueNote(draft, '4.00');
        }
        finally {
            await pool.query('DROP TRIGGER open_item_test_policy_moves ON platform.open_item_approval_grants');
            await pool.query('DROP FUNCTION public.open_item_test_policy_moves()');
        }
        strict_1.default.match(moved, /openItem\.policyChanged/u, `an issue ran under a policy that moved after the decision: ${moved}`);
        strict_1.default.equal((await stored('fee_note', draft)).number, null);
        strict_1.default.equal(await issueNote(draft, '4.00'), 'succeeded');
        // The line freeze holds only under READ COMMITTED.
        const client = await pool.connect();
        let isolation;
        try {
            await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
            isolation = await client
                .query('SELECT platform.open_item_consume_grant($1,$2,$3,$4,$5,$6,$7::jsonb,$8)', [
                (0, node_crypto_1.randomUUID)(),
                'northstar.openitem:capability.open_item_issue',
                (0, node_crypto_1.randomUUID)(),
                1,
                open_item_fixture_js_1.ISSUE_NOTE,
                (0, node_crypto_1.randomUUID)(),
                '{}',
                'UI',
            ])
                .then(() => 'consumed', (error) => error.message);
        }
        finally {
            await client.query('ROLLBACK');
            client.release();
        }
        strict_1.default.match(isolation, /openItem\.isolationUnsupported/u, `a grant was consumed outside READ COMMITTED: ${isolation}`);
        // A binding whose ends differ in direction refuses before any read
        // (the binder never compiles one; the executor holds it too).
        const definition = await runtime.entry.run(MANAGER, (view) => Promise.resolve((0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)(view.projections.operation.payload).find((entry) => entry.operationId === open_item_fixture_js_1.APPLY)));
        const binding = definition.openItem;
        strict_1.default.equal(binding.bindingVersion, 'openItem.apply/v1');
        if (binding.bindingVersion !== 'openItem.apply/v1')
            return;
        const applyFactory = open_item_capability_executor_js_1.OPEN_ITEM_CAPABILITY_EXECUTOR_FACTORIES.find((factory) => factory.capabilityId === index_js_1.OPEN_ITEM_APPLY_CAPABILITY);
        const executor = applyFactory.create({
            projection: () => ({
                payload: {
                    kind: 'storageTargetPayload',
                    entities: [],
                    relations: [],
                },
            }),
        });
        const crossed = await executor
            .prepareAuthorization({
            definition: {
                ...definition,
                openItem: {
                    ...binding,
                    target: { ...binding.target, direction: 'payable' },
                },
            },
            input: {
                recordId: (0, node_crypto_1.randomUUID)(),
                expectedRevision: 1,
                arguments: {
                    lines: [
                        {
                            applicationId: (0, node_crypto_1.randomUUID)(),
                            target: (0, node_crypto_1.randomUUID)(),
                            amount: '1',
                        },
                    ],
                },
            },
            readBackDefinition: {
                queryType: 'get',
                sourceEntityId: open_item_fixture_js_1.APPLICATION,
                legalEntityScope: {
                    cardinality: 'exactlyOne',
                    operand: { parameterId: `${NS}parameter.scope` },
                },
            },
        })
            .then(() => 'authorized', (error) => error.message);
        strict_1.default.equal(crossed, 'openItem.directionMismatch', 'a receivable item could be settled by a payable item at run time');
    });
    await t.test('OPEN-ITEM-1-s3: a release declared from inside the app, with a validation rule, serves and enforces it', async () => {
        // The request runtime view consumes the formula projection of an
        // open-item release (it failed closed before), and the rule holds.
        await strict_1.default.rejects(draftNote(['10.00'], { name: open_item_fixture_js_1.REFUSED_NOTE_NAME }), {
            code: 'MODULE_VALIDATION_REFUSED',
        });
        const allowed = await draftNote(['10.00'], { name: 'Allowed visit' });
        strict_1.default.equal(await issueNote(allowed, '10.00'), 'succeeded');
        const issued = await stored('fee_note', allowed);
        strict_1.default.match(String(issued.number), /^FN-\d{6}$/u);
        strict_1.default.deepEqual([issued.total, issued.balance, issued.state], ['10.00', '10.00', 'open']);
    });
    await t.test('compile refusals name their reason', () => {
        const reasons = (options) => {
            const { authored, bindings } = (0, open_item_fixture_js_1.openItemAuthored)(options);
            const compiled = (0, open_item_fixture_js_1.compileOpenItems)(authored, bindings);
            return compiled.status === 'compiled'
                ? 'compiled'
                : JSON.stringify(compiled.diagnostics);
        };
        strict_1.default.match(reasons({ requiredApplicationLink: true }), /every other link is optional/u, 'a required link the core never writes compiled on an application type');
        strict_1.default.match(reasons({ requiredApplicationName: true }), /every other field is optional/u, 'a required field the core never writes compiled on an application type');
        strict_1.default.match(reasons({ genericIssue: true }), /Only the open-item core moves/u);
        strict_1.default.match(reasons({ payableReceipt: true }), /stays within one direction/u);
    });
}
