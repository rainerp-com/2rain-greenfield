"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-385 (estimate 166 s)
/**
 * TAX-2 slice 2 through the REAL open-item executor on PostgreSQL: the
 * open-item fixture's fee note and credit note declare tax with the
 * declareDocumentTax Customize member, and issue assesses each from its
 * STORED lines, company, dates and currency (docs/design-notes/TAX-2.md).
 * Two installs: receivable (a rental or distributor invoice and its credit
 * note: output tax) and payable (a purchase bill: input tax, recoverable).
 * Two companies of one tenant; company B is registered federally only.
 * Fee notes and credit notes are a test case: nothing here is code under
 * packages/.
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
const agent_world_js_1 = require("../agent/agent-world.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const NS = 'northstar.app:';
const GST = 'ca.gst';
const PST = 'ca-bc.pst';
const outcome = (promise) => promise.then((result) => result.outcome === 'succeeded' ? 'succeeded' : JSON.stringify(result), (error) => `${String(error.code)} ${error.message}`);
const canonical = (value) => value.includes('.') ? value.replace(/0+$/u, '').replace(/\.$/u, '') : value;
for (const direction of ['receivable', 'payable'])
    (0, node_test_1.default)(`TAX-2 s2: issue assesses document tax through the open-item core (${direction})`, { timeout: 1_800_000 }, async (t) => {
        await (0, postgres_js_1.withEphemeralPostgres)(`document-tax-${direction}`, async ({ connection, pool }) => {
            const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
            const tenantSlug = `document-tax-${direction}`;
            const runtime = await (0, composed_application_runtime_js_1.createComposedApplicationRuntime)({
                capabilityOperationExecutorFactories: [
                    inventory_posting_capability_executor_js_1.INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY,
                    receiving_capability_executor_js_1.RECEIVING_CAPABILITY_EXECUTOR_FACTORY,
                    ...open_item_capability_executor_js_1.OPEN_ITEM_CAPABILITY_EXECUTOR_FACTORIES,
                ],
                compiledApplication: (0, open_item_fixture_js_1.openItemApplication)({ tax: direction }),
                databaseUrl,
                inventoryScopeProvisioning: composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE,
                localDemoIdentity: true,
                migrationsDirectory: customization_fixture_js_1.migrationsDirectory,
                providerErrorMappings: inventory_provider_error_mappings_js_1.INVENTORY_PROVIDER_ERROR_MAPPINGS,
                writeInvariants: inventory_write_invariants_js_1.INVENTORY_WRITE_INVARIANTS,
                tenantSlug,
            });
            try {
                await run(t, direction, runtime, pool, databaseUrl, tenantSlug, String(connection.database));
            }
            finally {
                await runtime.close();
            }
        }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
    });
async function run(t, direction, runtime, pool, databaseUrl, tenantSlug, databaseName) {
    const world = (0, agent_world_js_1.worldOver)(runtime, databaseName, databaseUrl, tenantSlug);
    const { tenant, environment } = (await pool.query(`SELECT p.tenant_id AS tenant, p.environment_id AS environment
         FROM platform.active_release_pointers p JOIN platform.tenants tn ON tn.id = p.tenant_id
        WHERE tn.slug = $1`, [tenantSlug])).rows[0];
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
    const stored = async (kind, recordId) => {
        const f = kind === 'fee_note' ? open_item_fixture_js_1.note : open_item_fixture_js_1.credit;
        const p = physical(kind === 'fee_note' ? open_item_fixture_js_1.NOTE : open_item_fixture_js_1.CREDIT);
        const row = (await pool.query(`SELECT revision::text AS revision, ${p.column(f('subtotal'))}::text AS subtotal,
                ${p.column(f('tax'))}::text AS tax, ${p.column(f('total'))}::text AS total,
                ${p.column(f('balance'))}::text AS balance,
                ${p.column(`${NS}derived_state_field.machine.custom_${kind}`)} AS state
           FROM ${p.table} WHERE (tenant_id, environment_id, record_id) = ($1,$2,$3)`, [tenant, environment, recordId])).rows[0];
        return {
            revision: Number(row.revision),
            figures: [row.subtotal, row.tax, row.total, row.balance],
            state: String(row.state).replace(`${NS}state.custom_${kind}_`, ''),
        };
    };
    const liveLines = async (recordId, kind) => {
        const p = physical(kind === 'fee_note' ? open_item_fixture_js_1.NOTE_LINES : open_item_fixture_js_1.CREDIT_LINES);
        const parent = kind === 'fee_note' ? open_item_fixture_js_1.NOTE_LINES_PARENT : open_item_fixture_js_1.CREDIT_LINES_PARENT;
        return (await pool.query(`SELECT record_id::text AS "recordId", revision::int AS revision FROM ${p.table}
          WHERE (tenant_id, environment_id) = ($1,$2) AND ${p.relation(parent)} = $3
            AND archived_at IS NULL`, [tenant, environment, recordId])).rows;
    };
    /** The stored assessment, read by the owner (the evidence itself). */
    const assessment = async (entityId, recordId) => {
        const head = (await pool.query(`SELECT a.assessment_id::text, a.company_id::text, a.direction, a.effect, a.currency_code,
                a.tax_point::text, a.tax_total::text,
                EXISTS (SELECT FROM platform.document_tax_withdrawals w
                  WHERE (w.tenant_id, w.environment_id, w.assessment_id) = (a.tenant_id, a.environment_id, a.assessment_id)) AS withdrawn
           FROM platform.document_tax_assessments a
          WHERE (a.tenant_id, a.environment_id, a.document_entity_id, a.record_id) = ($1,$2,$3,$4)`, [tenant, environment, entityId, recordId])).rows[0];
        if (!head)
            return undefined;
        const components = (await pool.query(`SELECT component_id, tax::text, recoverable::text FROM platform.document_tax_component_totals
          WHERE (tenant_id, environment_id, assessment_id) = ($1,$2,$3) ORDER BY component_id`, [tenant, environment, head.assessment_id])).rows;
        return { ...head, components };
    };
    // The catalog and the registrations, written by the owner through s1's setter.
    const issuer = (0, node_crypto_1.randomUUID)();
    const receipt = async (action) => {
        const id = (0, node_crypto_1.randomUUID)();
        await pool.query(`INSERT INTO platform.tax_catalog_receipts(tenant_id,environment_id,receipt_id,principal_id,action,digest,details)
       VALUES ($1,$2,$3,$4,$5,repeat('c',64),'{}')`, [tenant, environment, id, issuer, action]);
        return id;
    };
    const component = (componentId, jurisdictionId, ratePercent, recoverablePercent) => ({
        componentId,
        jurisdictionId,
        label: componentId,
        ratePercent,
        recoverablePercent,
    });
    for (const [code, components] of [
        [
            'TEST-GST-PST',
            [component(GST, 'ca', '5', '100'), component(PST, 'ca-bc', '7', '0')],
        ],
        ['TEST-GST', [component(GST, 'ca', '5', '100')]],
        ['TEST-HALF', [component(GST, 'ca', '5', '50')]],
    ])
        await pool.query('SELECT north_star_internal.tax_put_code($1,$2,$3,$4)', [
            tenant,
            environment,
            JSON.stringify({
                code,
                label: `${code} (fixture)`,
                active: true,
                version: { effectiveFrom: '2026-01-01', components },
            }),
            await receipt('putCode'),
        ]);
    const companyB = (0, node_crypto_1.randomUUID)();
    const created = await world.invoke('legal_entity_create', {
        recordId: companyB,
        relations: {},
        values: {
            [`${NS}field.legal_entity_name`]: 'Second company',
            [`${NS}field.legal_entity_code`]: 'TAXB',
            [`${NS}field.legal_entity_is_default`]: false,
            [`${NS}field.legal_entity_status`]: `${NS}option.legal_entity_status_active`,
        },
    });
    strict_1.default.equal(created.outcome, 'succeeded', JSON.stringify(created));
    for (const [company, jurisdiction] of [
        [agent_world_js_1.COMPANY, 'ca'],
        [agent_world_js_1.COMPANY, 'ca-bc'],
        [companyB, 'ca'],
    ])
        await pool.query(`INSERT INTO platform.tax_registrations(tenant_id,environment_id,registration_id,company_id,jurisdiction_id,
         registration_number,effective_from,receipt_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,'RT-0001','2026-01-01',$5)`, [
            tenant,
            environment,
            company,
            jurisdiction,
            await receipt('putRegistration'),
        ]);
    const party = await world.invoke('custom_account_create', {
        recordId: (0, node_crypto_1.randomUUID)(),
        relations: {},
        values: { [`${NS}field.custom_account_name`]: 'Harbour Clinic' },
    });
    strict_1.default.equal(party.outcome, 'succeeded', JSON.stringify(party));
    const account = party.readBack.recordId;
    let lineNumber = 0;
    const draftNote = async (lines, company = agent_world_js_1.COMPANY, documentDate = '2026-03-15') => {
        const result = await world.invoke('custom_fee_note_create', {
            recordId: (0, node_crypto_1.randomUUID)(),
            legalEntityId: company,
            values: {
                [(0, open_item_fixture_js_1.note)('name')]: 'Visit',
                [(0, open_item_fixture_js_1.note)('currency')]: 'CAD',
                [(0, open_item_fixture_js_1.note)('document_date')]: documentDate,
            },
            relations: { [open_item_fixture_js_1.NOTE_ACCOUNT]: account },
        });
        strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
        const id = result.readBack.recordId;
        for (const entry of lines) {
            const added = await world.invoke('custom_fee_note_lines_create', {
                recordId: entry.lineId ?? (0, node_crypto_1.randomUUID)(),
                legalEntityId: company,
                values: {
                    [(0, open_item_fixture_js_1.line)('line_number')]: String(++lineNumber),
                    [(0, open_item_fixture_js_1.line)('item')]: 'Service',
                    [(0, open_item_fixture_js_1.line)('amount')]: canonical(entry.amount),
                    [(0, open_item_fixture_js_1.line)('tax_code')]: entry.code,
                    ...(entry.reason ? { [(0, open_item_fixture_js_1.line)('exemption_reason')]: entry.reason } : {}),
                    ...(entry.exempt
                        ? { [(0, open_item_fixture_js_1.line)('exempt_components')]: entry.exempt }
                        : {}),
                },
                relations: { [open_item_fixture_js_1.NOTE_LINES_PARENT]: id },
            });
            strict_1.default.equal(added.outcome, 'succeeded', JSON.stringify(added));
        }
        return id;
    };
    const issue = async (kind, recordId, total) => outcome(world.invoke(`custom_${kind}_action_issue`, {
        recordId,
        expectedRevision: (await stored(kind, recordId)).revision,
        arguments: {
            total,
            lineSetDigest: (0, index_js_1.openItemLineSetDigest)(await liveLines(recordId, kind)),
        },
    }));
    const twoLines = (code = 'TEST-GST-PST') => [
        { amount: '10.10', code },
        { amount: '10.10', code },
    ];
    if (direction === 'payable') {
        await t.test('a purchase bill freezes its grand total and keeps the recoverable input tax', async () => {
            const bill = await draftNote(twoLines());
            strict_1.default.equal(await issue('fee_note', bill, '22.62'), 'succeeded');
            strict_1.default.deepEqual((await stored('fee_note', bill)).figures, ['20.20', '2.42', '22.62', '22.62'], 'the bill did not freeze subtotal, tax and grand total');
            const evidence = await assessment(open_item_fixture_js_1.NOTE, bill);
            strict_1.default.equal(evidence?.direction, 'input', 'a payable item assessed as output tax');
            strict_1.default.deepEqual(evidence?.components.map((c) => [
                c.component_id,
                c.tax,
                c.recoverable,
            ]), [
                // Ordered by component ID: 'ca-bc.pst' sorts before 'ca.gst'.
                [PST, '1.41', '0.00'],
                [GST, '1.01', '1.01'],
            ], 'the recoverable share of input tax differs');
            // Company B is not registered in ca-bc: it bears PST and charges
            // nothing, so input tax is still assessed (and recovers only GST).
            const other = await draftNote(twoLines(), companyB);
            strict_1.default.equal(await issue('fee_note', other, '22.62'), 'succeeded');
            strict_1.default.equal((await assessment(open_item_fixture_js_1.NOTE, other))?.company_id, companyB, 'the assessment did not take the stored company');
        });
        const waitForWaiter = async (blocker) => {
            const deadline = performance.now() + 15_000;
            while (performance.now() < deadline) {
                const { rows } = await pool.query('SELECT pid FROM pg_stat_activity WHERE $1 = ANY(pg_blocking_pids(pid))', [blocker]);
                if (rows[0])
                    return rows[0].pid;
                await new Promise((resolve) => setTimeout(resolve, 10));
            }
            strict_1.default.fail('PostgreSQL did not observe the expected lock wait');
        };
        const backendPid = async (client) => (await client.query('SELECT pg_backend_pid() AS pid'))
            .rows[0].pid;
        await t.test('a close waiting on issue sees the committed recovery at the exclusive end', async () => {
            const bill = await draftNote([{ amount: '100.00', code: 'TEST-GST' }], companyB, '2026-09-01');
            const registration = (await pool.query(`SELECT registration_id AS id FROM platform.tax_registrations
         WHERE (tenant_id, environment_id, company_id, jurisdiction_id) = ($1,$2,$3,'ca')`, [tenant, environment, companyB])).rows[0].id;
            const close = async (effectiveTo, commit = false) => {
                const writer = await pool.connect();
                try {
                    await writer.query('BEGIN');
                    await writer.query('SELECT north_star_internal.tax_put_registration($1,$2,$3,$4)', [
                        tenant,
                        environment,
                        { registrationId: registration, effectiveTo },
                        await receipt('putRegistration'),
                    ]);
                    if (commit)
                        await writer.query('COMMIT');
                }
                finally {
                    await writer.query('ROLLBACK');
                    writer.release();
                }
            };
            const counter = await pool.connect();
            try {
                // Issue reaches numbering after it has assessed the bill and locked R.
                await counter.query('BEGIN');
                await counter.query('LOCK TABLE platform.open_item_number_counters IN SHARE MODE');
                const issuing = issue('fee_note', bill, '105.00');
                const issuePid = await waitForWaiter(await backendPid(counter));
                const closing = close('2026-06-30').then(() => 'closed', (error) => error.message);
                await waitForWaiter(issuePid);
                await counter.query('COMMIT');
                strict_1.default.equal(await issuing, 'succeeded');
                strict_1.default.equal((await assessment(open_item_fixture_js_1.NOTE, bill))?.components[0]?.recoverable, '5.00');
                strict_1.default.equal(await closing, 'tax.registrationEndBeforeAssessed', 'ending a cited registration must refuse after the issue commits');
                await strict_1.default.rejects(close('2026-09-01'), /tax\.registrationEndBeforeAssessed/u);
                await close('2026-09-02', true);
            }
            finally {
                await counter.query('ROLLBACK');
                counter.release();
            }
        });
        await t.test('an issue refuses a code that first appears during its lock scan', async () => {
            const bill = await draftNote([
                { amount: '1.00', code: 'TEST-GST' },
                { amount: '1.00', code: 'TEST-LATE' },
            ]);
            const catalog = await pool.connect();
            try {
                await catalog.query('BEGIN');
                await catalog.query(`SELECT FROM platform.tax_catalog_codes
          WHERE (tenant_id, environment_id, code) = ($1,$2,'TEST-GST') FOR UPDATE`, [tenant, environment]);
                const issuing = issue('fee_note', bill, '2.10');
                await waitForWaiter(await backendPid(catalog));
                await catalog.query('SELECT north_star_internal.tax_put_code($1,$2,$3,$4)', [
                    tenant,
                    environment,
                    {
                        code: 'TEST-LATE',
                        label: 'Late GST',
                        active: true,
                        version: {
                            effectiveFrom: '2026-01-01',
                            components: [component(GST, 'ca', '5', '100')],
                        },
                    },
                    await receipt('putCode'),
                ]);
                await catalog.query('COMMIT');
                strict_1.default.match(await issuing, /tax\.codeUnavailable/u);
                strict_1.default.equal(await assessment(open_item_fixture_js_1.NOTE, bill), undefined);
                strict_1.default.equal(await issue('fee_note', bill, '2.10'), 'succeeded');
            }
            finally {
                await catalog.query('ROLLBACK');
                catalog.release();
            }
        });
        await t.test('a registration added during the lock scan must be locked on retry', async () => {
            const bill = await draftNote([{ amount: '1.00', code: 'TEST-GST-PST' }], companyB);
            const catalog = await pool.connect();
            try {
                await catalog.query('BEGIN');
                await catalog.query(`SELECT FROM platform.tax_registrations
          WHERE (tenant_id, environment_id, company_id, jurisdiction_id) = ($1,$2,$3,'ca') FOR UPDATE`, [tenant, environment, companyB]);
                const issuing = issue('fee_note', bill, '1.12');
                await waitForWaiter(await backendPid(catalog));
                await catalog.query(`INSERT INTO platform.tax_registrations(tenant_id,environment_id,registration_id,company_id,jurisdiction_id,
          registration_number,effective_from,receipt_id) VALUES ($1,$2,gen_random_uuid(),$3,'ca-bc','BC-1','2026-01-01',$4)`, [tenant, environment, companyB, await receipt('putRegistration')]);
                await catalog.query('COMMIT');
                strict_1.default.match(await issuing, /tax\.registrationChanged/u);
                strict_1.default.equal(await assessment(open_item_fixture_js_1.NOTE, bill), undefined);
                strict_1.default.equal(await issue('fee_note', bill, '1.12'), 'succeeded');
            }
            finally {
                await catalog.query('ROLLBACK');
                catalog.release();
            }
        });
        await t.test('the two PST cents go to the first two line IDs', async () => {
            const ids = [(0, node_crypto_1.randomUUID)(), (0, node_crypto_1.randomUUID)(), (0, node_crypto_1.randomUUID)()].sort();
            const bill = await draftNote(ids.toReversed().map((lineId) => ({
                lineId,
                code: 'TEST-GST-PST',
                amount: '0.10',
            })));
            strict_1.default.equal(await issue('fee_note', bill, '0.34'), 'succeeded');
            const { rows } = await pool.query(`SELECT line_id AS id, pst::text, gst::text, sum(pst) OVER ()::text AS total
           FROM (SELECT p.line_id,
                 max(p.non_recoverable) FILTER (WHERE component_id = $4) AS pst,
                 max(p.non_recoverable) FILTER (WHERE component_id = $5) AS gst
               FROM platform.document_tax_line_components p
               JOIN platform.document_tax_assessments a USING (tenant_id, environment_id, assessment_id)
               WHERE (a.tenant_id, a.environment_id, a.record_id) = ($1,$2,$3)
               GROUP BY p.line_id) costs ORDER BY id`, [tenant, environment, bill, PST, GST]);
            strict_1.default.deepEqual(rows, ids.map((id, i) => ({
                id,
                pst: i < 2 ? '0.01' : '0.00',
                gst: '0.00',
                total: '0.02',
            })), 'the two PST cents must follow ascending line ID');
        });
        await t.test('partial recovery and exemptions preserve each line share', async () => {
            const ids = [(0, node_crypto_1.randomUUID)(), (0, node_crypto_1.randomUUID)(), (0, node_crypto_1.randomUUID)()];
            const bill = await draftNote([
                { lineId: ids[0], code: 'TEST-HALF', amount: '100.00' },
                { lineId: ids[1], code: 'TEST-GST', amount: '100.00' },
                {
                    lineId: ids[2],
                    code: 'TEST-HALF',
                    amount: '100.00',
                    exempt: GST,
                    reason: 'Exempt purchase',
                },
            ]);
            strict_1.default.equal(await issue('fee_note', bill, '310.00'), 'succeeded');
            const head = await assessment(open_item_fixture_js_1.NOTE, bill);
            strict_1.default.equal(head?.components[0]?.recoverable, '7.50');
            const { rows } = await pool.query(`SELECT line_id AS id, non_recoverable::text AS cost FROM platform.document_tax_line_components
         WHERE (tenant_id, environment_id, assessment_id, component_id) = ($1,$2,$3,$4)`, [tenant, environment, head.assessment_id, GST]);
            strict_1.default.deepEqual(ids.map((id) => rows.find((row) => row.id === id)?.cost), ['2.50', '0.00', '0.00']);
        });
        await t.test('scale four preview and stored costs sum to the rounded component', async () => {
            // The fixture open-item type uses cents. Exercise the general assessor
            // and the public preview at scale four under the same company context.
            const client = await pool.connect();
            try {
                await client.query('BEGIN');
                const role = (0, node_crypto_1.randomUUID)();
                await client.query('INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)', [tenant, environment, role, 'tax-evidence-reader']);
                await client.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
          VALUES ($1,$2,$3,'northstar.tax:permission.document_tax_read','northstar.tax:capability.tax_catalog')`, [tenant, environment, role]);
                await client.query(`INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
          VALUES ($1,$2,gen_random_uuid(),$3,$4,$5)`, [tenant, environment, issuer, role, agent_world_js_1.COMPANY]);
                await client.query(`SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),
          set_config('north_star.principal_id',$3,true)`, [tenant, environment, issuer]);
                const ids = [(0, node_crypto_1.randomUUID)(), (0, node_crypto_1.randomUUID)(), (0, node_crypto_1.randomUUID)()].sort();
                const lines = ['0.1001', '0.1035', '0.1021'].map((base, i) => ({
                    lineId: ids[i],
                    code: 'TEST-GST-PST',
                    base,
                }));
                const preview = (await client.query(`SELECT platform.document_tax_preview($1,'input','charge','CAD',NULL,'2026-03-15',4,$2,'[]')->'parts' AS parts`, [agent_world_js_1.COMPANY, JSON.stringify(lines)])).rows[0];
                const stored = (await client.query(`SELECT figures->'lines' AS parts, figures->'components' AS components FROM
           north_star_internal.tax_assess_document($1,$2,$3,$4,'input','charge','CAD',NULL,'2026-03-15',4,$5,'[]') AS figures`, [
                    agent_world_js_1.COMPANY,
                    open_item_fixture_js_1.NOTE,
                    (0, node_crypto_1.randomUUID)(),
                    (0, node_crypto_1.randomUUID)(),
                    JSON.stringify(lines),
                ])).rows[0];
                const costs = (parts) => parts
                    .filter((p) => p.componentId === PST)
                    .map((p) => p.nonRecoverable);
                strict_1.default.deepEqual(costs(preview.parts), ['0.0070', '0.0072', '0.0072'], 'the largest fractional remainder must receive the scale-four unit');
                strict_1.default.deepEqual(costs(stored.parts), costs(preview.parts));
                const pst = stored.components.find((c) => c.componentId === PST);
                strict_1.default.deepEqual([pst.tax, pst.recoverable], ['0.0214', '0.0000']);
            }
            finally {
                await client.query('ROLLBACK');
                client.release();
            }
        });
        await t.test('a withdrawn claim and another company leave the registration free to close', async () => {
            const billLines = [{ amount: '100.00', code: 'TEST-GST' }];
            const live = await draftNote(billLines, companyB, '2026-09-01');
            const withdrawn = await draftNote(billLines, agent_world_js_1.COMPANY, '2026-09-01');
            for (const bill of [live, withdrawn]) {
                strict_1.default.equal(await issue('fee_note', bill, '105.00'), 'succeeded');
                strict_1.default.equal((await assessment(open_item_fixture_js_1.NOTE, bill))?.components[0]?.recoverable, '5.00');
            }
            strict_1.default.equal(await outcome(world.invoke('custom_fee_note_action_void', {
                recordId: withdrawn,
                expectedRevision: (await stored('fee_note', withdrawn)).revision,
                arguments: {},
            })), 'succeeded');
            strict_1.default.equal((await assessment(open_item_fixture_js_1.NOTE, withdrawn))?.withdrawn, true, 'the void must withdraw the company A claim');
            const { rows } = await pool.query(`SELECT registration_id FROM platform.tax_registrations
         WHERE (tenant_id, environment_id, company_id, jurisdiction_id) = ($1,$2,$3,'ca')`, [tenant, environment, agent_world_js_1.COMPANY]);
            await strict_1.default.doesNotReject(pool.query('SELECT north_star_internal.tax_put_registration($1,$2,$3,$4)', [
                tenant,
                environment,
                {
                    registrationId: rows[0].registration_id,
                    effectiveTo: '2026-06-30',
                },
                await receipt('putRegistration'),
            ]), 'company B must not block ending company A registration');
            const after = await draftNote(billLines, agent_world_js_1.COMPANY, '2026-09-01');
            strict_1.default.equal(await issue('fee_note', after, '105.00'), 'succeeded');
            strict_1.default.equal((await assessment(open_item_fixture_js_1.NOTE, after))?.components[0]?.recoverable, '0.00');
            strict_1.default.equal((await assessment(open_item_fixture_js_1.NOTE, live))?.withdrawn, false);
        });
        return;
    }
    await t.test('an invoice freezes subtotal, tax and grand total from its stored lines', async () => {
        const invoice = await draftNote(twoLines());
        // The previewed figure is the grand total: the subtotal alone refuses.
        strict_1.default.match(await issue('fee_note', invoice, '20.20'), /openItem\.totalChanged/u, 'an issue froze a total that leaves the tax out');
        strict_1.default.equal(await issue('fee_note', invoice, '22.62'), 'succeeded');
        const issued = await stored('fee_note', invoice);
        strict_1.default.deepEqual(issued.figures, ['20.20', '2.42', '22.62', '22.62'], 'the invoice did not freeze subtotal, tax and grand total');
        strict_1.default.equal(issued.state, 'open');
        const evidence = await assessment(open_item_fixture_js_1.NOTE, invoice);
        strict_1.default.deepEqual([
            evidence?.direction,
            evidence?.effect,
            evidence?.currency_code,
            evidence?.tax_point,
            evidence?.company_id,
        ], ['output', 'charge', 'CAD', '2026-03-15', agent_world_js_1.COMPANY]);
    });
    await t.test('an exempt line carries no tax for its component and keeps its reason', async () => {
        const invoice = await draftNote([
            { amount: '10.10', code: 'TEST-GST-PST' },
            {
                amount: '10.10',
                code: 'TEST-GST-PST',
                reason: 'Resale certificate R-1',
                exempt: PST,
            },
        ]);
        strict_1.default.equal(await issue('fee_note', invoice, '21.92'), 'succeeded');
        strict_1.default.deepEqual((await assessment(open_item_fixture_js_1.NOTE, invoice))?.components.map((c) => c.tax), 
        // PST then GST (component ID order).
        ['0.71', '1.01'], 'an exempt line was taxed');
        const typo = await draftNote([
            {
                amount: '10.10',
                code: 'TEST-GST-PST',
                reason: 'Resale certificate R-2',
                exempt: 'ca-sk.pst',
            },
        ]);
        strict_1.default.match(await issue('fee_note', typo, '11.32'), /tax\.exemptionUnmatched/u, 'a mistyped exempt component fell through to taxed');
        const half = await draftNote([
            { amount: '10.10', code: 'TEST-GST-PST', exempt: PST },
        ]);
        strict_1.default.match(await issue('fee_note', half, '10.61'), /openItem\.taxExemptionInvalid/u, 'an exemption with no reason was applied');
    });
    await t.test('a credit note is stored as a credit, at its declared tax point', async () => {
        const result = await world.invoke('custom_credit_note_create', {
            recordId: (0, node_crypto_1.randomUUID)(),
            legalEntityId: agent_world_js_1.COMPANY,
            values: {
                [(0, open_item_fixture_js_1.credit)('name')]: 'Returned service',
                [(0, open_item_fixture_js_1.credit)('currency')]: 'CAD',
                [(0, open_item_fixture_js_1.credit)('document_date')]: '2026-07-05',
                [(0, open_item_fixture_js_1.credit)('tax_point')]: '2026-03-15',
            },
            relations: { [open_item_fixture_js_1.CREDIT_ACCOUNT]: account },
        });
        strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
        const creditId = result.readBack.recordId;
        const added = await world.invoke('custom_credit_note_lines_create', {
            recordId: (0, node_crypto_1.randomUUID)(),
            legalEntityId: agent_world_js_1.COMPANY,
            values: {
                [(0, open_item_fixture_js_1.creditLine)('line_number')]: String(++lineNumber),
                [(0, open_item_fixture_js_1.creditLine)('item')]: 'Returned',
                [(0, open_item_fixture_js_1.creditLine)('amount')]: '10.1',
                [(0, open_item_fixture_js_1.creditLine)('tax_code')]: 'TEST-GST-PST',
            },
            relations: { [open_item_fixture_js_1.CREDIT_LINES_PARENT]: creditId },
        });
        strict_1.default.equal(added.outcome, 'succeeded', JSON.stringify(added));
        strict_1.default.equal(await issue('credit_note', creditId, '11.32'), 'succeeded');
        const evidence = await assessment(open_item_fixture_js_1.CREDIT, creditId);
        strict_1.default.deepEqual([evidence?.effect, evidence?.tax_point, evidence?.tax_total], ['credit', '2026-03-15', '1.22'], 'a credit note stored as a charge or at its own date');
    });
    await t.test('SALES-TAX-T5: a proof of the customer on a type without posting, beside a line exemption, and not on a typed credit', async () => {
        const proof = (0, node_crypto_1.randomUUID)();
        await pool.query(`INSERT INTO platform.tax_customer_proofs(tenant_id,environment_id,proof_id,company_id,customer_entity_id,
           customer_id,component_id,proof,effective_from,effective_to,receipt_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,'Paper 31','2026-03-01','2026-04-01',$8)`, [
            tenant,
            environment,
            proof,
            agent_world_js_1.COMPANY,
            `${NS}entity.custom_account`,
            account,
            PST,
            await receipt('putProof'),
        ]);
        const why = async (entityId, recordId) => (await pool.query(`SELECT DISTINCT coalesce(p.exemption_scope || ': ' || p.exemption_reason, 'charged') || ' ' || p.component_id AS shown
               FROM platform.document_tax_assessments a JOIN platform.document_tax_line_components p USING (tenant_id,environment_id,assessment_id)
              WHERE (a.document_entity_id,a.record_id)=($1,$2) ORDER BY 1`, [entityId, recordId])).rows.map((row) => row.shown);
        const reviewed = (id, kind = 'fee_note') => runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, async (view) => (await runtime.operationGateway.prepareIssueConfirmation(view, `${NS}operation.custom_${kind}_action_issue`, id, agent_world_js_1.COMPANY)).review.summary);
        // 20.20 and GST 1.01; without the proof 1.41 of PST more.
        const plain = await draftNote(twoLines());
        strict_1.default.match(await reviewed(plain), /^Total CAD 21\.21\. .*ca-bc\.pst is not charged: “Paper 31”\./u, 'the review of a type without posting leaves out the proof');
        strict_1.default.match(await issue('fee_note', plain, '22.62'), /totalChanged/u, 'a bill was issued with a tax the customer is not charged');
        strict_1.default.equal(await issue('fee_note', plain, '21.21'), 'succeeded');
        strict_1.default.deepEqual(await why(open_item_fixture_js_1.NOTE, plain), [
            'charged ca.gst',
            'party: Paper 31 ca-bc.pst',
        ]);
        // The reason typed on a line is kept for that line.
        const both = await draftNote([
            { ...twoLines()[0], reason: 'Kept whole', exempt: PST },
            twoLines()[1],
        ]);
        strict_1.default.equal(await issue('fee_note', both, '21.21'), 'succeeded');
        strict_1.default.deepEqual(await why(open_item_fixture_js_1.NOTE, both), [
            'charged ca.gst',
            'line: Kept whole ca-bc.pst',
            'party: Paper 31 ca-bc.pst',
        ]);
        // A credit without an invoice keeps the tax of its codes; the person is
        // told of the proof and decides.
        const typedCredit = async (taxPoint) => {
            const made = await world.invoke('custom_credit_note_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [(0, open_item_fixture_js_1.credit)('name')]: 'Returned service',
                    [(0, open_item_fixture_js_1.credit)('currency')]: 'CAD',
                    [(0, open_item_fixture_js_1.credit)('document_date')]: '2026-07-05',
                    [(0, open_item_fixture_js_1.credit)('tax_point')]: taxPoint,
                },
                relations: { [open_item_fixture_js_1.CREDIT_ACCOUNT]: account },
            });
            strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
            const creditId = made.readBack.recordId;
            const added = await world.invoke('custom_credit_note_lines_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [(0, open_item_fixture_js_1.creditLine)('line_number')]: String(++lineNumber),
                    [(0, open_item_fixture_js_1.creditLine)('item')]: 'Returned',
                    [(0, open_item_fixture_js_1.creditLine)('amount')]: '10.1',
                    [(0, open_item_fixture_js_1.creditLine)('tax_code')]: 'TEST-GST-PST',
                },
                relations: { [open_item_fixture_js_1.CREDIT_LINES_PARENT]: creditId },
            });
            strict_1.default.equal(added.outcome, 'succeeded', JSON.stringify(added));
            return creditId;
        };
        const creditId = await typedCredit('2026-03-15');
        strict_1.default.match(await reviewed(creditId, 'credit_note'), /^Total CAD 11\.32\. .*This customer has a proof for ca-bc\.pst from 2026-03-01 until 2026-03-31: “Paper 31”\..*type a code without it\./u, 'the review of a typed credit does not say that there is a proof');
        // Typed after the proof has ended, for an invoice it may have counted for.
        strict_1.default.match(await reviewed(await typedCredit('2026-05-15'), 'credit_note'), /^Total CAD 11\.32\. .*a proof for ca-bc\.pst from 2026-03-01 until 2026-03-31: “Paper 31”\./u, 'the review of a typed credit does not say that a proof has ended');
        strict_1.default.equal(await issue('credit_note', creditId, '11.32'), 'succeeded', 'a typed credit followed the proof of today');
        strict_1.default.deepEqual(await why(open_item_fixture_js_1.CREDIT, creditId), [
            'charged ca-bc.pst',
            'charged ca.gst',
        ]);
    });
    await t.test('a void marks the assessment withdrawn; an untaxed company refuses output tax', async () => {
        const invoice = await draftNote(twoLines('TEST-GST'));
        strict_1.default.equal(await issue('fee_note', invoice, '21.21'), 'succeeded');
        const voided = await outcome(world.invoke('custom_fee_note_action_void', {
            recordId: invoice,
            expectedRevision: (await stored('fee_note', invoice)).revision,
            arguments: {},
        }));
        strict_1.default.equal(voided, 'succeeded');
        strict_1.default.equal((await assessment(open_item_fixture_js_1.NOTE, invoice))?.withdrawn, true, 'a voided invoice left its output tax live');
        const unregistered = await draftNote(twoLines(), companyB);
        strict_1.default.match(await issue('fee_note', unregistered, '22.62'), /tax\.companyNotRegistered/u, 'output tax charged by a company not registered for it');
        strict_1.default.equal((await stored('fee_note', unregistered)).state, 'draft');
        const federal = await draftNote(twoLines('TEST-GST'), companyB);
        strict_1.default.equal(await issue('fee_note', federal, '21.21'), 'succeeded');
        strict_1.default.equal((await assessment(open_item_fixture_js_1.NOTE, federal))?.company_id, companyB);
    });
}
