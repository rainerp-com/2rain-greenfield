"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-commercial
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
const billing_drafts_world_js_1 = require("../helpers/billing-drafts-world.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const ledger_closed_through_fixture_js_1 = require("../helpers/ledger-closed-through-fixture.js");
(0, node_test_1.default)('G12 untaxed receivable issue and void', { timeout: 1_800_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('open-item-posting', async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const tenantSlug = 'open-item-posting';
        const runtime = await (0, composed_application_runtime_js_1.createComposedApplicationRuntime)({
            capabilityOperationExecutorFactories: [
                inventory_posting_capability_executor_js_1.INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY,
                receiving_capability_executor_js_1.RECEIVING_CAPABILITY_EXECUTOR_FACTORY,
                ...open_item_capability_executor_js_1.OPEN_ITEM_CAPABILITY_EXECUTOR_FACTORIES,
            ],
            compiledApplication: (0, open_item_fixture_js_1.openItemApplication)({ posting: true }),
            databaseUrl,
            tenantSlug,
            migrationsDirectory: customization_fixture_js_1.migrationsDirectory,
            inventoryScopeProvisioning: composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE,
            localDemoIdentity: true,
            providerErrorMappings: inventory_provider_error_mappings_js_1.INVENTORY_PROVIDER_ERROR_MAPPINGS,
            writeInvariants: inventory_write_invariants_js_1.INVENTORY_WRITE_INVARIANTS,
        });
        try {
            const world = (0, agent_world_js_1.worldOver)(runtime, String(connection.database), databaseUrl, tenantSlug);
            const ctx = (await pool.query('SELECT p.tenant_id AS tenant,p.environment_id AS environment FROM platform.active_release_pointers p JOIN platform.tenants tn ON tn.id=p.tenant_id WHERE tn.slug=$1', [tenantSlug])).rows[0];
            const scope = [ctx.tenant, ctx.environment];
            const ns = 'northstar.app:';
            const role = (name) => `northstar.ledger:role.${name}`;
            const party = (0, node_crypto_1.randomUUID)();
            const second = (0, node_crypto_1.randomUUID)();
            const ok = async (pending) => {
                const result = await pending;
                strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
                return result;
            };
            const resultOf = (pending) => pending.then((result) => result.outcome === 'succeeded'
                ? 'succeeded'
                : JSON.stringify(result), (error) => String(error));
            await ok(world.invoke('custom_account_create', {
                recordId: party,
                values: { [`${ns}field.custom_account_name`]: 'Account' },
                relations: {},
            }));
            await ok(world.invoke('legal_entity_create', {
                recordId: second,
                relations: {},
                values: {
                    [`${ns}field.legal_entity_name`]: 'Second company',
                    [`${ns}field.legal_entity_code`]: 'G12B',
                    [`${ns}field.legal_entity_is_default`]: false,
                    [`${ns}field.legal_entity_status`]: `${ns}option.legal_entity_status_active`,
                },
            }));
            for (const company of [agent_world_js_1.COMPANY, second]) {
                await pool.query('INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,$4)', [...scope, company, '2000-01-01']);
                await pool.query('INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3)', [...scope, company]);
                for (const [code, kind] of [
                    ['1100', 'receivable'],
                    ['1050', 'undeposited_funds'],
                    ['4000', 'revenue'],
                    ['4100', 'other_income'],
                ])
                    await pool.query('INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$4)', [...scope, company, code, role(kind)]);
            }
            const draft = async (kind, lines, options = {}) => {
                const company = options.company ?? agent_world_js_1.COMPANY;
                const field = (suffix) => `${ns}field.custom_${kind}_${suffix}`;
                const recordId = (0, node_crypto_1.randomUUID)();
                await ok(world.invoke(`custom_${kind}_create`, {
                    recordId,
                    legalEntityId: company,
                    values: {
                        [field('name')]: 'Document',
                        [field('currency')]: 'CAD',
                        ...(options.day !== null && {
                            [field('document_date')]: options.day ?? '2020-05-03',
                        }),
                        ...(kind === 'receipt' && {
                            [field('amount')]: lines[0][0],
                        }),
                    },
                    relations: { [`${ns}relation.custom_${kind}_account`]: party },
                }));
                const ids = [];
                if (kind !== 'receipt')
                    for (const [amount, chosen] of lines) {
                        const id = (0, node_crypto_1.randomUUID)();
                        await ok(world.invoke(`custom_${kind}_lines_create`, {
                            recordId: id,
                            legalEntityId: company,
                            values: {
                                [field('lines_line_number')]: String(ids.length + 1),
                                [field('lines_amount')]: amount,
                                ...(chosen !== null && { [field('lines_item')]: chosen }),
                            },
                            relations: {
                                [`${ns}relation.custom_${kind}_lines_parent`]: recordId,
                            },
                        }));
                        ids.push({ recordId: id, revision: 1 });
                    }
                const key = (0, node_crypto_1.randomUUID)();
                return {
                    recordId,
                    issue: async (total) => world.invoke(`custom_${kind}_action_issue`, {
                        recordId,
                        expectedRevision: 1,
                        arguments: {
                            total,
                            postingDigest: (await (0, billing_drafts_world_js_1.previewPosting)(pool, world, `custom_${kind}_action_issue`, recordId, company)).postingDigest,
                            ...(kind !== 'receipt' && {
                                lineSetDigest: (0, index_js_1.openItemLineSetDigest)(ids),
                            }),
                        },
                    }, { idempotencyKey: key }),
                    withdraw: () => world.invoke(`custom_${kind}_action_void`, {
                        recordId,
                        expectedRevision: 2,
                        arguments: {},
                    }),
                };
            };
            const journal = async (recordId, reason = 'openItem.issue') => (await pool.query(`SELECT l.account_id AS account,l.role_id AS role,l.side,l.amount::text,x.company_id AS company,x.accounting_date::text AS day
           FROM platform.ledger_entries x JOIN platform.ledger_lines l USING(tenant_id,environment_id,entry_id)
           WHERE x.tenant_id=$1 AND x.environment_id=$2 AND x.record_id=$3 AND x.reason_code=$4 AND x.entry_kind='posting' ORDER BY l.line_number`, [...scope, recordId, reason])).rows;
            const disp = async (id, reason = 'openItem.issue') => (await pool.query('SELECT not_posted FROM platform.open_item_post_dispositions WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 AND reason_code=$4', [...scope, id, reason])).rows;
            const income = role('revenue');
            await t.test('retry and a later revision share one issue backstop', async () => {
                const doc = await draft('fee_note', [
                    ['4', income],
                    ['3', role('other_income')],
                    ['0', income],
                ]);
                await ok(doc.issue('7'));
                await ok(doc.issue('7'));
                strict_1.default.deepEqual((await journal(doc.recordId)).map((l) => [
                    l.role,
                    l.side,
                    l.amount,
                    l.day,
                ]), [
                    [role('other_income'), 'C', '300', '2020-05-03'],
                    [role('receivable'), 'D', '700', '2020-05-03'],
                    [income, 'C', '400', '2020-05-03'],
                ]);
                const client = await pool.connect();
                try {
                    await client.query('BEGIN');
                    await strict_1.default.rejects(client.query(`INSERT INTO platform.ledger_entries SELECT (jsonb_populate_record(NULL::platform.ledger_entries,
            to_jsonb(x)||jsonb_build_object('entry_id',gen_random_uuid(),'source_header_revision',9,'entry_number',999999))).*
            FROM platform.ledger_entries x WHERE record_id=$1`, [doc.recordId]), /ledger_entries_open_item_key/u, 'the journal accepted a second issue');
                }
                finally {
                    await client.query('ROLLBACK');
                    client.release();
                }
            });
            await t.test('void restores the original lines after an account retires', async () => {
                const doc = await draft('fee_note', [['2', income]], {
                    company: second,
                });
                await ok(doc.issue('2'));
                const before = await journal(doc.recordId);
                strict_1.default.ok(before.length === 2 &&
                    before.every((l) => l.company === second));
                await pool.query('UPDATE platform.ledger_accounts SET active=false WHERE company_id=$1 AND kind_role_id=$2', [second, income]);
                try {
                    await ok(doc.withdraw());
                    const after = await journal(doc.recordId, 'openItem.void');
                    strict_1.default.deepEqual(after.map((l) => [l.account, l.role, l.side, l.amount]), before.map((l) => [
                        l.account,
                        l.role,
                        l.side === 'D' ? 'C' : 'D',
                        l.amount,
                    ]), 'void did not mirror every stored issue line');
                    strict_1.default.ok(after.every((l) => l.day >= before[0].day));
                }
                finally {
                    await pool.query('UPDATE platform.ledger_accounts SET active=true WHERE company_id=$1 AND kind_role_id=$2', [second, income]);
                }
            });
            await t.test('a disposition cannot attach another company’s journal', async () => {
                const doc = await draft('receipt', [['5', null]], {
                    company: second,
                });
                await pool.query(`CREATE FUNCTION public.g12_other_company() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW.company_id := '${agent_world_js_1.COMPANY}'; RETURN NEW; END $$`);
                await pool.query('CREATE TRIGGER g12_other_company BEFORE INSERT ON platform.open_item_post_dispositions FOR EACH ROW EXECUTE FUNCTION public.g12_other_company()');
                try {
                    strict_1.default.notEqual(await resultOf(doc.issue('5')), 'succeeded', 'a disposition pointed at another company’s entry');
                    strict_1.default.deepEqual(await journal(doc.recordId), []);
                }
                finally {
                    await pool.query('DROP TRIGGER g12_other_company ON platform.open_item_post_dispositions');
                }
                await ok(doc.issue('5'));
                strict_1.default.deepEqual((await journal(doc.recordId)).map((line) => line.company), [second, second]);
            });
            await t.test('the stored subtotal reconciles before balanced legs are accepted', async () => {
                const h = (await pool.query(`SELECT h->>'physicalTableName' AS table,c->>'physicalName' AS column FROM platform.tenant_release_projection_links p
           JOIN platform.tenant_release_chunk_links k USING(tenant_id,environment_id,release_id,projection_instance_id)
           JOIN platform.release_artifact_blobs b ON b.content_hash=k.chunk_hash
           CROSS JOIN LATERAL jsonb_array_elements(convert_from(b.canonical_bytes,'UTF8')::jsonb->'entities') h
           CROSS JOIN LATERAL jsonb_array_elements(h->'columns') c
           WHERE p.tenant_id=$1 AND p.environment_id=$2 AND p.projection_family_id='northstar.compiler:projection-family.storage-target'
           AND h->>'entityId'=$3 AND c->>'canonicalFieldId'=$4 LIMIT 1`, [...scope, open_item_fixture_js_1.NOTE, (0, open_item_fixture_js_1.note)('subtotal')])).rows[0];
                const doc = await draft('fee_note', [['2', income]]);
                const table = `north_star_module.${(0, pg_1.escapeIdentifier)(h.table)}`;
                await pool.query(`CREATE FUNCTION public.g12_change_subtotal() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW.${(0, pg_1.escapeIdentifier)(h.column)} := 99; RETURN NEW; END $$`);
                await pool.query(`CREATE TRIGGER g12_change_subtotal BEFORE UPDATE ON ${table} FOR EACH ROW EXECUTE FUNCTION public.g12_change_subtotal()`);
                try {
                    strict_1.default.match(await resultOf(doc.issue('2')), /openItemPost\.unbalanced/u, 'an inconsistent subtotal produced a balanced journal');
                    strict_1.default.deepEqual(await journal(doc.recordId), []);
                }
                finally {
                    await pool.query(`DROP TRIGGER g12_change_subtotal ON ${table}`);
                }
            });
            await t.test('closed books name the closed-through date on issue and void', async () => {
                const doc = await draft('receipt', [['5', null]]);
                await ok(doc.issue('5'));
                const zero = await draft('receipt', [['0', null]]);
                await (0, ledger_closed_through_fixture_js_1.setClosedThroughAsOwner)(pool, "UPDATE platform.ledger_companies SET closed_through='2099-12-31' WHERE company_id=$1", [agent_world_js_1.COMPANY]);
                try {
                    strict_1.default.match(await resultOf(zero.issue('0')), /ledger\.closedBooks.*2099-12-31/u, 'closed books admitted a zero issue');
                    strict_1.default.match(await resultOf(doc.withdraw()), /ledger\.closedBooks.*2099-12-31/u);
                    strict_1.default.deepEqual(await journal(doc.recordId, 'openItem.void'), []);
                }
                finally {
                    await (0, ledger_closed_through_fixture_js_1.setClosedThroughAsOwner)(pool, 'UPDATE platform.ledger_companies SET closed_through=NULL WHERE company_id=$1', [agent_world_js_1.COMPANY]);
                }
            });
            await t.test('the grant refuses a missing disposition at commit', async () => {
                const doc = await draft('receipt', [['7', null]]);
                await pool.query('CREATE FUNCTION public.g12_skip_disposition() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NULL; END $$');
                await pool.query('CREATE TRIGGER g12_skip BEFORE INSERT ON platform.open_item_post_dispositions FOR EACH ROW EXECUTE FUNCTION public.g12_skip_disposition()');
                try {
                    strict_1.default.match(await resultOf(doc.issue('7')), /openItemPost\.missingDisposition/u, 'a grant committed without its disposition');
                    strict_1.default.deepEqual(await journal(doc.recordId), []);
                }
                finally {
                    await pool.query('DROP TRIGGER g12_skip ON platform.open_item_post_dispositions');
                }
            });
            await t.test('unapplied receipts credit receivable and a credit note reverses the charge', async () => {
                const cash = await draft('receipt', [['9', null]]);
                await ok(cash.issue('9'));
                strict_1.default.deepEqual((await journal(cash.recordId)).map((l) => [
                    l.role,
                    l.side,
                    l.amount,
                ]), [
                    [role('receivable'), 'C', '900'],
                    [role('undeposited_funds'), 'D', '900'],
                ]);
                const credit = await draft('credit_note', [['3', null]]);
                await ok(credit.issue('3'));
                strict_1.default.deepEqual((await journal(credit.recordId)).map((l) => [
                    l.role,
                    l.side,
                    l.amount,
                ]), [
                    [role('receivable'), 'C', '300'],
                    [income, 'D', '300'],
                ]);
                await ok(credit.withdraw());
                await ok(cash.withdraw());
            });
            await t.test('role, business date, zero and books-start dispositions', async () => {
                for (const chosen of [
                    null,
                    role('receivable'),
                    role('tax_payable'),
                ]) {
                    const doc = await draft('fee_note', [['2', chosen]]);
                    strict_1.default.match(await resultOf(doc.issue('2')), /openItemPost\.lineRoleInvalid/u);
                }
                for (const [day, reason] of [
                    [null, 'documentDateMissing'],
                    ['2099-12-31', 'forwardDate'],
                    ['1999-12-31', 'beforeBooksStart'],
                ]) {
                    const doc = await draft('receipt', [['2', null]], { day });
                    strict_1.default.match(await resultOf(doc.issue('2')), new RegExp(reason, 'u'));
                }
                const zero = await draft('receipt', [['0', null]]);
                await ok(zero.issue('0'));
                strict_1.default.deepEqual(await disp(zero.recordId), [
                    { not_posted: 'zeroTotal' },
                ]);
                strict_1.default.deepEqual(await journal(zero.recordId), []);
                await pool.query('UPDATE platform.ledger_companies SET books_start=NULL WHERE company_id=$1', [second]);
                const old = await draft('receipt', [['5', null]], {
                    company: second,
                });
                try {
                    await ok(old.issue('5'));
                    strict_1.default.deepEqual(await disp(old.recordId), [
                        { not_posted: 'booksNotStarted' },
                    ]);
                }
                finally {
                    await pool.query("UPDATE platform.ledger_companies SET books_start='2000-01-01' WHERE company_id=$1", [second]);
                }
                strict_1.default.match(await resultOf(old.withdraw()), /openItemPost\.voidBeforeBooks/u);
                const target = await draft('fee_note', [['5', income]], {
                    company: second,
                });
                await ok(target.issue('5'));
                strict_1.default.match(await resultOf(world.invoke('custom_receipt_application_create', {
                    recordId: old.recordId,
                    expectedRevision: 2,
                    arguments: {
                        lines: [
                            {
                                applicationId: (0, node_crypto_1.randomUUID)(),
                                target: target.recordId,
                                amount: '5.00',
                            },
                        ],
                    },
                })), /openItemPost\.carryInRequired/u, 'mixed application ends committed');
            });
        }
        finally {
            await runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
