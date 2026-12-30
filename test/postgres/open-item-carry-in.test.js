"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-420 (estimate 178 s)
/**
 * OO-1 CARRYIN-KERNEL (OPENING-OPEN-ITEMS note §3-§6, design read amendments
 * 1-10): the SQL kernel of the carry-in, on the tenant-declared fee note and
 * receipt (no first-party type). The executor is OO-2b's, so each carry-in
 * here is the executor's transaction written by hand: the record is made open
 * with the legacy number and the outstanding amount, the carry-in grant is
 * consumed, and `platform.open_item_carry_in` posts. The grant's receipt
 * check (a trust invocation row, the gateway's) is switched off in this
 * database only; every other deferred check runs. Issue, apply and void go
 * through the real executors. Books start 2026-01-15, so C = 2026-01-14.
 */
require("../helpers/use-orders-design.js");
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
const CARRY_IN_CAPABILITY = 'northstar.openitem:capability.open_item_carry_in';
const C = '2026-01-14';
const role = (name) => `northstar.ledger:role.${name}`;
const ns = 'northstar.app:';
(0, node_test_1.default)('OO-1 the carry-in kernel', { timeout: 1_800_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('open-item-carry-in', async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const tenantSlug = 'open-item-carry-in';
        const runtime = await (0, composed_application_runtime_js_1.createComposedApplicationRuntime)({
            capabilityOperationExecutorFactories: [
                inventory_posting_capability_executor_js_1.INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY,
                receiving_capability_executor_js_1.RECEIVING_CAPABILITY_EXECUTOR_FACTORY,
                ...open_item_capability_executor_js_1.OPEN_ITEM_CAPABILITY_EXECUTOR_FACTORIES,
            ],
            compiledApplication: (0, open_item_fixture_js_1.openItemApplication)({
                posting: true,
                carryIn: 'originalGross',
                carryInReceipt: true,
            }),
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
            const ctx = (await pool.query('SELECT p.tenant_id AS tenant,p.environment_id AS environment,p.release_id AS release FROM platform.active_release_pointers p JOIN platform.tenants tn ON tn.id=p.tenant_id WHERE tn.slug=$1', [tenantSlug])).rows[0];
            const scope = [ctx.tenant, ctx.environment];
            await pool.query('ALTER TABLE platform.open_item_approval_grants DISABLE TRIGGER open_item_approval_grants_receipt');
            const party = (0, node_crypto_1.randomUUID)();
            const supplier = (0, node_crypto_1.randomUUID)();
            const second = (0, node_crypto_1.randomUUID)();
            const ok = async (pending) => {
                const result = await pending.catch((error) => {
                    throw new Error(`${String(error)}; cause: ${String(error.cause?.message ?? error.cause)}`);
                });
                strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
                return result;
            };
            const resultOf = (pending) => pending.then((result) => result === undefined ||
                result.outcome === 'succeeded'
                ? 'succeeded'
                : JSON.stringify(result), (error) => String(error));
            for (const [id, name] of [
                [party, 'Customer'],
                [supplier, 'Other customer'],
            ])
                await ok(world.invoke('custom_account_create', {
                    recordId: id,
                    values: { [`${ns}field.custom_account_name`]: name },
                    relations: {},
                }));
            await ok(world.invoke('legal_entity_create', {
                recordId: second,
                relations: {},
                values: {
                    [`${ns}field.legal_entity_name`]: 'Second company',
                    [`${ns}field.legal_entity_code`]: 'OO1B',
                    [`${ns}field.legal_entity_is_default`]: false,
                    [`${ns}field.legal_entity_status`]: `${ns}option.legal_entity_status_active`,
                },
            }));
            const accounts = new Map();
            for (const [company, start] of [
                [agent_world_js_1.COMPANY, '2026-01-15'],
                [second, null],
            ]) {
                await pool.query('INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,$4)', [...scope, company, start]);
                await pool.query('INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3)', [...scope, company]);
                for (const [code, kind] of [
                    ['1100', 'receivable'],
                    ['1050', 'undeposited_funds'],
                    ['4000', 'revenue'],
                    ['3900', 'opening_balance'],
                    ['2350', 'customer_credit'],
                ]) {
                    const id = (0, node_crypto_1.randomUUID)();
                    accounts.set(`${company}:${kind}`, id);
                    await pool.query('INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,$4,$5,$6,true,$5)', [...scope, company, id, code, role(kind)]);
                }
            }
            const account = (company, kind) => accounts.get(`${company}:${kind}`);
            // The storage and binding the kernel reads, read the same way.
            const projection = async (family, release = ctx.release, tenant = scope, db = pool) => (await db.query("SELECT set_config('north_star.tenant_id',$3,false),set_config('north_star.environment_id',$4,false),north_star_internal.ledger_release_projection($1,$2) AS p", [
                release,
                `northstar.compiler:projection-family.${family}`,
                ...tenant,
            ])).rows[0].p;
            const storage = (await projection('storage-target'));
            const catalog = (await projection('operation-catalog'));
            // The tenant the helpers below act in (the payable tenant swaps in once).
            let active = {
                scope,
                release: ctx.release,
                world,
                storage,
                catalog,
                pool,
            };
            const layout = (entityId, operationId) => {
                const entity = active.storage.entities.find((e) => e.entityId === entityId);
                const item = active.catalog.operations.find((o) => o.operationId === operationId).openItem.item;
                const column = (fieldId) => (0, pg_1.escapeIdentifier)(entity.columns.find((c) => c.canonicalFieldId === fieldId)
                    .physicalName);
                return { table: entity.physicalTableName, item, column };
            };
            const kinds = {
                fee_note: { entity: open_item_fixture_js_1.NOTE, operation: open_item_fixture_js_1.CARRY_IN_NOTE },
                receipt: { entity: open_item_fixture_js_1.RECEIPT, operation: open_item_fixture_js_1.CARRY_IN_RECEIPT },
            };
            /** A draft fee note or receipt (no lines), through the generic create. */
            const draft = async (kind, options = {}) => {
                const recordId = (0, node_crypto_1.randomUUID)();
                const field = (suffix) => `${ns}field.custom_${kind}_${suffix}`;
                await ok(active.world.invoke(`custom_${kind}_create`, {
                    recordId,
                    legalEntityId: options.company ?? agent_world_js_1.COMPANY,
                    values: {
                        [field('name')]: 'Old item',
                        [field('currency')]: 'CAD',
                        [field('document_date')]: options.day ?? '2025-11-20',
                        ...(kind === 'receipt' && {
                            [field('amount')]: options.amount ?? '0',
                        }),
                    },
                    relations: {
                        [`${ns}relation.custom_${kind}_account`]: options.counterparty ?? party,
                    },
                }));
                return recordId;
            };
            /**
             * The executor's carry-in transaction, by hand: make the record
             * open with the old facts (create) or touch it (adopt), consume
             * one carry-in grant, post. Returns the record ID.
             */
            const carry = async (input) => {
                const kind = input.kind ?? 'fee_note';
                const mode = input.mode ?? 'create';
                const recordId = input.recordId ??
                    (await draft(kind, {
                        company: input.company,
                        day: input.day,
                        counterparty: input.counterparty,
                    }));
                const { table, item, column } = layout(kinds[kind].entity, kinds[kind].operation);
                if (input.line)
                    await ok(active.world.invoke('custom_fee_note_lines_create', {
                        recordId: (0, node_crypto_1.randomUUID)(),
                        legalEntityId: input.company ?? agent_world_js_1.COMPANY,
                        values: {
                            [`${ns}field.custom_fee_note_lines_line_number`]: '1',
                            [`${ns}field.custom_fee_note_lines_amount`]: '5',
                            [`${ns}field.custom_fee_note_lines_item`]: role('revenue'),
                        },
                        relations: {
                            [`${ns}relation.custom_fee_note_lines_parent`]: recordId,
                        },
                    }));
                const client = input.client ?? (await active.pool.connect());
                try {
                    await client.query('BEGIN');
                    const principal = (0, node_crypto_1.randomUUID)();
                    await client.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)", [...active.scope, principal]);
                    const revision = (await client.query(`UPDATE north_star_module.${(0, pg_1.escapeIdentifier)(table)} SET revision=revision+1${mode === 'create'
                        ? `,${column(item.stateFieldId)}=$4,${column(item.numberFieldId)}=$5,${column(item.totalFieldId)}=$6::numeric,${column(item.subtotalFieldId)}=$6::numeric,${column(item.balanceFieldId)}=$6::numeric,${column(item.appliedFieldId)}=0${input.gross === undefined
                            ? ''
                            : `,${column(open_item_fixture_js_1.NOTE_ORIGINAL_GROSS)}=$7::numeric`}`
                        : ''} WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 RETURNING revision::text`, [
                        ...active.scope,
                        recordId,
                        ...(mode === 'create'
                            ? [
                                item.states.open,
                                input.legacy ?? `OLD-${recordId.slice(0, 8)}`,
                                input.amount,
                                ...(input.gross === undefined ? [] : [input.gross]),
                            ]
                            : []),
                    ])).rows[0].revision;
                    if (input.total !== undefined)
                        await client.query(`UPDATE north_star_module.${(0, pg_1.escapeIdentifier)(table)} SET ${column(item.totalFieldId)}=$4::numeric WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3`, [...active.scope, recordId, input.total]);
                    const grant = (0, node_crypto_1.randomUUID)();
                    await client.query(`INSERT INTO platform.open_item_approval_grants(tenant_id,environment_id,grant_id,capability_id,principal_id,
                   human_id,release_id,fence,operation_id,request_key,input,channel)
                 VALUES ($1,$2,$3,$4,$5,$5,$6,1,$7,gen_random_uuid(),$8,'UI')`, [
                        ...active.scope,
                        grant,
                        CARRY_IN_CAPABILITY,
                        principal,
                        active.release,
                        kinds[kind].operation,
                        JSON.stringify({
                            recordId,
                            expectedRevision: Number(revision) - 1,
                            arguments: {
                                mode: input.grantMode ?? mode,
                                outstanding: input.confirmed ?? input.amount,
                                ...(input.sourceKey && { sourceKey: input.sourceKey }),
                            },
                            ...input.extra,
                        }),
                    ]);
                    await client.query('UPDATE platform.open_item_approval_grants SET consumed_at=clock_timestamp(),invocation_id=gen_random_uuid(),consumed_xact=pg_current_xact_id() WHERE grant_id=$1', [grant]);
                    await input.prepare?.(client, recordId);
                    await client.query('SELECT platform.open_item_carry_in($1,$2,$3,$4)', [grant, active.release, kinds[kind].operation, recordId]);
                    await input.beforeCommit?.(client);
                    await client.query('COMMIT');
                    return recordId;
                }
                catch (error) {
                    await client.query('ROLLBACK').catch(() => undefined);
                    throw error;
                }
                finally {
                    if (!input.client)
                        client.release();
                }
            };
            const refused = (input) => resultOf(carry(input));
            const lines = async (recordId, reason) => (await active.pool.query(`SELECT l.role_id AS role,l.side,l.amount::text,x.accounting_date::text AS day,x.entry_kind AS kind,x.company_id AS company
                   FROM platform.ledger_entries x JOIN platform.ledger_lines l USING(tenant_id,environment_id,entry_id)
                  WHERE x.tenant_id=$1 AND x.environment_id=$2 AND x.record_id=$3 AND x.reason_code=$4 ORDER BY l.line_number`, [...active.scope, recordId, reason])).rows;
            /** Signed balance of the role's accounts in the company through a day, in minor units. */
            const balance = async (company, kind, through = '9999-12-31') => (await active.pool.query(`SELECT coalesce(sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END),0)::text AS b
                   FROM platform.ledger_lines l JOIN platform.ledger_entries x USING(tenant_id,environment_id,entry_id)
                  WHERE l.tenant_id=$1 AND l.environment_id=$2 AND l.company_id=$3 AND l.role_id=$4 AND x.accounting_date<=$5`, [...active.scope, company, role(kind), through])).rows[0].b;
            const entryCount = async () => (await active.pool.query('SELECT count(*)::text AS n FROM platform.ledger_entries WHERE tenant_id=$1 AND environment_id=$2', active.scope)).rows[0].n;
            const revisionOf = async (kind, recordId) => Number((await active.pool.query(`SELECT revision::text FROM north_star_module.${(0, pg_1.escapeIdentifier)(layout(kinds[kind].entity, kinds[kind].operation).table)} WHERE record_id=$1`, [recordId])).rows[0].revision);
            const voidOf = async (kind, recordId) => active.world.invoke(`custom_${kind}_action_void`, {
                recordId,
                expectedRevision: await revisionOf(kind, recordId),
                arguments: {},
            });
            /** A direct writer call, as the kernel's own callers make it. */
            const write = (kind, day, legs, provenance, company = agent_world_js_1.COMPANY) => resultOf((async () => {
                const client = await pool.connect();
                try {
                    await client.query('BEGIN');
                    await client.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)", scope);
                    await client.query('SELECT north_star_internal.ledger_write_entry($1,$2,$3,$4,$5,$6,$7,NULL)', [
                        ctx.release,
                        company,
                        kind,
                        JSON.stringify({ civil: day }),
                        'CAD',
                        JSON.stringify(legs.map(([accountId, roleId, side, amount]) => ({
                            accountId,
                            roleId,
                            side,
                            amount,
                        }))),
                        JSON.stringify({
                            operationReceiptId: (0, node_crypto_1.randomUUID)(),
                            entryOrdinal: 1,
                            ...provenance,
                        }),
                    ]);
                }
                finally {
                    await client.query('ROLLBACK');
                    client.release();
                }
            })());
            await t.test('a carried invoice posts one opening entry dated C against opening balance equity', async () => {
                const invoice = await carry({
                    legacy: 'INV-71',
                    amount: '120.00',
                    gross: '150.00',
                    sourceKey: 'old:INV-71',
                });
                strict_1.default.deepEqual((await lines(invoice, 'openItem.carryIn')).map((l) => [
                    l.role,
                    l.side,
                    l.amount,
                    l.day,
                    l.kind,
                ]), [
                    [role('opening_balance'), 'C', '12000', C, 'opening'],
                    [role('receivable'), 'D', '12000', C, 'opening'],
                ], 'a carry-in must post exactly two lines, no tax leg');
                const stored = (await pool.query('SELECT mode,legacy_number,outstanding::text,legacy_gross::text,document_date::text,source_key FROM platform.open_item_carry_ins WHERE record_id=$1', [invoice])).rows;
                strict_1.default.deepEqual(stored, [
                    {
                        mode: 'create',
                        legacy_number: 'INV-71',
                        outstanding: '12000',
                        legacy_gross: '15000',
                        document_date: '2025-11-20',
                        source_key: 'old:INV-71',
                    },
                ]);
                // Credit side: an unapplied customer payment.
                const payment = await carry({
                    kind: 'receipt',
                    legacy: 'PMT-9',
                    amount: '25.00',
                });
                strict_1.default.deepEqual((await lines(payment, 'openItem.carryIn')).map((l) => [
                    l.role,
                    l.side,
                    l.amount,
                ]), [
                    [role('opening_balance'), 'D', '2500'],
                    [role('receivable'), 'C', '2500'],
                ].sort((a, b) => (a[0] < b[0] ? -1 : 1)));
                strict_1.default.equal(await balance(agent_world_js_1.COMPANY, 'receivable', C), '9500');
                // Exact money: the largest safe amount persists to the cent.
                const big = await carry({
                    legacy: 'INV-BIG',
                    amount: '90071992547409.93',
                });
                strict_1.default.equal((await lines(big, 'openItem.carryIn'))[0].amount, '9007199254740993');
            });
            await t.test('refusals leave no record, entry or carry-in', async () => {
                const before = await entryCount();
                for (const [input, expected] of [
                    [{ amount: '120.005' }, /openItemCarryIn\.amountMismatch/u],
                    [{ amount: '0' }, /amountNotPositive/u],
                    [{ amount: '160.00', gross: '150.00' }, /exceedsGross/u],
                    [{ amount: '10.00', day: '2026-01-15' }, /dateNotBeforeStart/u],
                    [{ amount: '10.00', confirmed: '10.01' }, /amountMismatch/u],
                    [{ legacy: 'inv-71', amount: '1.00' }, /legacyNumberTaken/u],
                    [{ amount: '1.00', sourceKey: 'old:INV-71' }, /sourceKeyTaken/u],
                    // Finding 4: a trailing space is not another invoice.
                    [{ legacy: 'INV-71 ', amount: '1.00' }, /legacyNumberTaken/u],
                    [{ legacy: 'X'.repeat(121), amount: '1.00' }, /numberTooLong/u],
                    [{ amount: '1.00', sourceKey: '   ' }, /sourceKeyInvalid/u],
                    [{ amount: '1.00', grantMode: 'replace' }, /modeInvalid/u],
                    // A create's total is its balance (D2).
                    [{ amount: '10.00', total: '15.00' }, /figuresInvalid/u],
                    // A carried item has no lines.
                    [{ amount: '5.00', line: true }, /linesRefused/u],
                ])
                    strict_1.default.match(await refused(input), expected, JSON.stringify(input));
                strict_1.default.equal(await entryCount(), before);
            });
            await t.test('the writer admits a control account on an opening entry only for a carry-in, dated C, against opening equity', async () => {
                const before = await entryCount();
                const ar = account(agent_world_js_1.COMPANY, 'receivable');
                const equity = account(agent_world_js_1.COMPANY, 'opening_balance');
                // Red 2: an opening draft (no carry-in) on the AR account.
                strict_1.default.match(await write('opening', C, [
                    [ar, role('receivable'), 'D', 500],
                    [equity, role('opening_balance'), 'C', 500],
                ], {}), /ledger\.controlRoleRefused/u, 'an opening draft touched the receivable control account');
                // Amendment 10: a customer-subledger account that is not the receivable.
                strict_1.default.match(await write('opening', C, [
                    [
                        account(agent_world_js_1.COMPANY, 'customer_credit'),
                        role('customer_credit'),
                        'C',
                        500,
                    ],
                    [equity, role('opening_balance'), 'D', 500],
                ], {
                    reasonCode: 'openItem.carryIn',
                    sourceTypeId: open_item_fixture_js_1.NOTE,
                    recordId: (0, node_crypto_1.randomUUID)(),
                }), /ledger\.controlRoleRefused/u, 'a carry-in touched a control account whose role is not receivable or payable');
                strict_1.default.match(await write('opening', C, [
                    [ar, role('receivable'), 'D', 500],
                    [account(agent_world_js_1.COMPANY, 'revenue'), role('revenue'), 'C', 500],
                ], {
                    reasonCode: 'openItem.carryIn',
                    sourceTypeId: open_item_fixture_js_1.NOTE,
                    recordId: (0, node_crypto_1.randomUUID)(),
                }), /ledger\.carryInCounterRefused/u, 'a carry-in counted revenue a second time');
                // Red 3: an opening entry dated other than C.
                strict_1.default.match(await write('opening', '2025-03-01', [
                    [account(agent_world_js_1.COMPANY, 'revenue'), role('revenue'), 'D', 500],
                    [equity, role('opening_balance'), 'C', 500],
                ], {}), /ledger\.openingDateRefused/u, 'an opening entry posted on a day other than C');
                strict_1.default.equal(await entryCount(), before);
            });
            await t.test('the series keeps issuing after a refused colliding carry-in', async () => {
                const issued = await draft('fee_note', { day: '2026-02-02' });
                strict_1.default.match(await refused({ legacy: 'fn-000001', amount: '5.00' }), /openItemCarryIn\.numberInSeriesRange: 1/u, 'a carry-in took a number the series will issue');
                const { column, table, item } = layout(open_item_fixture_js_1.NOTE, open_item_fixture_js_1.CARRY_IN_NOTE);
                // The series still issues FN-000001 to the next ordinary issue.
                const line = (0, node_crypto_1.randomUUID)();
                await ok(world.invoke('custom_fee_note_lines_create', {
                    recordId: line,
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: {
                        [`${ns}field.custom_fee_note_lines_line_number`]: '1',
                        [`${ns}field.custom_fee_note_lines_amount`]: '5',
                        [`${ns}field.custom_fee_note_lines_item`]: role('revenue'),
                    },
                    relations: {
                        [`${ns}relation.custom_fee_note_lines_parent`]: issued,
                    },
                }));
                await ok(world.invoke('custom_fee_note_action_issue', {
                    recordId: issued,
                    expectedRevision: 1,
                    arguments: {
                        total: '5',
                        postingDigest: (await (0, billing_drafts_world_js_1.previewPosting)(pool, world, 'custom_fee_note_action_issue', issued)).postingDigest,
                        lineSetDigest: (0, index_js_1.openItemLineSetDigest)([
                            { recordId: line, revision: 1 },
                        ]),
                    },
                }));
                strict_1.default.equal((await pool.query(`SELECT ${column(item.numberFieldId)} AS n FROM north_star_module.${(0, pg_1.escapeIdentifier)(table)} WHERE record_id=$1`, [issued])).rows[0].n, 'FN-000001');
                strict_1.default.match(await refused({ legacy: 'FN-000001', amount: '5.00' }), /openItemCarryIn\.legacyNumberTaken/u);
                // Not the series' own shape: carried.
                await carry({ legacy: 'FN-01', amount: '5.00' });
                // An issued, posted item is neither created again nor adopted.
                strict_1.default.match(await refused({
                    recordId: issued,
                    mode: 'adopt',
                    amount: '5.00',
                }), /openItemCarryIn\.alreadyPosted/u);
                strict_1.default.match(await refused({
                    recordId: issued,
                    mode: 'adopt',
                    grantMode: 'create',
                    amount: '5.00',
                }), /openItemCarryIn\.modeInvalid/u);
            });
            await t.test('a pre-seal void mirrors the carry-in as an opening entry dated C, once', async () => {
                const kept = await carry({ legacy: 'INV-120', amount: '120.00' });
                const wrong = await carry({
                    legacy: 'INV-80',
                    amount: '80.00',
                    sourceKey: 'old:INV-80',
                });
                const atC = BigInt(await balance(agent_world_js_1.COMPANY, 'receivable', C));
                await ok(voidOf('fee_note', wrong));
                strict_1.default.deepEqual((await lines(wrong, 'openItem.carryInVoid')).map((l) => [
                    l.role,
                    l.side,
                    l.amount,
                    l.day,
                    l.kind,
                ]), [
                    [role('opening_balance'), 'D', '8000', C, 'opening'],
                    [role('receivable'), 'C', '8000', C, 'opening'],
                ], 'a pre-seal void was not the opening mirror dated C');
                strict_1.default.equal(BigInt(await balance(agent_world_js_1.COMPANY, 'receivable', C)), atC - 8000n);
                const before = await entryCount();
                strict_1.default.notEqual(await resultOf(voidOf('fee_note', wrong)), 'succeeded');
                strict_1.default.equal(await entryCount(), before, 'a second void posted');
                // Ruling 5: the pre-seal void released the number and the source key.
                await carry({
                    legacy: 'INV-80',
                    amount: '800.00',
                    sourceKey: 'old:INV-80',
                }).catch((error) => strict_1.default.fail(`a corrected carry-in could not be re-entered after its pre-seal void: ${String(error)}`));
                strict_1.default.ok(kept);
            });
            await t.test('the stranded payment: an unposted end applies only to unposted ends until it is carried in', async () => {
                // No books start: the invoice and an early receipt dispose booksNotStarted.
                const issue = async (kind, day, amount) => {
                    const recordId = await draft(kind, {
                        company: second,
                        day,
                        amount,
                    });
                    const lineSet = [];
                    if (kind === 'fee_note') {
                        const line = (0, node_crypto_1.randomUUID)();
                        await ok(world.invoke('custom_fee_note_lines_create', {
                            recordId: line,
                            legalEntityId: second,
                            values: {
                                [`${ns}field.custom_fee_note_lines_line_number`]: '1',
                                [`${ns}field.custom_fee_note_lines_amount`]: amount,
                                [`${ns}field.custom_fee_note_lines_item`]: role('revenue'),
                            },
                            relations: {
                                [`${ns}relation.custom_fee_note_lines_parent`]: recordId,
                            },
                        }));
                        lineSet.push({ recordId: line, revision: 1 });
                    }
                    await ok(world.invoke(`custom_${kind}_action_issue`, {
                        recordId,
                        expectedRevision: 1,
                        arguments: {
                            total: amount,
                            postingDigest: (await (0, billing_drafts_world_js_1.previewPosting)(pool, world, `custom_${kind}_action_issue`, recordId, second)).postingDigest,
                            ...(kind === 'fee_note' && {
                                lineSetDigest: (0, index_js_1.openItemLineSetDigest)(lineSet),
                            }),
                        },
                    }));
                    return recordId;
                };
                const apply = async (payment, target, amount) => resultOf(world.invoke('custom_receipt_application_create', {
                    recordId: payment,
                    expectedRevision: await revisionOf('receipt', payment),
                    arguments: {
                        lines: [{ applicationId: (0, node_crypto_1.randomUUID)(), target, amount }],
                    },
                }));
                const invoice = await issue('fee_note', '2025-12-01', '100');
                const early = await issue('receipt', '2025-12-10', '40');
                // Amendment 8: a stranded invoice with a live tax assessment.
                const taxed = await issue('fee_note', '2025-12-05', '10');
                await pool.query(`INSERT INTO platform.document_tax_assessments(tenant_id,environment_id,assessment_id,company_id,document_entity_id,
                 record_id,invocation_id,direction,effect,currency_code,tax_point,tax_point_source,scale,subtotal,tax_total,grand_total)
               VALUES ($1,$2,gen_random_uuid(),$3,$4,$5,gen_random_uuid(),'output','charge','CAD','2025-12-05','documentDate',2,10,0,10)`, [...scope, second, open_item_fixture_js_1.NOTE, taxed]);
                await pool.query("UPDATE platform.ledger_companies SET books_start='2026-01-15' WHERE company_id=$1", [second]);
                const later = await issue('receipt', '2026-02-01', '30');
                // Red 6: a posted payment on a booksNotStarted invoice refuses by name.
                strict_1.default.match(await apply(later, invoice, '30.00'), /openItemPost\.carryInRequired/u, 'a posted payment applied to an invoice that never posted');
                // Two unposted ends keep applying (amendment 7, the other way).
                strict_1.default.equal(await apply(early, invoice, '40.00'), 'succeeded', 'two ends that never posted stopped applying');
                // Adopt: the balance is 60.00; the full 100.00 refuses (red 7's kernel half).
                strict_1.default.match(await refused({
                    mode: 'adopt',
                    recordId: invoice,
                    amount: '100.00',
                }), /openItemCarryIn\.adoptMismatch/u, 'an adopt carried an amount other than the balance the person confirmed');
                await carry({ mode: 'adopt', recordId: invoice, amount: '60.00' });
                strict_1.default.deepEqual((await lines(invoice, 'openItem.carryIn')).map((l) => [
                    l.role,
                    l.side,
                    l.amount,
                    l.day,
                ]), [
                    [role('opening_balance'), 'C', '6000', C],
                    [role('receivable'), 'D', '6000', C],
                ].sort((a, b) => (a[0] < b[0] ? -1 : 1)));
                strict_1.default.equal(await apply(later, invoice, '30.00'), 'succeeded');
                // AR = aging: 60.00 carried, 30.00 paid since.
                strict_1.default.equal(await balance(second, 'receivable'), '3000');
                // Finding 2: a second carry-in of one record refuses by name, before the writer.
                const before = await entryCount();
                strict_1.default.match(await refused({
                    mode: 'adopt',
                    recordId: invoice,
                    amount: '30.00',
                }), /openItemCarryIn\.alreadyCarried/u, 'a second carry-in of one record was not refused by name');
                strict_1.default.equal(await entryCount(), before);
                // Amendment 8: the adopted taxed invoice's void withdraws its assessment, posts no tax leg.
                await carry({ mode: 'adopt', recordId: taxed, amount: '10.00' });
                await ok(voidOf('fee_note', taxed));
                strict_1.default.deepEqual((await lines(taxed, 'openItem.carryInVoid')).map((l) => [
                    l.role,
                    l.side,
                    l.amount,
                ]), [
                    [role('opening_balance'), 'D', '1000'],
                    [role('receivable'), 'C', '1000'],
                ], 'an adopted pre-seal void was not the opening mirror dated C');
                strict_1.default.equal((await pool.query(`SELECT 1 FROM platform.document_tax_assessments a WHERE a.record_id=$1 AND NOT EXISTS
                     (SELECT FROM platform.document_tax_withdrawals w WHERE w.assessment_id=a.assessment_id)`, [taxed])).rowCount, 0, 'an adopted invoice voided with its tax assessment still live');
            });
            await t.test('the company is the stored record’s, never the input’s', async () => {
                await pool.query("UPDATE platform.ledger_companies SET books_start='2026-01-15' WHERE company_id=$1 AND books_start IS NULL", [second]);
                const before = await balance(agent_world_js_1.COMPANY, 'receivable');
                const record = await carry({
                    company: second,
                    legacy: 'B-7',
                    amount: '7.00',
                    extra: { legalEntityId: agent_world_js_1.COMPANY, company: agent_world_js_1.COMPANY },
                });
                const posted = await lines(record, 'openItem.carryIn');
                strict_1.default.ok(posted.length === 2 && posted.every((l) => l.company === second), 'a carry-in posted into the company the input named');
                strict_1.default.equal(await balance(agent_world_js_1.COMPANY, 'receivable'), before);
            });
            await t.test('concurrent carry-ins of one source key make one item and one entry', async () => {
                const before = await entryCount();
                const first = await pool.connect();
                const other = await pool.connect();
                try {
                    let release;
                    const held = new Promise((resolve) => {
                        release = resolve;
                    });
                    const a = carry({
                        legacy: 'INV-900',
                        amount: '90.00',
                        sourceKey: 'old:INV-900',
                        client: first,
                        beforeCommit: () => held,
                    });
                    await new Promise((resolve) => setTimeout(resolve, 300));
                    const b = resultOf(carry({
                        legacy: 'INV-900-B',
                        amount: '90.00',
                        sourceKey: 'old:INV-900',
                        client: other,
                    }));
                    await new Promise((resolve) => setTimeout(resolve, 300));
                    release();
                    await a;
                    strict_1.default.match(await b, /openItemCarryIn\.sourceKeyTaken/u, 'two carry-ins took one source key');
                }
                finally {
                    first.release();
                    other.release();
                }
                strict_1.default.equal(Number(await entryCount()), Number(before) + 1);
                strict_1.default.equal((await pool.query("SELECT 1 FROM platform.open_item_carry_ins WHERE source_key='old:INV-900'")).rowCount, 1);
            });
            await t.test('after the seal no opening entry posts and nothing dated C posts; a void is dated on or after books start', async () => {
                const carried = await carry({ legacy: 'INV-S', amount: '15.00' });
                // Amendment 9: no carry-in before the cut-over day has come.
                await pool.query("UPDATE platform.ledger_companies SET books_start='2099-01-15' WHERE company_id=$1", [second]);
                strict_1.default.match(await refused({ company: second, legacy: 'X-2', amount: '1.00' }), /openItemCarryIn\.cutoverNotReached/u, 'a carry-in posted on a cut-over day still to come');
                await pool.query("UPDATE platform.ledger_companies SET books_start='2026-01-15' WHERE company_id=$1", [second]);
                const arAtC = await balance(agent_world_js_1.COMPANY, 'receivable', C);
                const before = await entryCount();
                // OO-3 sets this through the seal operation; here by hand.
                await pool.query('UPDATE platform.ledger_companies SET cutover_sealed_at=clock_timestamp(),cutover_seal_grant_id=gen_random_uuid() WHERE company_id=$1', [agent_world_js_1.COMPANY]);
                strict_1.default.match(await refused({ legacy: 'INV-LATE', amount: '5.00' }), /ledger\.cutoverSealed/u, 'a carry-in posted after the seal');
                const equity = account(agent_world_js_1.COMPANY, 'opening_balance');
                strict_1.default.match(await write('opening', C, [
                    [account(agent_world_js_1.COMPANY, 'revenue'), role('revenue'), 'D', 500],
                    [equity, role('opening_balance'), 'C', 500],
                ], {}), /ledger\.cutoverSealed/u, 'an opening entry posted after the seal');
                // Amendment 3: the seal does not move closed-through, and nothing dated C posts.
                strict_1.default.match(await write('manual', C, [
                    [account(agent_world_js_1.COMPANY, 'revenue'), role('revenue'), 'D', 500],
                    [equity, role('opening_balance'), 'C', 500],
                ], {}), /ledger\.beforeBooksStart/u);
                strict_1.default.match(await write('posting', C, [
                    [account(agent_world_js_1.COMPANY, 'revenue'), role('revenue'), 'D', 500],
                    [equity, role('opening_balance'), 'C', 500],
                ], {
                    reasonCode: 'openItem.issue',
                    sourceTypeId: open_item_fixture_js_1.NOTE,
                    recordId: (0, node_crypto_1.randomUUID)(),
                    sourceHeaderRevision: 2,
                    sourceLineSetVersion: 0,
                    ruleId: 'r',
                    ruleVersion: 1,
                    operationReceiptId: null,
                    entryOrdinal: null,
                }), /ledger\.beforeBooksStart/u);
                strict_1.default.equal(await entryCount(), before);
                strict_1.default.equal(await balance(agent_world_js_1.COMPANY, 'receivable', C), arAtC);
                // A post-seal void is the ordinary posting mirror, dated on or after books start.
                await ok(voidOf('fee_note', carried));
                const mirror = await lines(carried, 'openItem.void');
                strict_1.default.deepEqual(mirror.map((l) => [l.role, l.side, l.amount, l.kind]), [
                    [role('opening_balance'), 'D', '1500', 'posting'],
                    [role('receivable'), 'C', '1500', 'posting'],
                ]);
                strict_1.default.ok(mirror.every((l) => l.day >= '2026-01-15'), `a post-seal void was dated ${mirror[0]?.day}`);
                strict_1.default.deepEqual(await lines(carried, 'openItem.carryInVoid'), []);
                strict_1.default.equal((await pool.query('SELECT 1 FROM platform.open_item_carry_ins WHERE record_id=$1 AND released_at IS NULL', [carried])).rowCount, 1, 'a post-seal void released the legacy number');
                strict_1.default.equal(await balance(agent_world_js_1.COMPANY, 'receivable', C), arAtC);
            });
            await t.test('payable: a bill and a supplier credit carry with exact signs, a bill number per supplier', async () => {
                // Its own database: a company-owned counterparty changes the shape
                // of storage the first tenant's types already registered.
                await (0, postgres_js_1.withEphemeralPostgres)('open-item-carry-in-payable', async ({ connection: link, pool: db }) => {
                    const url = `postgresql://${String(link.user)}@${String(link.host)}:${String(link.port)}/${String(link.database)}`;
                    const slug = 'open-item-carry-in-payable';
                    const payable = await (0, composed_application_runtime_js_1.createComposedApplicationRuntime)({
                        capabilityOperationExecutorFactories: [
                            inventory_posting_capability_executor_js_1.INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY,
                            receiving_capability_executor_js_1.RECEIVING_CAPABILITY_EXECUTOR_FACTORY,
                            ...open_item_capability_executor_js_1.OPEN_ITEM_CAPABILITY_EXECUTOR_FACTORIES,
                        ],
                        compiledApplication: (0, open_item_fixture_js_1.openItemApplication)({
                            posting: true,
                            carryIn: true,
                            carryInReceipt: true,
                            payable: true,
                            numberStart: 1000,
                            companyOwnedAccount: true,
                        }),
                        databaseUrl: url,
                        tenantSlug: slug,
                        migrationsDirectory: customization_fixture_js_1.migrationsDirectory,
                        inventoryScopeProvisioning: composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE,
                        localDemoIdentity: true,
                        providerErrorMappings: inventory_provider_error_mappings_js_1.INVENTORY_PROVIDER_ERROR_MAPPINGS,
                        writeInvariants: inventory_write_invariants_js_1.INVENTORY_WRITE_INVARIANTS,
                    });
                    const first = active;
                    try {
                        await db.query('ALTER TABLE platform.open_item_approval_grants DISABLE TRIGGER open_item_approval_grants_receipt');
                        const other = (await db.query('SELECT p.tenant_id AS tenant,p.environment_id AS environment,p.release_id AS release FROM platform.active_release_pointers p JOIN platform.tenants tn ON tn.id=p.tenant_id WHERE tn.slug=$1', [slug])).rows[0];
                        const tenant = [other.tenant, other.environment];
                        await db.query("INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,'2026-01-15')", [...tenant, agent_world_js_1.COMPANY]);
                        await db.query('INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3)', [...tenant, agent_world_js_1.COMPANY]);
                        for (const [code, kind] of [
                            ['2000', 'payable'],
                            ['3900', 'opening_balance'],
                        ])
                            await db.query('INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$4)', [...tenant, agent_world_js_1.COMPANY, code, role(kind)]);
                        const payableWorld = (0, agent_world_js_1.worldOver)(payable, String(link.database), url, slug);
                        active = {
                            scope: tenant,
                            release: other.release,
                            world: payableWorld,
                            storage: (await projection('storage-target', other.release, tenant, db)),
                            catalog: (await projection('operation-catalog', other.release, tenant, db)),
                            pool: db,
                        };
                        for (const [id, name] of [
                            [party, 'Supplier A'],
                            [supplier, 'Supplier B'],
                        ])
                            await ok(payableWorld.invoke('custom_supplier_create', {
                                recordId: id,
                                legalEntityId: agent_world_js_1.COMPANY,
                                values: { [`${ns}field.custom_supplier_name`]: name },
                                relations: {},
                            }));
                        const bill = await carry({ legacy: '1001', amount: '70.00' });
                        strict_1.default.deepEqual((await lines(bill, 'openItem.carryIn')).map((l) => [
                            l.role,
                            l.side,
                            l.amount,
                            l.day,
                        ]), [
                            [role('opening_balance'), 'D', '7000', C],
                            [role('payable'), 'C', '7000', C],
                        ], 'a carried bill did not credit payables against opening equity');
                        const credit = await carry({
                            kind: 'receipt',
                            legacy: 'VC-3',
                            amount: '25.00',
                        });
                        strict_1.default.deepEqual((await lines(credit, 'openItem.carryIn')).map((l) => [
                            l.role,
                            l.side,
                            l.amount,
                        ]), [
                            [role('opening_balance'), 'C', '2500'],
                            [role('payable'), 'D', '2500'],
                        ], 'a carried supplier credit did not debit payables');
                        strict_1.default.equal(await balance(agent_world_js_1.COMPANY, 'payable', C), '-4500');
                        // Two suppliers may both have sent bill 1001 (amendment 6); one may not twice.
                        await carry({
                            legacy: '1001',
                            amount: '5.00',
                            counterparty: supplier,
                        }).catch((error) => strict_1.default.fail(`two suppliers could not both carry bill 1001: ${String(error)}`));
                        strict_1.default.match(await refused({ legacy: '1001', amount: '5.00' }), /openItemCarryIn\.legacyNumberTaken/u);
                        // Finding 1: the series starts at 1000, so FN-000071 was never and will never be issued.
                        await carry({ legacy: 'FN-000071', amount: '7.10' }).catch((error) => strict_1.default.fail(`an old number below the series start could not be carried: ${String(error)}`));
                        strict_1.default.match(await refused({ legacy: 'FN-001000', amount: '1.00' }), /openItemCarryIn\.numberInSeriesRange: 1000/u, 'a carry-in took a number the series will issue');
                        // Claim 8: a counterparty of another company, or archived, is refused.
                        const elsewhere = (0, node_crypto_1.randomUUID)();
                        const foreign = (0, node_crypto_1.randomUUID)();
                        await ok(payableWorld.invoke('legal_entity_create', {
                            recordId: elsewhere,
                            relations: {},
                            values: {
                                [`${ns}field.legal_entity_name`]: 'Elsewhere',
                                [`${ns}field.legal_entity_code`]: 'OO1C',
                                [`${ns}field.legal_entity_is_default`]: false,
                                [`${ns}field.legal_entity_status`]: `${ns}option.legal_entity_status_active`,
                            },
                        }));
                        await ok(payableWorld.invoke('custom_supplier_create', {
                            recordId: foreign,
                            legalEntityId: elsewhere,
                            values: {
                                [`${ns}field.custom_supplier_name`]: 'Foreign',
                            },
                            relations: {},
                        }));
                        let target = foreign;
                        const pointAtTarget = async (client, recordId) => {
                            const relationColumn = active.storage.relations.find((r) => r.relationId ===
                                `${ns}relation.custom_fee_note_account`).relationColumn.physicalName;
                            const table = active.storage.entities.find((e) => e.entityId === open_item_fixture_js_1.NOTE).physicalTableName;
                            await client.query('SET LOCAL session_replication_role = replica');
                            await client.query(`UPDATE north_star_module.${(0, pg_1.escapeIdentifier)(table)} SET ${(0, pg_1.escapeIdentifier)(relationColumn)}=$2 WHERE record_id=$1`, [recordId, target]);
                            await client.query('SET LOCAL session_replication_role = origin');
                        };
                        const before = await entryCount();
                        strict_1.default.match(await refused({
                            legacy: 'X-9',
                            amount: '9.00',
                            // The stored counterparty is another company's. Storage's company-scoped
                            // foreign key refuses that first; it is bypassed for this one write so the
                            // kernel's own wall is what is observed.
                            prepare: pointAtTarget,
                        }), /openItemCarryIn\.counterpartyUnavailable/u, 'a carry-in took another company’s counterparty');
                        target = supplier;
                        const accountTable = active.storage.entities.find((e) => e.entityId === `${ns}entity.custom_supplier`).physicalTableName;
                        await db.query(`UPDATE north_star_module.${(0, pg_1.escapeIdentifier)(accountTable)} SET archived_at=clock_timestamp() WHERE record_id=$1 AND tenant_id=$2`, [supplier, tenant[0]]);
                        strict_1.default.match(await refused({
                            legacy: 'X-10',
                            amount: '9.00',
                            prepare: pointAtTarget,
                        }), /openItemCarryIn\.counterpartyUnavailable/u);
                        strict_1.default.equal(await entryCount(), before);
                    }
                    finally {
                        active = first;
                        await payable.close();
                    }
                }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
            });
        }
        finally {
            await runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
