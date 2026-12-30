"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-18 (estimate 820 s)
/**
 * POSTED-FREEZE-1: once a document is issued, no value its posting or its
 * open item was computed from changes, on any route (orchestrator ruling 1).
 * Owner-built documents only, every change made through the Customize
 * service (test/helpers/posted-freeze-fixture.ts).
 *
 * Each route the CALCULATIONS-JOINT-1 review (B1) named is built and
 * pressed on an issued document:
 * - door 1, a line's own move whose argument is the line amount;
 * - door 1 through a calculation that sets the line amount on such a move;
 * each is refused by the field's name and nothing stored or posted moves.
 * Door 2 (an approved change of a line while the bill is Open) is refused
 * when it is drafted. A value nothing bills (the line's Item) stays
 * editable on the line's move.
 * F1: an approved line change refreshes its header's stored total although
 * the header's own edits need an approval in that state.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const erp_capabilities_js_1 = require("../../apps/api/src/erp-capabilities.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const inventory_provider_error_mappings_js_1 = require("../../packages/postgres-provider/src/inventory-provider-error-mappings.js");
const inventory_write_invariants_js_1 = require("../../packages/postgres-provider/src/inventory-write-invariants.js");
const move_approval_service_js_1 = require("../../packages/postgres-provider/src/move-approval-service.js");
const request_context_js_1 = require("../../packages/runtime/src/request-context.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const billing_drafts_world_js_1 = require("../helpers/billing-drafts-world.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const line_pricing_fixture_js_1 = require("../helpers/line-pricing-fixture.js");
const posted_freeze_fixture_js_1 = require("../helpers/posted-freeze-fixture.js");
const module_runtime_interpreter_js_1 = require("../../packages/postgres-provider/src/module-runtime-interpreter.js");
const postgres_js_1 = require("../helpers/postgres.js");
const FROZEN = 'MODULE_POSTED_VALUE_FROZEN';
const role = (name) => 'northstar.ledger:role.' + name;
const table = (type) => 'north_star_module.' + (0, storage_js_1.physicalNameFor)('table', line_pricing_fixture_js_1.ns + 'entity.custom_' + type);
const column = (name) => (0, storage_js_1.physicalNameFor)('column', line_pricing_fixture_js_1.ns + 'field.custom_' + name);
const day = '2026-01-03';
(0, node_test_1.default)('an issued document keeps every value it was issued from on a line move and a calculation, and refuses an approval of its line edits; an unbilled value stays editable; a line change refreshes a header total whose edits need approval', { timeout: 1_200_000 }, async () => {
    const compiledApplication = (0, line_pricing_fixture_js_1.unpricedApplication)([
        'priced_bill',
        'priced_invoice',
    ]);
    await (0, postgres_js_1.withEphemeralPostgres)('posted-freeze', async ({ pool, connection }) => {
        const databaseUrl = `postgresql://${connection.user}@${connection.host}:${connection.port}/${connection.database}`;
        const tenantSlug = 'posted-freeze';
        const runtime = await (0, composed_application_runtime_js_1.createComposedApplicationRuntime)({
            compiledApplication,
            databaseUrl,
            tenantSlug,
            migrationsDirectory: customization_fixture_js_1.migrationsDirectory,
            inventoryScopeProvisioning: composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE,
            localDemoIdentity: true,
            queryPolicyNarrowing: 'none',
            capabilityOperationExecutorFactories: erp_capabilities_js_1.CAPABILITY_EXECUTOR_FACTORIES,
            providerErrorMappings: inventory_provider_error_mappings_js_1.INVENTORY_PROVIDER_ERROR_MAPPINGS,
            writeInvariants: inventory_write_invariants_js_1.INVENTORY_WRITE_INVARIANTS,
        });
        const runtimePool = new pg_1.default.Pool({
            ...connection,
            max: 4,
            user: 'north_star_runtime',
        });
        try {
            const saveWith = async (service, change) => {
                const drafted = await service.draft(change, 'visualBuilder');
                strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
                await service.approve(drafted.patchId);
                const activated = await service.activate(drafted.patchId);
                strict_1.default.equal(activated.status, 'activated', JSON.stringify(activated));
            };
            const opened = await (0, composition_root_js_1.openCustomizeService)({
                databaseUrl,
                tenantSlug,
                compiledApplication: compiledApplication,
            });
            try {
                const service = opened.service;
                const save = async (change) => {
                    const drafted = await service.draft(change, 'visualBuilder');
                    strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
                    await service.approve(drafted.patchId);
                    const activated = await service.activate(drafted.patchId);
                    strict_1.default.equal(activated.status, 'activated', JSON.stringify(activated));
                };
                for (const patches of [
                    (0, posted_freeze_fixture_js_1.chargeNote)(),
                    (0, posted_freeze_fixture_js_1.invoiceLineStages)(),
                    (0, posted_freeze_fixture_js_1.chargeLineStages)(),
                    (0, posted_freeze_fixture_js_1.job)(),
                    (0, posted_freeze_fixture_js_1.serviceInvoice)(),
                    (0, posted_freeze_fixture_js_1.serviceLineStages)(),
                ])
                    await save(patches.length === 1
                        ? patches[0]
                        : { kind: 'changeSet', patches });
                await save({ kind: 'saveLogicBlock', block: posted_freeze_fixture_js_1.CHARGE_BLOCK });
                // Door 2 is closed where it would open: an approval of line
                // edits while the bill is Open is refused, because the bill's
                // lifecycle is moved by the open-item engine.
                const door2 = await service.draft((0, posted_freeze_fixture_js_1.billLineApproval)()[0], 'visualBuilder');
                strict_1.default.equal(door2.status, 'rejected', 'POSTED-FREEZE-1 door 2: an approval of issued line edits was admitted');
                strict_1.default.match(JSON.stringify(door2), /no other writer moves undeclared/u);
                // The same of the bill itself: only its Issue can wait for a yes
                // (BILL-CONTROL-1), never edits of what is already issued.
                const [ofLines] = (0, posted_freeze_fixture_js_1.billLineApproval)();
                const ofHeader = await service.draft({
                    ...ofLines,
                    entity: line_pricing_fixture_js_1.ns + 'entity.custom_priced_bill',
                }, 'visualBuilder');
                strict_1.default.equal(ofHeader.status, 'rejected', 'POSTED-FREEZE-1 door 2: an approval of edits of an issued bill was admitted');
                strict_1.default.match(JSON.stringify(ofHeader), /no other writer moves undeclared/u);
                // Ruling 3's posted total is refused where it would be built: a
                // billed amount that is a stored total of the document's lines.
                const total = await service.draft({ kind: 'changeSet', patches: (0, posted_freeze_fixture_js_1.pieceNote)() }, 'visualBuilder');
                strict_1.default.equal(total.status, 'rejected', 'POSTED-FREEZE-1 ruling 3: a billed amount totalling lines was admitted');
                strict_1.default.match(JSON.stringify(total), /cannot read a total of lines the server/u);
            }
            finally {
                await opened.close();
            }
            const world = (0, agent_world_js_1.worldOver)(runtime, String(connection.database));
            const [tenantId, environmentId, managerId] = await runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, async (view) => [
                view.tenantId,
                view.environmentId,
                view.principalId,
            ]);
            const scope = [tenantId, environmentId, agent_world_js_1.COMPANY];
            await pool.query("INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,'2000-01-01')", scope);
            await pool.query('INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3)', scope);
            for (const [code, account] of [
                ['1200', role('receivable')],
                ['2000', role('payable')],
                ['4000', role('revenue')],
                ['5000', role('expense')],
                ['2200', role('deferred_revenue')],
                ['4100', role('other_income')],
            ])
                await pool.query('INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$4)', [...scope, code, account]);
            const party = (0, node_crypto_1.randomUUID)();
            const created = await world.invoke('party_create', {
                recordId: party,
                values: {
                    [line_pricing_fixture_js_1.ns + 'field.party_number']: 'P-1',
                    [line_pricing_fixture_js_1.ns + 'field.party_name']: 'Counterparty A',
                    [line_pricing_fixture_js_1.ns + 'field.party_contact_summary']: 'Agreed terms',
                },
            });
            strict_1.default.equal(created.outcome, 'succeeded', JSON.stringify(created));
            const ledger = async () => (await pool.query(`SELECT x.record_id AS id,l.role_id AS role,l.side,l.amount::text AS cents
                   FROM platform.ledger_entries x
                   JOIN platform.ledger_lines l USING(tenant_id,environment_id,entry_id)
                  WHERE x.tenant_id=$1 AND x.environment_id=$2 AND x.company_id=$3
                  ORDER BY x.entry_number,l.role_id`, scope)).rows;
            const lineRow = async (kind, id) => (await pool.query(`SELECT ${column(kind + '_lines_item')} AS item,
                        trim_scale(${column(kind + '_lines_quantity')})::text AS quantity,
                        trim_scale(${column(kind + '_lines_amount')})::text AS amount
                   FROM ${table(kind + '_lines')} WHERE record_id=$1`, [id])).rows[0];
            const headerRow = async (kind, id) => (await pool.query(`SELECT trim_scale(${column(kind + '_total')})::text AS total,
                        trim_scale(${column(kind + '_balance')})::text AS balance
                   FROM ${table(kind)} WHERE record_id=$1`, [id])).rows[0];
            /** A document with one line, issued at the line's amount. */
            const issued = async (kind, line, total) => {
                const document = await world.create('custom_' + kind, { name: kind + '-1', document_date: day, currency: 'CAD' }, { account: party });
                const created = await world.create(`custom_${kind}_lines`, { line_number: '1', ...line }, { parent: document.recordId });
                const op = `custom_${kind}_action_issue`;
                const preview = await (0, billing_drafts_world_js_1.previewPosting)(pool, world, op, document.recordId);
                const result = await world.invoke(op, {
                    recordId: document.recordId,
                    expectedRevision: document.revision,
                    arguments: {
                        total,
                        postingDigest: preview.postingDigest,
                        lineSetDigest: (0, index_js_1.openItemLineSetDigest)([
                            { recordId: created.recordId, revision: created.revision },
                        ]),
                    },
                });
                strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
                strict_1.default.deepEqual(await headerRow(kind, document.recordId), {
                    total,
                    balance: total,
                });
                return { document, line: created };
            };
            const move = (local, line, args) => world.invoke(local, {
                recordId: line.recordId,
                expectedRevision: line.revision,
                arguments: args,
            });
            // Door 1: the line's own move carries a new amount (typed).
            const invoice = await issued('priced_invoice', { item: 'A', quantity: '1', unit_price: '1000', amount: '1000' }, '1000');
            const posted = await ledger();
            await strict_1.default.rejects(() => move('custom_priced_invoice_lines_action_deliver', invoice.line, {
                [(0, line_pricing_fixture_js_1.field)('priced_invoice_lines_amount')]: '900',
            }), (error) => error.code === FROZEN &&
                error.subjectId === (0, line_pricing_fixture_js_1.field)('priced_invoice_lines_amount') &&
                /void it and issue it again, or issue a credit/u.test(String(error.message)), 'POSTED-FREEZE-1 line move: an issued line amount changed');
            strict_1.default.equal((await lineRow('priced_invoice', invoice.line.recordId)).amount, '1000');
            strict_1.default.deepEqual(await headerRow('priced_invoice', invoice.document.recordId), { total: '1000', balance: '1000' });
            strict_1.default.deepEqual(await ledger(), posted);
            // A value nothing bills moves with the line's own move.
            const noted = await move('custom_priced_invoice_lines_action_note', invoice.line, { [(0, line_pricing_fixture_js_1.field)('priced_invoice_lines_item')]: 'Renamed' }).catch((error) => ({ outcome: error.code }));
            strict_1.default.equal(noted.outcome, 'succeeded', 'POSTED-FREEZE-1 unbilled value: an unbilled line value was refused');
            strict_1.default.deepEqual(await lineRow('priced_invoice', invoice.line.recordId), { item: 'Renamed', quantity: '1', amount: '1000' });
            // Door 1 through a calculation: the move carries a quantity, the
            // calculation would set a new amount.
            const charge = await issued('charge_note', { item: 'B', quantity: '2', unit_price: '10' }, '20');
            strict_1.default.equal((await lineRow('charge_note', charge.line.recordId)).amount, '20');
            const chargePosted = await ledger();
            await strict_1.default.rejects(() => move('custom_charge_note_lines_action_recount', charge.line, {
                [(0, line_pricing_fixture_js_1.field)('charge_note_lines_quantity')]: '3',
            }), (error) => 
            // The quantity the move carries: the calculation computes the
            // issued amount from it, so it is frozen with the amount.
            error.code === FROZEN &&
                error.subjectId === (0, line_pricing_fixture_js_1.field)('charge_note_lines_quantity'), 'POSTED-FREEZE-1 calculation: a calculation changed an issued line amount');
            strict_1.default.deepEqual(await lineRow('charge_note', charge.line.recordId), {
                item: 'B',
                quantity: '2',
                amount: '20',
            });
            strict_1.default.deepEqual(await headerRow('charge_note', charge.document.recordId), { total: '20', balance: '20' });
            strict_1.default.deepEqual(await ledger(), chargePosted);
            // Approved line changes, for F1 below.
            const approvals = new move_approval_service_js_1.PostgresMoveApprovalService(runtimePool);
            const context = () => new request_context_js_1.AuthenticatedRequestEntryAdapter(async () => ({
                tenantId: tenantId,
                environmentId: environmentId,
                principalId: managerId,
            })).enter({});
            const managerView = (run) => runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, run);
            const approvedChange = async (local, headerId, line, patch) => {
                const operationId = `${line_pricing_fixture_js_1.ns}operation.${local}_update`;
                const approvalId = await managerView(async (view) => approvals.proposeChange(view, await context(), {
                    operationId,
                    input: {
                        recordId: line.recordId,
                        expectedRevision: line.revision,
                        patch,
                    },
                }));
                return managerView(async (view) => approvals.applyChange(view, await context(), { operationId, recordId: headerId, approvalId }, (id, input, key) => world.invoke(id.split(':operation.')[1], input, {
                    idempotencyKey: key,
                })));
            };
            // F1: an approved line change refreshes the header's stored total
            // although the header's own edits need approval In progress.
            const jobRecord = await world.create('custom_freeze_job', {
                name: 'Job 1',
            });
            const task = await world.create('custom_freeze_job_lines', { line_number: '1', task: 'Fit', hours: '2' }, { parent: jobRecord.recordId });
            const hoursDone = async () => (await pool.query(`SELECT trim_scale(${column('freeze_job_hours_done')})::text AS hours
                   FROM ${table('freeze_job')} WHERE record_id=$1`, [jobRecord.recordId])).rows[0]?.hours;
            strict_1.default.equal(await hoursDone(), '2');
            const started = await world.invoke('custom_freeze_job_action_start', {
                recordId: jobRecord.recordId,
                expectedRevision: (await world.read('custom_freeze_job', jobRecord.recordId)).revision,
            });
            strict_1.default.equal(started.outcome, 'succeeded', JSON.stringify(started));
            const refreshed = await approvedChange('custom_freeze_job_lines', jobRecord.recordId, task, { [(0, line_pricing_fixture_js_1.field)('freeze_job_lines_hours')]: '5' }).catch((error) => ({
                outcome: String(error.code),
            }));
            strict_1.default.equal(refreshed.outcome, 'decided', 'POSTED-FREEZE-1 F1: a totals refresh obeyed the header edit approval');
            strict_1.default.equal(await hoursDone(), '5');
            // Review R1: every value the issue and its recognition schedule
            // read from a line is frozen: its account role and its dates.
            const service = await issued('service_invoice', {
                item: 'Support',
                quantity: '1',
                unit_price: '900',
                amount: '900',
                posting_role: role('revenue'),
                recognize_from: '2026-01-01',
                recognize_until: '2026-03-31',
            }, '900');
            const servicePosted = await ledger();
            const schedule = async () => (await pool.query(`SELECT * FROM platform.ledger_recognition_schedule
                  WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3`, [tenantId, environmentId, service.document.recordId])).rows;
            const servicePlan = await schedule();
            strict_1.default.ok(servicePlan.length > 0, 'the issue built a schedule');
            const serviceLine = async () => (await pool.query(`SELECT ${column('service_invoice_lines_posting_role')} AS role,
                        ${column('service_invoice_lines_recognize_until')}::text AS until
                   FROM ${table('service_invoice_lines')} WHERE record_id=$1`, [service.line.recordId])).rows[0];
            const refusedBy = async (local, args) => move(local, service.line, args).then((result) => ({ code: result.outcome }), (error) => error);
            const retyped = await refusedBy('custom_service_invoice_lines_action_retype', {
                [(0, line_pricing_fixture_js_1.field)('service_invoice_lines_posting_role')]: role('other_income'),
            });
            strict_1.default.ok(retyped.code === FROZEN &&
                retyped.subjectId === (0, line_pricing_fixture_js_1.field)('service_invoice_lines_posting_role'), `POSTED-FREEZE-1 R1 role: an issued line's account role changed ${JSON.stringify(retyped)}`);
            // Review L1: the refusal names the field by its label, on a type
            // no calculation is used on.
            strict_1.default.match(String(retyped.message), /^“Posting role” was issued and cannot change\. To correct it, void it and issue it again, or issue a credit\.$/u, "POSTED-FREEZE-1 L1: the refusal does not name the field's label");
            // Review L2: a second write on the same release and calculation
            // version computes no frozen set.
            const computed = module_runtime_interpreter_js_1.frozenValueComputations.count;
            const extended = await refusedBy('custom_service_invoice_lines_action_extend', { [(0, line_pricing_fixture_js_1.field)('service_invoice_lines_recognize_until')]: '2026-06-30' });
            strict_1.default.ok(extended.code === FROZEN &&
                extended.subjectId ===
                    (0, line_pricing_fixture_js_1.field)('service_invoice_lines_recognize_until'), `POSTED-FREEZE-1 R1 dates: an issued line's recognition end changed ${JSON.stringify(extended)}`);
            strict_1.default.match(String(extended.message), /^“Recognize until” was issued/u);
            strict_1.default.equal(module_runtime_interpreter_js_1.frozenValueComputations.count, computed, 'POSTED-FREEZE-1 L2: the frozen set was computed again for the same release and calculation version');
            strict_1.default.deepEqual(await serviceLine(), {
                role: role('revenue'),
                until: '2026-03-31',
            });
            strict_1.default.deepEqual(await ledger(), servicePosted);
            strict_1.default.deepEqual(await schedule(), servicePlan);
            // Review M1: the charge calculation is revised after the note was
            // issued. A move that touches none of its inputs goes through and
            // the issued amount stands; one that touches an input is refused
            // by that input's label.
            const reopened = await (0, composition_root_js_1.openCustomizeService)({
                databaseUrl,
                tenantSlug,
                compiledApplication: compiledApplication,
            });
            try {
                await saveWith(reopened.service, {
                    kind: 'saveLogicBlock',
                    block: posted_freeze_fixture_js_1.CHARGE_BLOCK_REVISED,
                });
            }
            finally {
                await reopened.close();
            }
            const chargeLedger = await ledger();
            const chargeLine = await world.read('custom_charge_note_lines', charge.line.recordId);
            const renamed = await move('custom_charge_note_lines_action_rename', chargeLine, { [(0, line_pricing_fixture_js_1.field)('charge_note_lines_item')]: 'B renamed' }).catch((error) => ({
                outcome: `${String(error.code)} ${String(error.message)}`,
            }));
            strict_1.default.equal(renamed.outcome, 'succeeded', 'POSTED-FREEZE-1 M1: a revised calculation blocked an unrelated change of an issued line');
            strict_1.default.deepEqual(await lineRow('charge_note', charge.line.recordId), {
                item: 'B renamed',
                quantity: '2',
                amount: '20',
            });
            // POSTING-RULES-2 (review M-b): the kept calculation keeps ALL it
            // set: its handling stays the issued version's, never the revised
            // one's beside the issued amount.
            strict_1.default.equal((await pool.query(`SELECT trim_scale(${column('charge_note_lines_handling')})::text AS handling
                   FROM ${table('charge_note_lines')} WHERE record_id=$1`, [charge.line.recordId])).rows[0].handling, '2', 'POSTED-FREEZE-1 M-b: a revised calculation showed two versions on an issued line');
            strict_1.default.deepEqual(await headerRow('charge_note', charge.document.recordId), { total: '20', balance: '20' });
            strict_1.default.deepEqual(await ledger(), chargeLedger);
            // A second issued note, its line still Planned: a recount touches
            // the calculation's input and is refused by its label.
            const second = await issued('charge_note', { item: 'C', quantity: '1', unit_price: '10' }, '20');
            const recount = await move('custom_charge_note_lines_action_recount', second.line, { [(0, line_pricing_fixture_js_1.field)('charge_note_lines_quantity')]: '3' }).then((result) => ({ code: result.outcome }), (error) => error);
            strict_1.default.ok(recount.code === FROZEN &&
                recount.subjectId === (0, line_pricing_fixture_js_1.field)('charge_note_lines_quantity'), `POSTED-FREEZE-1 M1 input: ${JSON.stringify(recount)}`);
            strict_1.default.match(String(recount.message), /^“Quantity” was issued/u);
            strict_1.default.deepEqual(await lineRow('charge_note', second.line.recordId), {
                item: 'C',
                quantity: '1',
                amount: '20',
            });
        }
        finally {
            await runtimePool.end();
            await runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
