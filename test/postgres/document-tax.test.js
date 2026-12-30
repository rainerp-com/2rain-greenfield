"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-184 (estimate 16 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const migrations_js_1 = require("../../packages/postgres-provider/src/migrations.js");
const postgres_js_1 = require("../helpers/postgres.js");
// TAX-2 skeleton (docs/design-notes/TAX-2.md): a document of one declared
// type with two lines and two components (GST 5%, PST 7% as test fixtures)
// is assessed inside its issue transaction through the open-item seam,
// platform.open_item_assess_tax, as north_star_runtime. The issue grant row
// is seeded by the owner with the runtime transaction's own xid, the state
// open_item_consume_grant leaves (that path is OPEN-ITEM-1's test). Two
// companies share tenant A; tenant B proves the tenant boundary.
const RESOURCE = 'northstar.tax:capability.tax_catalog';
const permission = (name) => `northstar.tax:permission.${name}`;
const ISSUE = 'northstar.openitem:capability.open_item_issue';
const VOID = 'northstar.openitem:capability.open_item_void';
const ENTITY = 'example.billing:entity.fee_note';
const ISSUE_OPERATION = 'example.billing:operation.fee_note_issue';
const GST = 'ca.gst';
const PST = 'ca-bc.pst';
const component = (componentId, jurisdictionId, ratePercent, recoverablePercent) => ({
    componentId,
    jurisdictionId,
    label: componentId,
    ratePercent,
    recoverablePercent,
});
async function world(t) {
    await (0, postgres_js_1.withEphemeralPostgres)('document-tax', async ({ pool, connection }) => {
        const a = {
            tenant: (0, node_crypto_1.randomUUID)(),
            environment: (0, node_crypto_1.randomUUID)(),
            release: (0, node_crypto_1.randomUUID)(),
        };
        const b = {
            tenant: (0, node_crypto_1.randomUUID)(),
            environment: (0, node_crypto_1.randomUUID)(),
            release: (0, node_crypto_1.randomUUID)(),
        };
        const companyA = (0, node_crypto_1.randomUUID)(), companyB = (0, node_crypto_1.randomUUID)();
        const tenantReader = (0, node_crypto_1.randomUUID)(), readerA = (0, node_crypto_1.randomUUID)(), noGrant = (0, node_crypto_1.randomUUID)(), otherTenant = (0, node_crypto_1.randomUUID)(), issuer = (0, node_crypto_1.randomUUID)();
        const runtime = new pg_1.default.Pool({
            ...connection,
            user: 'north_star_runtime',
            max: 4,
        });
        const admin = await pool.connect();
        try {
            await (0, migrations_js_1.runMigrations)(admin, await (0, migrations_js_1.loadMigrations)('db/migrations'));
            // The tax seam loads the binding from the grant's release. Use the
            // tax-only issue so the cases still exercise document-scale rounding.
            const catalog = Buffer.from(JSON.stringify({
                operations: [
                    {
                        operationId: ISSUE_OPERATION,
                        lifecycle: 'active',
                        effect: { capability: { targetId: ISSUE } },
                        confirmation: 'humanRequired',
                        openItem: { bindingVersion: 'openItem.issue/v1' },
                    },
                ],
            }));
            await admin.query(`INSERT INTO platform.release_artifact_blobs VALUES
         (repeat('a',64),'releaseManifest','fixture','application/vnd.northstar.canonical+json',convert_to('{}','UTF8'),2),
         (repeat('b',64),'projectionManifest','fixture','application/vnd.northstar.canonical+json',convert_to('{}','UTF8'),2),
         (repeat('c',64),'projectionChunk','fixture','application/vnd.northstar.canonical+json',$1,octet_length($1::bytea))`, [catalog]);
            for (const scope of [a, b]) {
                await admin.query('INSERT INTO platform.tenants(id,slug) VALUES ($1,$2)', [scope.tenant, `dtax-${scope.tenant}`]);
                await admin.query("INSERT INTO platform.environments(tenant_id,id,slug) VALUES ($1,$2,'dtax')", [scope.tenant, scope.environment]);
                const revision = (0, node_crypto_1.randomUUID)();
                await admin.query(`INSERT INTO platform.app_package_revisions(tenant_id,revision_id,schema_version,language_version,
             normalization_profile_version,canonicalization_profile_version,hash_algorithm,content_hash,desired_state,
             provenance,created_by)
           VALUES($1,$2,'v6','v6','v1','v1','sha256',repeat('d',64),convert_to('{}','UTF8'),'firstParty',$3)`, [scope.tenant, revision, issuer]);
                const release = [scope.tenant, scope.environment, scope.release];
                await admin.query(`INSERT INTO platform.tenant_releases(tenant_id,environment_id,release_id,app_package_revision_id,
             compiler_version,compiler_semantic_profile_version,output_protocol_version,content_hash,
             compiler_attestation_digest,verification_evidence_id,created_by)
           VALUES($1,$2,$3,$4,'compiler/v1','profile/v1','protocol/v1',repeat('a',64),repeat('e',64),gen_random_uuid(),$5)`, [...release, revision, issuer]);
                await admin.query(`INSERT INTO platform.tenant_release_artifact_links VALUES
             ($1,$2,$3,repeat('b',64),'projectionManifest'),($1,$2,$3,repeat('c',64),'projectionChunk')`, release);
                await admin.query(`INSERT INTO platform.tenant_release_projection_links(tenant_id,environment_id,release_id,projection_instance_id,
             projection_family_id,projection_manifest_hash)
           VALUES($1,$2,$3,'operation-catalog','northstar.compiler:projection-family.operation-catalog',repeat('b',64))`, release);
                await admin.query(`INSERT INTO platform.tenant_release_chunk_links(tenant_id,environment_id,release_id,projection_instance_id,chunk_id,chunk_hash)
           VALUES($1,$2,$3,'operation-catalog','payload',repeat('c',64))`, release);
            }
            const role = async (scope, key, names) => {
                const id = (0, node_crypto_1.randomUUID)();
                await admin.query('INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)', [scope.tenant, scope.environment, id, key]);
                for (const name of names)
                    await admin.query('INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES ($1,$2,$3,$4,$5)', [scope.tenant, scope.environment, id, permission(name), RESOURCE]);
                return id;
            };
            const member = (scope, principal, roleId, company) => admin.query('INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,$5)', [scope.tenant, scope.environment, principal, roleId, company]);
            const readRole = await role(a, 'document-tax-reader', [
                'document_tax_read',
            ]);
            await member(a, tenantReader, readRole, null);
            await member(a, readerA, readRole, companyA);
            await member(a, noGrant, await role(a, 'none', []), null);
            await member(b, otherTenant, await role(b, 'document-tax-reader', ['document_tax_read']), null);
            // The catalog fixtures, written by the owner through s1's setter.
            const putCode = async (scope, proposal) => {
                const receipt = (0, node_crypto_1.randomUUID)();
                await admin.query(`INSERT INTO platform.tax_catalog_receipts(tenant_id,environment_id,receipt_id,principal_id,action,digest,details)
           VALUES ($1,$2,$3,$4,'putCode',repeat('c',64),'{}')`, [scope.tenant, scope.environment, receipt, issuer]);
                return (await admin.query('SELECT north_star_internal.tax_put_code($1,$2,$3,$4) AS r', [
                    scope.tenant,
                    scope.environment,
                    JSON.stringify(proposal),
                    receipt,
                ])).rows[0].r.codeId;
            };
            const both = [
                component(GST, 'ca', '5', '100'),
                component(PST, 'ca-bc', '7', '0'),
            ];
            await putCode(a, {
                code: 'TEST-GST-PST',
                label: 'GST + PST (fixture)',
                active: true,
                version: { effectiveFrom: '2026-01-01', components: both },
            });
            await putCode(a, {
                code: 'TEST-GST',
                label: 'GST (fixture)',
                active: true,
                version: {
                    effectiveFrom: '2026-01-01',
                    components: [component(GST, 'ca', '5', '100')],
                },
            });
            await putCode(a, {
                code: 'TEST-OFF',
                label: 'Inactive (fixture)',
                active: false,
                version: { effectiveFrom: '2026-01-01', components: both },
            });
            // T6: a code whose version has no components (zero-rated, fixture).
            await putCode(a, {
                code: 'TEST-ZERO',
                label: 'Zero-rated (fixture)',
                active: true,
                version: { effectiveFrom: '2026-01-01', components: [] },
            });
            // A partly recoverable input component (fixture): half of it.
            await putCode(a, {
                code: 'TEST-GST-HALF',
                label: 'GST, half recoverable (fixture)',
                active: true,
                version: {
                    effectiveFrom: '2026-01-01',
                    components: [component(GST, 'ca', '5', '50')],
                },
            });
            // A code only tenant B has: in tenant A it is not a code.
            await putCode(b, {
                code: 'TEST-B-ONLY',
                label: 'Tenant B (fixture)',
                active: true,
                version: { effectiveFrom: '2026-01-01', components: both },
            });
            // Registrations (E12): company A in both jurisdictions; company B in
            // the federal one only.
            const register = async (company, jurisdictionId, from = '2026-01-01') => {
                const receipt = (0, node_crypto_1.randomUUID)();
                await admin.query(`INSERT INTO platform.tax_catalog_receipts(tenant_id,environment_id,receipt_id,principal_id,action,digest,details)
           VALUES ($1,$2,$3,$4,'putRegistration',repeat('c',64),'{}')`, [a.tenant, a.environment, receipt, issuer]);
                const id = (0, node_crypto_1.randomUUID)();
                await admin.query(`INSERT INTO platform.tax_registrations(tenant_id,environment_id,registration_id,company_id,jurisdiction_id,
             registration_number,effective_from,receipt_id) VALUES ($1,$2,$3,$4,$5,'RT-0001',$6,$7)`, [a.tenant, a.environment, id, company, jurisdictionId, from, receipt]);
                return id;
            };
            const gstA = await register(companyA, 'ca');
            await register(companyA, 'ca-bc');
            await register(companyB, 'ca');
            const as = async (principal, run, scope = a) => {
                const client = await runtime.connect();
                try {
                    await client.query("SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false),set_config('north_star.principal_id',$3,false)", [scope.tenant, scope.environment, principal]);
                    return await run(client);
                }
                finally {
                    await client.query('ROLLBACK').catch(() => undefined);
                    client.release();
                }
            };
            /** Seeds a consumed grant for the runtime transaction `xact`. */
            const seedGrant = async (scope, grant, capability, record, xact) => admin.query(`INSERT INTO platform.open_item_approval_grants(tenant_id,environment_id,grant_id,capability_id,
             principal_id,human_id,release_id,fence,operation_id,request_key,input,channel,consumed_at,
             invocation_id,consumed_xact)
           VALUES ($1,$2,$3,$4,$5,$5,$8,1,$9,
             gen_random_uuid(),$6,'staff',clock_timestamp(),gen_random_uuid(),
             CASE WHEN $7::text IS NULL THEN pg_current_xact_id() ELSE $7::xid8 END)`, [
                scope.tenant,
                scope.environment,
                grant,
                capability,
                issuer,
                JSON.stringify({ recordId: record }),
                xact,
                scope.release,
                ISSUE_OPERATION,
            ]);
            const xactOf = async (client) => (await client.query('SELECT pg_current_xact_id()::text AS x')).rows[0].x;
            /** An issue transaction: its grant consumed here, then the assessment, then COMMIT. */
            const issue = (spec, scope = a) => as(issuer, async (client) => {
                const record = spec.record ?? (0, node_crypto_1.randomUUID)();
                const grant = spec.grantKey ?? (0, node_crypto_1.randomUUID)();
                await client.query('BEGIN');
                const xact = await xactOf(client);
                if (spec.grant !== 'none' && spec.grantKey === undefined)
                    await seedGrant(scope, grant, ISSUE, spec.grantRecord ?? record, spec.grant === 'otherTransaction' ? null : xact);
                const result = (await client.query('SELECT platform.open_item_assess_tax($1,$2,$3,$4,$5,$6,$7,$8,$9,2,$10,$11) AS r', [
                    grant,
                    spec.company,
                    spec.entity ?? ENTITY,
                    record,
                    spec.direction ?? 'output',
                    spec.effect ?? 'charge',
                    spec.currency ?? 'CAD',
                    spec.declared ?? null,
                    spec.documentDate === undefined
                        ? '2026-03-15'
                        : spec.documentDate,
                    JSON.stringify(spec.lines),
                    JSON.stringify(spec.exemptions ?? []),
                ])).rows[0].r;
                await client.query('COMMIT');
                return result;
            }, scope);
            /** A void transaction: its grant consumed here, then the withdrawal. */
            const withdraw = (record, capability = VOID) => as(issuer, async (client) => {
                const grant = (0, node_crypto_1.randomUUID)();
                await client.query('BEGIN');
                await seedGrant(a, grant, capability, record, await xactOf(client));
                const result = (await client.query('SELECT platform.open_item_withdraw_tax($1,$2,$3) AS r', [grant, ENTITY, record])).rows[0].r;
                await client.query('COMMIT');
                return result;
            });
            const read = (principal, record, scope = a) => as(principal, async (client) => (await client.query('SELECT platform.document_tax_read($1,$2) AS r', [ENTITY, record])).rows[0].r, scope);
            const twoLines = (code = 'TEST-GST-PST') => [
                { lineId: (0, node_crypto_1.randomUUID)(), code, base: '10.10' },
                { lineId: (0, node_crypto_1.randomUUID)(), code, base: '10.10' },
            ];
            const taxOf = (assessment, id) => assessment.components.find((c) => c.componentId === id);
            const putVersion = (code, effectiveFrom, rate) => putCode(a, {
                code,
                label: `${code} (fixture)`,
                active: true,
                version: {
                    effectiveFrom,
                    components: [component(GST, 'ca', rate, '100')],
                },
            });
            await t.test('totals are computed at issue, rounded once per component per document', async () => {
                const lines = twoLines();
                const result = await issue({ company: companyA, lines });
                strict_1.default.equal(result.subtotal, '20.20');
                // Per line, 0.505 and 0.707 would round to 0.51 and 0.71 each:
                // 1.02 + 1.42. Once per document: 1.01 + 1.41.
                strict_1.default.deepEqual([taxOf(result, GST)?.tax, taxOf(result, PST)?.tax], ['1.01', '1.41'], 'tax rounded per line, not once per component');
                strict_1.default.equal(Number(taxOf(result, PST)?.unrounded), 1.414);
                strict_1.default.equal(result.taxTotal, '2.42');
                // E5: the total is the sum of the component rows, the one value.
                strict_1.default.equal(result.components
                    .reduce((sum, c) => sum + Math.round(Number(c.tax) * 100), 0)
                    .toString(), '242', 'the tax total is not the sum of its component rows');
                strict_1.default.equal(result.grandTotal, '22.62');
                strict_1.default.equal(result.taxPoint, '2026-03-15');
                strict_1.default.equal(result.taxPointSource, 'documentDate');
                strict_1.default.equal(result.companyId, companyA);
                strict_1.default.equal(result.lines.length, 4);
                // Output tax recovers nothing; the registration is the evidence.
                strict_1.default.equal(taxOf(result, GST)?.recoverable, '0.00');
                strict_1.default.equal(taxOf(result, GST)?.registrationId, gstA);
                strict_1.default.equal(result.effect, 'charge');
                strict_1.default.equal(result.currency, 'CAD');
            });
            await t.test('the rate is the one in force on the tax point, declared before document date', async () => {
                // A later PST rate (fixture): 8% from 2026-07-01.
                await putCode(a, {
                    code: 'TEST-GST-PST',
                    label: 'GST + PST (fixture)',
                    active: true,
                    version: {
                        effectiveFrom: '2026-07-01',
                        components: [
                            component(GST, 'ca', '5', '100'),
                            component(PST, 'ca-bc', '8', '0'),
                        ],
                    },
                });
                const before = await issue({
                    company: companyA,
                    lines: twoLines(),
                    declared: '2026-06-30',
                    documentDate: '2026-07-05',
                });
                strict_1.default.equal(before.taxPointSource, 'declared', 'the tax point did not come from the declared field');
                strict_1.default.equal(taxOf(before, PST)?.tax, '1.41', 'not the rate in force on the declared tax point');
                const on = await issue({
                    company: companyA,
                    lines: twoLines(),
                    declared: null,
                    documentDate: '2026-07-01',
                });
                strict_1.default.equal(on.taxPointSource, 'documentDate');
                strict_1.default.equal(taxOf(on, PST)?.tax, '1.62');
                strict_1.default.ok(on.lines.every((line) => line.codeVersion === 2));
                await strict_1.default.rejects(issue({
                    company: companyA,
                    lines: twoLines(),
                    declared: null,
                    documentDate: null,
                }), /tax\.taxPointMissing/u);
                await strict_1.default.rejects(issue({
                    company: companyA,
                    lines: twoLines(),
                    declared: '2025-12-31',
                }), /tax\.noVersionInForce/u, 'a document before its code has a version was assessed');
            });
            await t.test('an exempt line or party carries no tax for that component and keeps its reason', async () => {
                const lines = twoLines();
                const lineExempt = await issue({
                    company: companyA,
                    lines,
                    exemptions: [
                        {
                            componentId: PST,
                            scope: 'line',
                            lineId: lines[1].lineId,
                            reason: 'Resale certificate R-1',
                        },
                    ],
                });
                const pst = taxOf(lineExempt, PST);
                strict_1.default.deepEqual([pst?.taxableBase, pst?.exemptBase, pst?.unrounded, pst?.tax], ['10.10', '10.10', '0.7070000000', '0.71'], 'the exempt component total differs');
                strict_1.default.equal(taxOf(lineExempt, GST)?.tax, '1.01');
                const exemptRow = lineExempt.lines.find((l) => l.lineId === lines[1].lineId && l.componentId === PST);
                strict_1.default.equal(exemptRow?.exemptionScope, 'line');
                strict_1.default.equal(exemptRow?.exemptionReason, 'Resale certificate R-1');
                strict_1.default.equal(exemptRow?.ratePercent, '7.000000');
                const party = await issue({
                    company: companyA,
                    lines: twoLines(),
                    exemptions: [
                        { componentId: PST, scope: 'party', reason: 'Exempt body E-9' },
                    ],
                });
                strict_1.default.equal(taxOf(party, PST)?.tax, '0.00', 'an exempt party taxed');
                strict_1.default.equal(party.grandTotal, '21.21');
                // An exempt component is charged by a company not registered for it.
                const unregistered = await issue({
                    company: companyB,
                    lines: twoLines(),
                    exemptions: [
                        { componentId: PST, scope: 'party', reason: 'Exempt body E-9' },
                    ],
                });
                strict_1.default.equal(taxOf(unregistered, PST)?.registrationId, null);
                await strict_1.default.rejects(issue({
                    company: companyA,
                    lines: twoLines(),
                    exemptions: [
                        { componentId: 'ca-sk.pst', scope: 'party', reason: 'typo' },
                    ],
                }), /tax\.exemptionUnmatched/u, 'a mistyped exemption fell through to taxed');
                await strict_1.default.rejects(issue({
                    company: companyA,
                    lines: twoLines(),
                    exemptions: [
                        {
                            componentId: PST,
                            scope: 'line',
                            lineId: (0, node_crypto_1.randomUUID)(),
                            reason: 'not a line here',
                        },
                    ],
                }), /tax\.exemptionUnmatched/u);
                await strict_1.default.rejects(issue({
                    company: companyA,
                    lines: twoLines(),
                    exemptions: [{ componentId: PST, scope: 'party', reason: '  ' }],
                }), /tax\.exemptionInvalid/u);
            });
            await t.test('only an issue confirmed in this transaction for this record is assessed, once', async () => {
                await strict_1.default.rejects(issue({ company: companyA, lines: twoLines(), grant: 'none' }), /openItem\.taxUnbound/u);
                await strict_1.default.rejects(issue({
                    company: companyA,
                    lines: twoLines(),
                    grant: 'otherTransaction',
                }), /openItem\.taxUnbound/u, 'a grant consumed in another transaction was assessed');
                await strict_1.default.rejects(issue({
                    company: companyA,
                    lines: twoLines(),
                    grantRecord: (0, node_crypto_1.randomUUID)(),
                }), /openItem\.taxUnbound/u);
                const record = (0, node_crypto_1.randomUUID)();
                await issue({ company: companyA, record, lines: twoLines() });
                await strict_1.default.rejects(issue({ company: companyA, record, lines: twoLines() }), /document_tax_once/u);
                // E2: one issue is assessed once, whatever entity it is named under.
                await strict_1.default.rejects(as(issuer, async (client) => {
                    const grant = (0, node_crypto_1.randomUUID)(), twice = (0, node_crypto_1.randomUUID)();
                    await client.query('BEGIN');
                    await seedGrant(a, grant, ISSUE, twice, await xactOf(client));
                    for (const entity of [ENTITY, 'example.billing:entity.other'])
                        await client.query('SELECT platform.open_item_assess_tax($1,$2,$3,$4,$5,$6,$7,$8,$9,2,$10,$11)', [
                            grant,
                            companyA,
                            entity,
                            twice,
                            'output',
                            'charge',
                            'CAD',
                            null,
                            '2026-03-15',
                            JSON.stringify(twoLines()),
                            '[]',
                        ]);
                }), /document_tax_once_per_issue/u, 'one issue was assessed twice under two entity IDs');
                await strict_1.default.rejects(issue({ company: companyA, lines: twoLines('TEST-OFF') }), /tax\.codeInactive/u);
                // A code of another tenant is not a code here.
                await strict_1.default.rejects(issue({ company: companyA, lines: twoLines('TEST-B-ONLY') }), /tax\.codeUnavailable/u);
                await strict_1.default.rejects(issue({ company: companyA, lines: twoLines(null) }), /tax\.lineCodeMissing/u, 'a line with no code was assessed as untaxed');
                await strict_1.default.rejects(issue({
                    company: companyA,
                    lines: [
                        { lineId: (0, node_crypto_1.randomUUID)(), code: 'TEST-GST', base: '1.005' },
                    ],
                }), /tax\.assessmentInvalid/u);
                await strict_1.default.rejects(issue({
                    company: companyA,
                    lines: [
                        { lineId: (0, node_crypto_1.randomUUID)(), code: 'TEST-GST', base: '-1.00' },
                    ],
                }), /tax\.assessmentInvalid/u);
                // E6: one line spelled twice is one line, refused as a duplicate.
                const line = (0, node_crypto_1.randomUUID)();
                await strict_1.default.rejects(issue({
                    company: companyA,
                    lines: [
                        { lineId: line, code: 'TEST-GST', base: '1.00' },
                        { lineId: line.toUpperCase(), code: 'TEST-GST', base: '1.00' },
                    ],
                }), /tax\.assessmentInvalid/u, 'a line spelled in two cases was assessed twice');
            });
            await t.test('every line keeps its code, including a code with no components', async () => {
                const zero = {
                    lineId: (0, node_crypto_1.randomUUID)(),
                    code: 'TEST-ZERO',
                    base: '5.00',
                };
                const result = await issue({
                    company: companyA,
                    lines: [zero, ...twoLines('TEST-GST')],
                });
                strict_1.default.equal(result.subtotal, '25.20');
                strict_1.default.equal(result.taxTotal, '1.01', 'the tax total differs');
                strict_1.default.equal(result.documentLines.length, 3);
                strict_1.default.ok(result.documentLines.some((l) => l.lineId === zero.lineId && l.base === '5.00'), 'a zero-component line left no row');
            });
            await t.test('a credit carries its own effect and the original tax point, in its currency', async () => {
                const credit = await issue({
                    company: companyA,
                    lines: twoLines(),
                    effect: 'credit',
                    currency: 'USD',
                    declared: '2026-03-15',
                });
                strict_1.default.equal(credit.effect, 'credit', 'a credit stored as a charge');
                strict_1.default.equal(credit.currency, 'USD', 'the currency was not stored');
                strict_1.default.equal(credit.taxTotal, '2.42', 'the credit tax total differs');
                await strict_1.default.rejects(issue({ company: companyA, lines: twoLines(), effect: 'credit' }), /tax\.taxPointMissing/u, 'a credit with no declared tax point took its own date');
                await strict_1.default.rejects(issue({ company: companyA, lines: twoLines(), currency: 'cad' }), /tax\.assessmentInvalid/u);
            });
            await t.test('input tax recovers its share once, and nothing without a registration', async () => {
                const bill = await issue({
                    company: companyA,
                    lines: twoLines('TEST-GST-HALF'),
                    direction: 'input',
                });
                // 2 x 0.505 = 1.01; half of each, 0.2525, would round to 0.25 per
                // line (0.50); once per component: 0.505 -> 0.51.
                strict_1.default.equal(taxOf(bill, GST)?.tax, '1.01', 'the input tax differs');
                strict_1.default.equal(taxOf(bill, GST)?.recoverable, '0.51', 'the recoverable share was not rounded once per component');
                const full = await issue({
                    company: companyA,
                    lines: twoLines(),
                    direction: 'input',
                });
                strict_1.default.equal(taxOf(full, GST)?.recoverable, '1.01');
                strict_1.default.equal(taxOf(full, PST)?.recoverable, '0.00');
                // Company B is not registered in ca-bc: PST is input tax it bears
                // and recovers nothing; its GST it recovers.
                const other = await issue({
                    company: companyB,
                    lines: twoLines(),
                    direction: 'input',
                });
                strict_1.default.equal(taxOf(other, GST)?.recoverable, '1.01');
                const unregistered = await issue({
                    company: (0, node_crypto_1.randomUUID)(),
                    lines: twoLines('TEST-GST'),
                    direction: 'input',
                });
                strict_1.default.equal(taxOf(unregistered, GST)?.recoverable, '0.00', 'an unregistered company recovered input tax');
                await strict_1.default.rejects(issue({ company: companyB, lines: twoLines() }), /tax\.companyNotRegistered/u, 'output tax charged by a company not registered for it');
            });
            await t.test('a void marks the assessment withdrawn, and a version may not start on or before a live tax point', async () => {
                await putVersion('TEST-E8', '2026-01-01', '5');
                const record = (0, node_crypto_1.randomUUID)();
                await issue({
                    company: companyA,
                    record,
                    lines: twoLines('TEST-E8'),
                    declared: '2026-08-01',
                });
                await strict_1.default.rejects(putVersion('TEST-E8', '2026-07-15', '6'), /tax\.versionBeforeAssessed/u, 'a version started before a live assessment it would contradict');
                await strict_1.default.rejects(withdraw(record, ISSUE), /openItem\.taxUnbound/u);
                strict_1.default.equal(await withdraw(record), true);
                strict_1.default.equal((await read(tenantReader, record)).withdrawn, true, 'a voided document was not marked withdrawn');
                strict_1.default.equal(await withdraw((0, node_crypto_1.randomUUID)()), false);
                await putVersion('TEST-E8', '2026-07-15', '6');
            });
            await t.test('the preview computes the same figures and stores nothing', async () => {
                const preview = await as(readerA, async (client) => (await client.query('SELECT platform.document_tax_preview($1,$2,$3,$4,$5,$6,2,$7,$8) AS r', [
                    companyA,
                    'output',
                    'charge',
                    'CAD',
                    null,
                    '2026-03-15',
                    JSON.stringify(twoLines()),
                    '[]',
                ])).rows[0].r);
                strict_1.default.equal(preview.grandTotal, '22.62', 'the preview grand total differs');
                await strict_1.default.rejects(as(readerA, (client) => client.query('SELECT platform.document_tax_preview($1,$2,$3,$4,$5,$6,2,$7,$8)', [
                    companyB,
                    'output',
                    'charge',
                    'CAD',
                    null,
                    '2026-03-15',
                    JSON.stringify(twoLines('TEST-GST')),
                    '[]',
                ])), /tax\.readUnavailable/u);
            });
            await t.test('two companies: a company-scoped reader sees only its company, another tenant nothing', async () => {
                const recordA = (0, node_crypto_1.randomUUID)(), recordB = (0, node_crypto_1.randomUUID)();
                await issue({
                    company: companyA,
                    record: recordA,
                    lines: twoLines(),
                });
                await issue({
                    company: companyB,
                    record: recordB,
                    lines: twoLines('TEST-GST'),
                });
                strict_1.default.equal((await read(readerA, recordA)).companyId, companyA);
                await strict_1.default.rejects(read(readerA, recordB), /tax\.readUnavailable/u, 'a company-A reader read company B');
                const wide = await read(tenantReader, recordB);
                strict_1.default.equal(wide.companyId, companyB);
                strict_1.default.equal(wide.grandTotal, '21.21', 'company B grand total differs');
                await strict_1.default.rejects(read(noGrant, recordA), /tax\.readUnavailable/u);
                await strict_1.default.rejects(read(otherTenant, recordA, b), /tax\.readUnavailable/u, 'another tenant read the assessment');
            });
            await t.test('an assessment holds each code so a back-dated version waits for it', async () => {
                const client = await runtime.connect();
                const writer = await pool.connect();
                try {
                    await client.query("SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false),set_config('north_star.principal_id',$3,false)", [a.tenant, a.environment, issuer]);
                    const record = (0, node_crypto_1.randomUUID)(), grant = (0, node_crypto_1.randomUUID)();
                    await client.query('BEGIN');
                    await seedGrant(a, grant, ISSUE, record, await xactOf(client));
                    await client.query('SELECT platform.open_item_assess_tax($1,$2,$3,$4,$5,$6,$7,$8,$9,2,$10,$11)', [
                        grant,
                        companyA,
                        ENTITY,
                        record,
                        'output',
                        'charge',
                        'CAD',
                        '2026-08-01',
                        null,
                        JSON.stringify(twoLines('TEST-GST')),
                        '[]',
                    ]);
                    const receipt = (0, node_crypto_1.randomUUID)();
                    await writer.query('BEGIN');
                    await writer.query("SET LOCAL lock_timeout = '500ms'");
                    await writer.query(`INSERT INTO platform.tax_catalog_receipts(tenant_id,environment_id,receipt_id,principal_id,action,digest,details)
               VALUES ($1,$2,$3,$4,'putCode',repeat('c',64),'{}')`, [a.tenant, a.environment, receipt, issuer]);
                    await strict_1.default.rejects(writer.query('SELECT north_star_internal.tax_put_code($1,$2,$3,$4)', [
                        a.tenant,
                        a.environment,
                        JSON.stringify({
                            code: 'TEST-GST',
                            label: 'GST (fixture)',
                            active: true,
                            version: {
                                effectiveFrom: '2026-07-15',
                                components: [component(GST, 'ca', '6', '100')],
                            },
                        }),
                        receipt,
                    ]), /lock timeout/u, 'a back-dated version committed beside an assessment that read the old rate');
                }
                finally {
                    await writer.query('ROLLBACK').catch(() => undefined);
                    await client.query('ROLLBACK').catch(() => undefined);
                    writer.release();
                    client.release();
                }
            });
            await t.test('a starter component keeps the starter jurisdiction in every tenant', async () => {
                await strict_1.default.rejects(putCode(a, {
                    code: 'TEST-WRONG-JURISDICTION',
                    label: 'Wrong (fixture)',
                    active: true,
                    version: {
                        effectiveFrom: '2026-01-01',
                        components: [component('ca-sk.pst', 'ca-bc', '6', '0')],
                    },
                }), /tax\.componentJurisdiction/u);
            });
            await t.test('the evidence is append-only and no runtime role holds a table privilege', async () => {
                for (const table of [
                    'document_tax_assessments',
                    'document_tax_lines',
                    'document_tax_line_components',
                    'document_tax_component_totals',
                    'document_tax_withdrawals',
                ]) {
                    await admin.query('BEGIN');
                    await strict_1.default.rejects(admin.query(`UPDATE platform.${table} SET tenant_id = tenant_id`), /tax\.appendOnly/u);
                    await admin.query('ROLLBACK');
                    const privileges = await admin.query(`SELECT privilege_type FROM information_schema.role_table_grants
                WHERE table_schema = 'platform' AND table_name = $1 AND grantee LIKE 'north_star%'`, [table]);
                    strict_1.default.equal(privileges.rowCount, 0, table);
                    const rls = await admin.query(`SELECT relforcerowsecurity AS f FROM pg_class WHERE oid = ('platform.' || $1)::regclass`, [table]);
                    strict_1.default.equal(rls.rows[0].f, true, table);
                }
                for (const routine of [
                    'north_star_internal.tax_assess_document(uuid,text,uuid,uuid,text,text,text,date,date,integer,jsonb,jsonb)',
                    'north_star_internal.tax_compute_document(uuid,text,text,text,date,date,integer,jsonb,jsonb)',
                    'north_star_internal.tax_withdraw_document(text,uuid,uuid)',
                ]) {
                    const internal = await admin.query(`SELECT has_function_privilege('north_star_runtime', $1, 'EXECUTE') AS x`, [routine]);
                    strict_1.default.equal(internal.rows[0].x, false, routine);
                }
            });
        }
        finally {
            admin.release();
            await runtime.end();
        }
    });
}
(0, node_test_1.default)('TAX-2 document tax (SQL seam)', world);
