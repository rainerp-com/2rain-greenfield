"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-586 (estimate 108 s)
/**
 * ACCT-DOC-COVERAGE (slice S0 of ACCT-DOC-POSTING): the one generic count of
 * issued money documents with no journal entry, by reason, on PostgreSQL.
 * The population is the active release's open-item declarations (the fixture
 * declares three types; the credit note has no posting rule). Each subtest is
 * one claim; test/evidence/ACCT-DOC-COVERAGE.expected-red.json names the
 * control that turns it red.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importStar(require("pg"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const inventory_provider_error_mappings_js_1 = require("../../packages/postgres-provider/src/inventory-provider-error-mappings.js");
const inventory_write_invariants_js_1 = require("../../packages/postgres-provider/src/inventory-write-invariants.js");
const inventory_posting_capability_executor_js_1 = require("../../packages/postgres-provider/src/inventory-posting-capability-executor.js");
const ledger_posting_coverage_js_1 = require("../../packages/postgres-provider/src/ledger-posting-coverage.js");
const open_item_capability_executor_js_1 = require("../../packages/postgres-provider/src/open-item-capability-executor.js");
const receiving_capability_executor_js_1 = require("../../packages/postgres-provider/src/receiving-capability-executor.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const billing_drafts_world_js_1 = require("../helpers/billing-drafts-world.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const one_day_js_1 = require("../helpers/one-day.js");
const FROM = '2020-01-01';
const TO = '2099-12-31';
/** A UTC civil day `days` from now; windows around it absorb a calendar zone. */
const offset = one_day_js_1.utcDay;
(0, node_test_1.default)('ACCT-DOC-COVERAGE: issued documents with no journal entry', { timeout: 1_800_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('ledger-posting-coverage', async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const tenantSlug = 'ledger-posting-coverage';
        const runtime = await (0, composed_application_runtime_js_1.createComposedApplicationRuntime)({
            capabilityOperationExecutorFactories: [
                inventory_posting_capability_executor_js_1.INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY,
                receiving_capability_executor_js_1.RECEIVING_CAPABILITY_EXECUTOR_FACTORY,
                ...open_item_capability_executor_js_1.OPEN_ITEM_CAPABILITY_EXECUTOR_FACTORIES,
            ],
            // The credit note is declared an open item with no posting rule.
            compiledApplication: (0, open_item_fixture_js_1.openItemApplication)({
                posting: ['fee_note', 'receipt'],
            }),
            databaseUrl,
            tenantSlug,
            migrationsDirectory: customization_fixture_js_1.migrationsDirectory,
            inventoryScopeProvisioning: composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE,
            localDemoIdentity: true,
            providerErrorMappings: inventory_provider_error_mappings_js_1.INVENTORY_PROVIDER_ERROR_MAPPINGS,
            writeInvariants: inventory_write_invariants_js_1.INVENTORY_WRITE_INVARIANTS,
        });
        const reader = new pg_1.default.Pool({
            ...connection,
            user: 'north_star_runtime',
            max: 1,
        });
        try {
            const world = (0, agent_world_js_1.worldOver)(runtime, String(connection.database), databaseUrl, tenantSlug);
            const ctx = (await pool.query('SELECT p.tenant_id AS tenant,p.environment_id AS environment,p.release_id AS release,p.fence::text AS fence FROM platform.active_release_pointers p JOIN platform.tenants tn ON tn.id=p.tenant_id WHERE tn.slug=$1', [tenantSlug])).rows[0];
            const scope = [ctx.tenant, ctx.environment];
            const ns = 'northstar.app:';
            const role = (name) => `northstar.ledger:role.${name}`;
            const ok = async (pending) => {
                const result = await pending;
                strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
                return result;
            };
            const party = (0, node_crypto_1.randomUUID)();
            await ok(world.invoke('custom_account_create', {
                recordId: party,
                values: { [`${ns}field.custom_account_name`]: 'Account' },
                relations: {},
            }));
            const company = async (code) => {
                const id = (0, node_crypto_1.randomUUID)();
                await ok(world.invoke('legal_entity_create', {
                    recordId: id,
                    relations: {},
                    values: {
                        [`${ns}field.legal_entity_name`]: `Company ${code}`,
                        [`${ns}field.legal_entity_code`]: code,
                        [`${ns}field.legal_entity_is_default`]: false,
                        [`${ns}field.legal_entity_status`]: `${ns}option.legal_entity_status_active`,
                    },
                }));
                return id;
            };
            const second = await company('COVB');
            const unbooked = await company('COVC');
            const dense = await company('COVD');
            const odd = await company('COVE');
            for (const [id, books] of [
                [agent_world_js_1.COMPANY, '2000-01-01'],
                [second, '2000-01-01'],
                [unbooked, null],
                [dense, '2000-01-01'],
                [odd, '2000-01-01'],
            ]) {
                await pool.query('INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,$4)', [...scope, id, books]);
                await pool.query('INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3)', [...scope, id]);
                for (const [code, kind] of [
                    ['1100', 'receivable'],
                    ['1050', 'undeposited_funds'],
                    ['4000', 'revenue'],
                    ['4100', 'other_income'],
                ])
                    await pool.query('INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$4)', [...scope, id, code, role(kind)]);
            }
            // Readers: `books` holds the Books read grant only; `full` may also
            // read the three declared types; `stranger` may read the credit note
            // but holds no Books read grant.
            const books = (0, node_crypto_1.randomUUID)(), full = (0, node_crypto_1.randomUUID)(), stranger = (0, node_crypto_1.randomUUID)();
            const grantRole = async (principal, grants) => {
                const id = (0, node_crypto_1.randomUUID)();
                await pool.query('INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)', [...scope, id, 'coverage_' + id.replaceAll('-', '')]);
                for (const [permission, resource] of grants)
                    await pool.query('INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES ($1,$2,$3,$4,$5)', [...scope, id, permission, resource]);
                await pool.query('INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,NULL)', [...scope, principal, id]);
            };
            const catalog = async (family) => (await pool.query(`SELECT convert_from(b.canonical_bytes,'UTF8')::jsonb AS payload FROM platform.tenant_release_projection_links p
                 JOIN platform.tenant_release_chunk_links k USING(tenant_id,environment_id,release_id,projection_instance_id)
                 JOIN platform.release_artifact_blobs b ON b.content_hash=k.chunk_hash AND b.artifact_kind='projectionChunk'
                 WHERE (p.tenant_id,p.environment_id,p.release_id)=($1,$2,$3) AND p.projection_family_id=$4`, [
                ...scope,
                ctx.release,
                `northstar.compiler:projection-family.${family}`,
            ])).rows.map((r) => r.payload);
            const queries = (await catalog('query-catalog')).find((p) => p.kind === 'queryCatalogPayload').queries;
            const readOf = (entity) => queries.find((q) => q.sourceEntityId === entity &&
                q.queryType === 'get' &&
                q.tier === 'q0' &&
                !q.readModel).permissionId;
            const journal = [
                'northstar.ledger:permission.journal_read',
                'northstar.ledger:capability.journal',
            ];
            await grantRole(books, [journal]);
            await grantRole(full, [
                journal,
                [readOf(open_item_fixture_js_1.CREDIT), open_item_fixture_js_1.CREDIT],
                [readOf(open_item_fixture_js_1.NOTE), open_item_fixture_js_1.NOTE],
                [readOf(open_item_fixture_js_1.RECEIPT), open_item_fixture_js_1.RECEIPT],
            ]);
            await grantRole(stranger, [[readOf(open_item_fixture_js_1.CREDIT), open_item_fixture_js_1.CREDIT]]);
            const epoch = async () => (await pool.query("SELECT 'northstar.current-policy/'||policy_version AS epoch FROM platform.current_policy_epochs WHERE (tenant_id,environment_id)=($1,$2)", scope)).rows[0]?.epoch ?? 'northstar.current-policy/0';
            // The stored shape of one declared type, from the release.
            const storage = (await catalog('storage-target'))[0].entities;
            const operations = (await catalog('operation-catalog'))[0]
                .operations;
            const shape = (entity) => {
                const item = operations.find((o) => o.openItem?.item?.entityId === entity).openItem.item;
                const header = storage.find((e) => e.entityId === entity);
                const column = (id) => (0, pg_1.escapeIdentifier)(header.columns.find((c) => c.canonicalFieldId === id)
                    .physicalName);
                return {
                    column,
                    columnName: (id) => header.columns.find((c) => c.canonicalFieldId === id)
                        .physicalName,
                    table: `north_star_module.${(0, pg_1.escapeIdentifier)(header.physicalTableName)}`,
                    record: (0, pg_1.escapeIdentifier)(header.recordIdentity.column),
                    recordName: header.recordIdentity.column,
                    state: column(item.stateFieldId),
                    number: column(item.numberFieldId),
                    numberName: header.columns.find((c) => c.canonicalFieldId === item.numberFieldId).physicalName,
                    states: item.states,
                };
            };
            /** An import or a future writer that bypasses the core and its triggers. */
            const bypass = async (sql, values) => {
                const client = await pool.connect();
                try {
                    await client.query('BEGIN');
                    await client.query('SET LOCAL session_replication_role = replica');
                    await client.query(sql, values);
                    await client.query('COMMIT');
                }
                catch (error) {
                    await client.query('ROLLBACK');
                    throw error;
                }
                finally {
                    client.release();
                }
            };
            const draft = async (kind, amount, options = {}) => {
                const owner = options.company ?? agent_world_js_1.COMPANY;
                const field = (suffix) => `${ns}field.custom_${kind}_${suffix}`;
                const recordId = (0, node_crypto_1.randomUUID)();
                await ok(world.invoke(`custom_${kind}_create`, {
                    recordId,
                    legalEntityId: owner,
                    values: {
                        [field('name')]: 'Document',
                        [field('currency')]: options.currency ?? 'CAD',
                        [field('document_date')]: '2020-05-03',
                        ...(kind === 'receipt' && { [field('amount')]: amount }),
                    },
                    relations: { [`${ns}relation.custom_${kind}_account`]: party },
                }));
                const ids = [];
                if (kind !== 'receipt') {
                    const id = (0, node_crypto_1.randomUUID)();
                    await ok(world.invoke(`custom_${kind}_lines_create`, {
                        recordId: id,
                        legalEntityId: owner,
                        values: {
                            [field('lines_line_number')]: '1',
                            [field('lines_amount')]: amount,
                            ...(kind === 'fee_note' && {
                                [field('lines_item')]: role('revenue'),
                            }),
                        },
                        relations: {
                            [`${ns}relation.custom_${kind}_lines_parent`]: recordId,
                        },
                    }));
                    ids.push({ recordId: id, revision: 1 });
                }
                return {
                    recordId,
                    issue: async () => ok(world.invoke(`custom_${kind}_action_issue`, {
                        recordId,
                        expectedRevision: 1,
                        arguments: {
                            total: amount,
                            ...(kind !== 'credit_note' && {
                                postingDigest: (await (0, billing_drafts_world_js_1.previewPosting)(pool, world, `custom_${kind}_action_issue`, recordId, owner)).postingDigest,
                            }),
                            ...(kind !== 'receipt' && {
                                lineSetDigest: (0, index_js_1.openItemLineSetDigest)(ids),
                            }),
                        },
                    }, { idempotencyKey: (0, node_crypto_1.randomUUID)() })),
                    withdraw: () => ok(world.invoke(`custom_${kind}_action_void`, {
                        recordId,
                        expectedRevision: 2,
                        arguments: {},
                    })),
                };
            };
            const read = async (principal, owner, window = {}) => {
                const client = await reader.connect();
                try {
                    await client.query("SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false),set_config('north_star.principal_id',$3,false)", [...scope, principal]);
                    const ask = {
                        company: owner,
                        releaseId: ctx.release,
                        fence: ctx.fence,
                        epoch: await epoch(),
                        from: window.from ?? FROM,
                        to: window.to ?? TO,
                        pageSize: window.pageSize ?? 50,
                    };
                    let page = await (0, ledger_posting_coverage_js_1.readPostingCoverage)(client, ask);
                    if (page.kind !== 'coverage' || window.firstPageOnly)
                        return page;
                    const all = [...page.rows];
                    while (page.kind === 'coverage' && page.next) {
                        page = await (0, ledger_posting_coverage_js_1.readPostingCoverage)(client, {
                            ...ask,
                            after: page.next,
                        });
                        strict_1.default.equal(page.kind, 'coverage');
                        if (page.kind === 'coverage')
                            all.push(...page.rows);
                    }
                    return { ...page, all };
                }
                finally {
                    client.release();
                }
            };
            const covered = async (principal, owner, window) => {
                const answer = await read(principal, owner, window);
                strict_1.default.equal(answer.kind, 'coverage', JSON.stringify(answer));
                return answer;
            };
            const missing = (answer, currency = 'CAD') => answer.missing.find((m) => m.currency_code === currency)?.count ??
                0;
            const counted = (answer, reason, currency = 'CAD') => answer.totals.find((r) => r.currency_code === currency && r.reason === reason)?.count ?? 0;
            const reasonOf = (answer, recordId) => answer.all.find((r) => !r.withheld && r.record_id === recordId)
                ?.reason ?? 'not listed';
            await t.test('an issued document with no posting rule counts once; a posted or zero one is not missing', async () => {
                const before = await covered(full, agent_world_js_1.COMPANY);
                const unruled = await draft('credit_note', '3');
                await unruled.issue();
                const ruled = await draft('fee_note', '4');
                await ruled.issue();
                const zero = await draft('receipt', '0');
                await zero.issue();
                const after = await covered(full, agent_world_js_1.COMPANY);
                strict_1.default.equal(reasonOf(after, unruled.recordId), 'undeclared');
                strict_1.default.equal(reasonOf(after, ruled.recordId), 'not listed');
                strict_1.default.equal(reasonOf(after, zero.recordId), 'not listed');
                strict_1.default.equal(counted(after, 'posted') - counted(before, 'posted'), 1);
                strict_1.default.equal(counted(after, 'zeroTotal') - counted(before, 'zeroTotal'), 1);
                strict_1.default.equal(missing(after) - missing(before), 1, 'a zero-total or posted document was counted as missing');
            });
            await t.test('a document issued before books start counts as not posted', async () => {
                const early = await draft('receipt', '5', { company: unbooked });
                await early.issue();
                const answer = await covered(full, unbooked);
                strict_1.default.equal(reasonOf(answer, early.recordId), 'booksNotStarted');
                strict_1.default.equal(missing(answer), 1, 'the unbooked company’s count included another company');
            });
            await t.test('an issued record with no disposition at all is counted', async () => {
                const before = await covered(full, agent_world_js_1.COMPANY);
                const note = await draft('fee_note', '6');
                const s = shape(open_item_fixture_js_1.NOTE);
                await bypass(`UPDATE ${s.table} SET ${s.state}=$2, ${s.number}='FN-IMPORT-1' WHERE ${s.record}=$1`, [note.recordId, s.states.open]);
                const after = await covered(full, agent_world_js_1.COMPANY);
                strict_1.default.equal(reasonOf(after, note.recordId), 'noDisposition', 'an issued record with no disposition was not counted');
                strict_1.default.equal(missing(after) - missing(before), 1);
            });
            await t.test('another company’s documents never count here', async () => {
                const before = await covered(full, agent_world_js_1.COMPANY);
                const elsewhere = await draft('credit_note', '7', {
                    company: second,
                });
                await elsewhere.issue();
                const here = await covered(full, agent_world_js_1.COMPANY);
                strict_1.default.equal(reasonOf(here, elsewhere.recordId), 'not listed');
                strict_1.default.equal(missing(here), missing(before), 'another company’s document counted in this company');
                const there = await covered(full, second);
                strict_1.default.equal(reasonOf(there, elsewhere.recordId), 'undeclared');
            });
            await t.test('a void keeps an unposted document in its period', async () => {
                const doc = await draft('credit_note', '8');
                await doc.issue();
                const before = await covered(full, agent_world_js_1.COMPANY);
                await doc.withdraw();
                const after = await covered(full, agent_world_js_1.COMPANY);
                strict_1.default.equal(reasonOf(after, doc.recordId), 'undeclared', 'a voided document dropped out of its period');
                strict_1.default.equal(missing(after), missing(before), 'a void changed the count of its period');
            });
            await t.test('a posted issue voided without a reversing entry is counted; a reversed one is not', async () => {
                const reversed = await draft('fee_note', '2');
                await reversed.issue();
                await reversed.withdraw();
                const stranded = await draft('fee_note', '9');
                await stranded.issue();
                const before = await covered(full, agent_world_js_1.COMPANY);
                const s = shape(open_item_fixture_js_1.NOTE);
                await bypass(`UPDATE ${s.table} SET ${s.state}=$2 WHERE ${s.record}=$1`, [stranded.recordId, s.states.void]);
                const after = await covered(full, agent_world_js_1.COMPANY);
                strict_1.default.equal(reasonOf(after, reversed.recordId), 'not listed');
                strict_1.default.equal(reasonOf(after, stranded.recordId), 'voidNotReversed', 'a void without a reversing entry left the count unchanged');
                strict_1.default.equal(missing(after) - missing(before), 1);
            });
            await t.test('a document in another currency is counted under its own currency', async () => {
                const before = await covered(full, agent_world_js_1.COMPANY);
                const foreign = await draft('credit_note', '5', {
                    currency: 'USD',
                });
                await foreign.issue();
                const after = await covered(full, agent_world_js_1.COMPANY);
                strict_1.default.equal(missing(after, 'USD') - missing(before, 'USD'), 1, 'a document in another currency was dropped');
                strict_1.default.equal(missing(after), missing(before));
                strict_1.default.equal(after.all.find((r) => !r.withheld && r.record_id === foreign.recordId)?.currency_code, 'USD');
            });
            await t.test('a reader who may not read a type sees its rows withheld and still counted', async () => {
                const seen = await covered(full, agent_world_js_1.COMPANY);
                const blind = await covered(books, agent_world_js_1.COMPANY);
                strict_1.default.deepEqual(blind.totals, seen.totals);
                strict_1.default.deepEqual(blind.missing, seen.missing);
                strict_1.default.equal(blind.all.length, seen.all.length);
                strict_1.default.ok(seen.all.some((r) => !r.withheld));
                strict_1.default.ok(blind.all.every((r) => r.withheld &&
                    !('record_id' in r) &&
                    !('number' in r) &&
                    !('day' in r)), 'a row named a document its reader may not read');
                // The cursor names nothing either: no record, type or date of any
                // row, on a page or as the next page's seek.
                const first = await read(books, agent_world_js_1.COMPANY, {
                    firstPageOnly: true,
                    pageSize: 1,
                });
                strict_1.default.ok(first.kind === 'coverage' && first.next !== null);
                const exposed = JSON.stringify([
                    blind.all,
                    first.rows,
                    first.next,
                ]);
                for (const name of [
                    open_item_fixture_js_1.CREDIT,
                    open_item_fixture_js_1.NOTE,
                    open_item_fixture_js_1.RECEIPT,
                    ...seen.all.flatMap((r) => r.withheld
                        ? []
                        : [
                            r.record_id,
                            r.record_id.replaceAll('-', ''),
                            r.source_type_id,
                            ...(r.day ? [r.day] : []),
                        ]),
                ])
                    strict_1.default.ok(!exposed.includes(name), `a withheld row's cursor named a document (${name})`);
                // Paging by the opaque cursor loses and repeats nothing.
                const paged = await covered(full, agent_world_js_1.COMPANY, { pageSize: 2 });
                const ids = (rows) => rows.map((r) => JSON.stringify(r.seek)).sort();
                strict_1.default.deepEqual(ids(paged.all), ids(seen.all));
            });
            await t.test('no Books read grant, no answer', async () => {
                strict_1.default.deepEqual(await read(stranger, agent_world_js_1.COMPANY), { kind: 'unavailable' }, 'a reader without the Books read grant got an answer');
            });
            await t.test('the period is the document date, or the issue day when the release names none', async () => {
                const doc = await draft('fee_note', '1');
                await doc.issue();
                const s = shape(open_item_fixture_js_1.NOTE);
                await bypass(`UPDATE ${s.table} SET ${s.state}=$2 WHERE ${s.record}=$1`, [doc.recordId, s.states.void]);
                const may = await covered(full, agent_world_js_1.COMPANY, {
                    from: '2020-05-01',
                    to: '2020-05-31',
                });
                strict_1.default.equal(reasonOf(may, doc.recordId), 'voidNotReversed', 'the document was not counted in the period of its document date');
                const june = await covered(full, agent_world_js_1.COMPANY, {
                    from: '2020-06-01',
                    to: '2020-06-30',
                });
                strict_1.default.equal(reasonOf(june, doc.recordId), 'not listed', 'a document was counted outside its period');
                // The credit note's release names no document date: by issue day.
                strict_1.default.equal(june.all.filter((r) => r.reason === 'undeclared').length, 0);
                const unruled = await draft('credit_note', '1');
                await unruled.issue();
                const around = await covered(full, agent_world_js_1.COMPANY, {
                    from: offset(-1),
                    to: offset(1),
                });
                strict_1.default.equal(reasonOf(around, unruled.recordId), 'undeclared', 'a document with no posting rule was not counted on its issue day');
                const mayAgain = await covered(full, agent_world_js_1.COMPANY, {
                    from: '2020-05-01',
                    to: '2020-05-31',
                });
                strict_1.default.equal(reasonOf(mayAgain, unruled.recordId), 'not listed', 'a document was counted outside its period');
            });
            await t.test('a record with neither a date nor a disposition is counted in every period', async () => {
                const doc = await draft('credit_note', '2');
                const s = shape(open_item_fixture_js_1.CREDIT);
                await bypass(`UPDATE ${s.table} SET ${s.state}=$2, ${s.number}='CN-IMPORT-1' WHERE ${s.record}=$1`, [doc.recordId, s.states.open]);
                for (const window of [
                    { from: '2020-06-01', to: '2020-06-30' },
                    { from: offset(0), to: offset(0) },
                ])
                    strict_1.default.equal(reasonOf(await covered(full, agent_world_js_1.COMPANY, window), doc.recordId), 'noDisposition', 'an undated record with no disposition dropped out of a period');
            });
            await t.test('a stored currency that is not a code is counted, not lost', async () => {
                const note = await draft('fee_note', '3', { company: odd });
                const s = shape(open_item_fixture_js_1.NOTE);
                await bypass(`UPDATE ${s.table} SET ${s.state}=$2, ${s.number}='FN-IMPORT-ODD', ${s.column(`${ns}field.custom_fee_note_currency`)}='cad' WHERE ${s.record}=$1`, [note.recordId, s.states.open]);
                const answer = await read(full, odd);
                strict_1.default.ok(answer.kind === 'coverage', 'one record with an unrecognised currency made the count unavailable');
                strict_1.default.equal(answer.missing.find((m) => m.currency_code === null)?.count, 1, 'the document with an unrecognised currency was not counted');
                strict_1.default.equal(answer.all?.find((r) => !r.withheld && r.record_id === note.recordId)?.currency_code, null);
            });
            await t.test('an archived unposted document is still counted', async () => {
                const doc = await draft('credit_note', '4');
                await doc.issue();
                const before = await covered(full, agent_world_js_1.COMPANY);
                const s = shape(open_item_fixture_js_1.CREDIT);
                await bypass(`UPDATE ${s.table} SET archived_at=statement_timestamp() WHERE ${s.record}=$1`, [doc.recordId]);
                const after = await covered(full, agent_world_js_1.COMPANY);
                strict_1.default.equal(missing(after), missing(before), 'archiving removed an unposted document from the count');
                // 0106 withholds an archived record's identity from every reader
                // (filed for the mount round): listed, counted, not named.
                strict_1.default.equal(reasonOf(after, doc.recordId), 'not listed', 'an archived document was named (0106 withholds it)');
                strict_1.default.equal(after.all.length, before.all.length);
            });
            await t.test('a company with no calendar answers unavailable, never an error', async () => {
                const saved = (await pool.query(`SELECT 'business_calendars' AS name, coalesce(jsonb_agg(to_jsonb(c)),'[]') AS rows
                     FROM platform.business_calendars c WHERE c.tenant_id=$1
                   UNION ALL SELECT 'business_calendar_versions', coalesce(jsonb_agg(to_jsonb(v)),'[]')
                     FROM platform.business_calendar_versions v WHERE v.tenant_id=$1`, [ctx.tenant])).rows;
                for (const name of [
                    'business_calendar_versions',
                    'business_calendars',
                ])
                    await bypass(`DELETE FROM platform.${name} WHERE tenant_id=$1`, [ctx.tenant]);
                try {
                    const answer = await read(full, agent_world_js_1.COMPANY).catch((error) => ({ kind: `threw: ${String(error)}` }));
                    strict_1.default.equal(answer.kind, 'unavailable', 'a company with no calendar made the read raise');
                }
                finally {
                    for (const { name, rows } of saved)
                        await bypass(`INSERT INTO platform.${name} SELECT * FROM jsonb_populate_recordset(NULL::platform.${name}, $1)`, [JSON.stringify(rows)]);
                }
                strict_1.default.equal((await read(full, agent_world_js_1.COMPANY)).kind, 'coverage');
            });
            await t.test('past its budget the read answers narrow, never a partial count', async () => {
                const seed = await draft('credit_note', '1', { company: second });
                await seed.issue();
                const s = shape(open_item_fixture_js_1.CREDIT);
                const stored = (await pool.query("SELECT attname AS name FROM pg_attribute WHERE attrelid=$1::regclass AND attnum>0 AND NOT attisdropped AND attgenerated='' ORDER BY attnum", [s.table])).rows.map((r) => r.name);
                const copied = stored.map((name) => name === s.recordName
                    ? 'gen_random_uuid()'
                    : name === s.numberName
                        ? `'CN-COPY-' || g`
                        : `h.${(0, pg_1.escapeIdentifier)(name)}`);
                await bypass(`INSERT INTO ${s.table} (${stored.map((n) => (0, pg_1.escapeIdentifier)(n)).join(',')})
                 SELECT ${copied.join(',')} FROM ${s.table} h, generate_series(1,10000) g WHERE h.${s.record}=$1`, [seed.recordId]);
                // Compare the kind alone: a failing diff of ten thousand rows
                // would exhaust the runner's memory before it reported.
                const answer = await read(full, second, { firstPageOnly: true });
                strict_1.default.ok(answer.kind === 'narrow', `a truncated population returned a count (${answer.kind})`);
            });
            await t.test('a narrower window is a smaller ask: the budget counts the window only', async () => {
                const seed = await draft('fee_note', '1', { company: dense });
                await seed.issue();
                const s = shape(open_item_fixture_js_1.NOTE);
                const dated = s.columnName(`${ns}field.custom_fee_note_document_date`);
                const stored = (await pool.query("SELECT attname AS name, format_type(atttypid,atttypmod) AS type FROM pg_attribute WHERE attrelid=$1::regclass AND attnum>0 AND NOT attisdropped AND attgenerated='' ORDER BY attnum", [s.table])).rows;
                const copied = stored.map(({ name, type }) => name === s.recordName
                    ? 'gen_random_uuid()'
                    : name === s.numberName
                        ? `'FN-COPY-' || g`
                        : name === dated
                            ? `CAST('2021-01-01' AS ${type})`
                            : `h.${(0, pg_1.escapeIdentifier)(name)}`);
                await bypass(`INSERT INTO ${s.table} (${stored.map((c) => (0, pg_1.escapeIdentifier)(c.name)).join(',')})
                 SELECT ${copied.join(',')} FROM ${s.table} h, generate_series(1,10000) g WHERE h.${s.record}=$1`, [seed.recordId]);
                // Compare kinds first: a failing diff of ten thousand rows
                // would exhaust the runner's memory before it reported.
                const day = await read(full, dense, {
                    from: '2020-05-03',
                    to: '2020-05-03',
                    firstPageOnly: true,
                });
                strict_1.default.ok(day.kind === 'coverage', `a one-day window answered ${day.kind}: the budget counted documents outside it`);
                strict_1.default.equal(counted(day, 'posted'), 1);
                strict_1.default.equal(missing(day), 0);
                const whole = await read(full, dense, { firstPageOnly: true });
                strict_1.default.ok(whole.kind === 'narrow', `the whole window past its budget answered ${whole.kind}`);
            });
            await t.test('TRAIN-8 (CLOSE-1 landing 5): Close reads the real count: every missing document is an exception bound by the digest', async () => {
                // CLOSE-1's findings (0152 ledger_close_findings) over THIS
                // world's real count, where documents are missing: the count,
                // the exception keys and the digest Close compares with the
                // person's acknowledgement come from the real answer's
                // missing[].count and rows[].seek.
                const day = offset(0);
                const client = await pool.connect();
                try {
                    await client.query("SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false),set_config('north_star.principal_id',$3,false)", [...scope, full]);
                    const ask = [agent_world_js_1.COMPANY, ctx.release, ctx.fence, await epoch()];
                    const raw = (await client.query('SELECT platform.ledger_posting_coverage($1,$2,$3,$4,$5::date,$6::date,NULL,50) AS answer', [...ask, FROM, day])).rows[0].answer;
                    strict_1.default.equal(raw?.kind, 'coverage', JSON.stringify(raw));
                    const count = raw.missing.reduce((n, m) => n + m.count, 0);
                    strict_1.default.ok(count >= 1 && count <= 50, `the world has ${count} missing documents; the test needs 1 to 50`);
                    const keys = raw.rows.map((row) => row.seek);
                    strict_1.default.equal(keys.length, count, 'the real count and its listed missing documents disagree');
                    for (const key of keys)
                        strict_1.default.ok(Array.isArray(key) && key.length === 2, `a real seek key is not the two-part key Close binds: ${JSON.stringify(key)}`);
                    const findings = (await client.query('SELECT north_star_internal.ledger_close_findings($1,$2,$3,$4,NULL,$5::date,$6::date) AS findings', [...ask, FROM, day])).rows[0].findings;
                    strict_1.default.equal(findings.coverage, 'known', `Close did not read the real count as known: ${JSON.stringify(findings)}`);
                    strict_1.default.equal(findings.exceptionCount, count);
                    strict_1.default.deepEqual(findings.exceptions, keys, 'Close did not list the real missing documents as its exceptions');
                    const expected = (await client.query("SELECT encode(sha256(convert_to(jsonb_build_object('company',$1::uuid,'from',$2::date,'through',$3::date,'exceptions',$4::jsonb)::text,'UTF8')),'hex') AS digest", [agent_world_js_1.COMPANY, FROM, day, JSON.stringify(keys)])).rows[0].digest;
                    strict_1.default.equal(findings.digest, expected, 'the digest Close asks the person to acknowledge does not bind the real exception keys');
                }
                finally {
                    await client.query('RESET ALL').catch(() => undefined);
                    client.release();
                }
            });
        }
        finally {
            await reader.end();
            await runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
