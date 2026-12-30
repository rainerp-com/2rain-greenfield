"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.REVENUE = exports.OTHER_EXPENSE = exports.EXPENSE = exports.CREDIT_ISSUE = void 0;
exports.saidAccountWorld = saidAccountWorld;
/**
 * BILL-ACCOUNT-1: a bill of the office whose lines say their account, in the
 * application a person opens, and small companies that keep 6000 Operating
 * expenses and 6050 Rent, both of the kind Expense. Accounts are put in place at
 * storage level; every issue, void and run is confirmed through the gateway.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const ledger_refusals_js_1 = require("../../apps/web/src/ledger-refusals.js");
const plain_refusals_js_1 = require("../../apps/web/src/plain-refusals.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const inventory_posting_capability_executor_js_1 = require("../../packages/postgres-provider/src/inventory-posting-capability-executor.js");
const inventory_provider_error_mappings_js_1 = require("../../packages/postgres-provider/src/inventory-provider-error-mappings.js");
const inventory_write_invariants_js_1 = require("../../packages/postgres-provider/src/inventory-write-invariants.js");
const ledger_capability_executor_js_1 = require("../../packages/postgres-provider/src/ledger-capability-executor.js");
const open_item_capability_executor_js_1 = require("../../packages/postgres-provider/src/open-item-capability-executor.js");
const receiving_capability_executor_js_1 = require("../../packages/postgres-provider/src/receiving-capability-executor.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const customization_fixture_js_1 = require("./customization-fixture.js");
const open_item_fixture_js_1 = require("./open-item-fixture.js");
const postgres_js_1 = require("./postgres.js");
const NS = 'northstar.app:';
const ISSUE = `${NS}operation.custom_fee_note_action_issue`;
exports.CREDIT_ISSUE = `${NS}operation.custom_credit_note_action_issue`;
const role = (name) => `northstar.ledger:role.${name}`;
const field = (suffix) => `${NS}field.custom_fee_note_${suffix}`;
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
exports.EXPENSE = role('expense');
exports.OTHER_EXPENSE = role('other_expense');
exports.REVENUE = role('revenue');
async function saidAccountWorld(slug, run, 
/** A bill with costs over months; a customer's invoice with income over
 * months and its credit note; a bill without months; or one with machines. */
kind = 'spread') {
    await (0, postgres_js_1.withEphemeralPostgres)(slug, async ({ connection: c, pool }) => {
        const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
        const app = await (0, composed_application_runtime_js_1.createComposedApplicationRuntime)({
            capabilityOperationExecutorFactories: [
                inventory_posting_capability_executor_js_1.INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY,
                receiving_capability_executor_js_1.RECEIVING_CAPABILITY_EXECUTOR_FACTORY,
                ...open_item_capability_executor_js_1.OPEN_ITEM_CAPABILITY_EXECUTOR_FACTORIES,
                ...ledger_capability_executor_js_1.LEDGER_CAPABILITY_EXECUTOR_FACTORIES,
            ],
            compiledApplication: (0, open_item_fixture_js_1.openItemApplication)({
                posting: true,
                ...(kind === 'sold'
                    ? { recognition: 'endDate' }
                    : {
                        payable: true,
                        ...(kind === 'machines' && { machines: true }),
                        ...(kind === 'spread' && {
                            spreadCosts: 'prepaid_expense',
                        }),
                    }),
                lineAccounts: true,
            }),
            databaseUrl,
            tenantSlug: slug,
            migrationsDirectory: customization_fixture_js_1.migrationsDirectory,
            inventoryScopeProvisioning: composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE,
            localDemoIdentity: true,
            providerErrorMappings: inventory_provider_error_mappings_js_1.INVENTORY_PROVIDER_ERROR_MAPPINGS,
            writeInvariants: inventory_write_invariants_js_1.INVENTORY_WRITE_INVARIANTS,
        });
        try {
            await run(await bench(app, pool, String(c.database), databaseUrl, slug, kind === 'sold'));
        }
        finally {
            await app.close();
        }
    });
}
async function bench(app, pool, database, databaseUrl, slug, sold) {
    const world = (0, agent_world_js_1.worldOver)(app, database, databaseUrl, slug);
    const scope = Object.values((await pool.query('SELECT p.tenant_id AS t,p.environment_id AS e FROM platform.active_release_pointers p JOIN platform.tenants tn ON tn.id=p.tenant_id WHERE tn.slug=$1', [slug])).rows[0]);
    const ok = async (pending) => {
        const result = await pending;
        strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
    };
    const said = (work) => work.then(() => 'admitted', (error) => (0, plain_refusals_js_1.plainRefusalSentence)(error) ??
        (0, ledger_refusals_js_1.issueAccountGuidance)(error) ??
        error.message);
    /** Statements as the database itself sees the tenant. */
    const trusted = async (...statements) => {
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            await client.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)", scope);
            let rows = [];
            for (const [sql, values] of statements)
                ({ rows } = await client.query(sql, [...values]));
            await client.query('COMMIT');
            return rows;
        }
        catch (error) {
            await client.query('ROLLBACK');
            throw error;
        }
        finally {
            client.release();
        }
    };
    const account = async (owner, code, kind, label, active = true) => {
        await pool.query('INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,$6,$7)', [...scope, owner, code, role(kind), active, label]);
    };
    const change = async (owner, code, set, to) => {
        const { rowCount } = await pool.query(`UPDATE platform.ledger_accounts SET ${set}=$5 WHERE (tenant_id,environment_id,company_id,account_code)=($1,$2,$3,$4)`, [...scope, owner, code, to]);
        strict_1.default.equal(rowCount, 1);
    };
    const supplier = (0, node_crypto_1.randomUUID)();
    await ok(world.invoke('custom_account_create', {
        recordId: supplier,
        values: { [`${NS}field.custom_account_name`]: 'Supplier' },
        relations: {},
    }));
    let codes = 0;
    /** A review, and the yes to exactly what it showed. */
    const prepared = async (operationId, record, owner, ends) => app.entry.run(MANAGER, async (view) => {
        const { review, grant } = await app.operationGateway.prepareIssueConfirmation(view, operationId, record, owner, undefined, undefined, true, ends);
        return {
            review,
            confirm: () => app.entry.run(MANAGER, (later) => app.operationGateway.invoke(later, {
                schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId,
                input: review.input,
                idempotencyKey: (0, node_crypto_1.randomUUID)(),
                confirmationGrant: grant,
            }, app.operationMediation.issueInvocation(later, 'UI'))),
        };
    });
    const press = async (operation, owner, ends) => {
        const { confirm } = await prepared(`${NS}operation.bookkeeping_recognition_${operation}`, owner, owner, ends);
        strict_1.default.equal((await confirm()).outcome, 'succeeded');
    };
    return {
        pool,
        ok,
        said,
        account,
        /** 6000, 6050 unless `rent` is false, 6900, 1400 and 2000. */
        company: async ({ rent = true } = {}) => {
            const id = (0, node_crypto_1.randomUUID)();
            await ok(world.invoke('legal_entity_create', {
                recordId: id,
                relations: {},
                values: {
                    [`${NS}field.legal_entity_name`]: `Office ${++codes}`,
                    [`${NS}field.legal_entity_code`]: `OFF${codes}`,
                    [`${NS}field.legal_entity_is_default`]: false,
                    [`${NS}field.legal_entity_status`]: `${NS}option.legal_entity_status_active`,
                },
            }));
            await trusted(['SELECT north_star_internal.ledger_provision_company($1)', [id]], [
                'SELECT north_star_internal.ledger_set_books_start($1,$2)',
                [id, '2000-01-01'],
            ]);
            if (sold) {
                await account(id, '1100', 'receivable', 'Receivables');
                await account(id, '2400', 'deferred_revenue', 'Deferred income');
                await account(id, '4000', 'revenue', 'Sales');
                await account(id, '4010', 'revenue', 'Hire');
                await account(id, '4500', 'other_income', 'Other income');
                return id;
            }
            await account(id, '1400', 'prepaid_expense', 'Prepaid expenses');
            await account(id, '2000', 'payable', 'Payables');
            await account(id, '6000', 'expense', 'Operating expenses');
            if (rent)
                await account(id, '6050', 'expense', 'Rent');
            await account(id, '6900', 'other_expense', 'Other expenses');
            return id;
        },
        /** Closes the books through a day, as the ledger's own function does. */
        close: (owner, day) => trusted([
            `INSERT INTO platform.boundary_lock_events (tenant_id,environment_id,owner_engine,boundary,scope_id,
             event_number,action,span,prior_through,new_through,snapshot_counter,exception_count,principal_id,invocation_id)
           VALUES ($1,$2,'northstar.ledger','closedThrough',$3,1,'close','period',NULL,$4,0,0,gen_random_uuid(),gen_random_uuid())`,
            [...scope, owner, day],
        ], [
            'SELECT north_star_internal.ledger_set_closed_through($1,$2)',
            [owner, day],
        ]),
        active: (owner, code, to) => change(owner, code, 'active', to),
        renumber: (owner, code, to) => change(owner, code, 'account_code', to),
        /** The account the company's map names for a kind. */
        assign: (owner, kind, code) => pool.query(`INSERT INTO platform.ledger_account_bindings(tenant_id,environment_id,company_id,role_id,account_id)
         SELECT tenant_id,environment_id,company_id,kind_role_id,account_id FROM platform.ledger_accounts
          WHERE (tenant_id,environment_id,company_id,account_code,kind_role_id)=($1,$2,$3,$4,$5)`, [...scope, owner, code, role(kind)]),
        /** Two accounts kept for dealings with another company. */
        setAside: (owner, other, from, to) => pool.query(`INSERT INTO platform.ledger_intercompany_accounts(tenant_id,environment_id,company_id,counterparty_company_id,due_from_account_id,due_to_account_id,designated_by,invocation_id)
         SELECT $1,$2,$3,$4,(SELECT account_id FROM platform.ledger_accounts WHERE (company_id,account_code)=($3,$5)),
                (SELECT account_id FROM platform.ledger_accounts WHERE (company_id,account_code)=($3,$6)),gen_random_uuid(),(SELECT invocation_id FROM platform.trust_action_invocations LIMIT 1)`, [...scope, owner, other, from, to]),
        bill: async (owner, day, lines, currency = 'CAD') => {
            const recordId = (0, node_crypto_1.randomUUID)();
            await ok(world.invoke('custom_fee_note_create', {
                recordId,
                legalEntityId: owner,
                values: {
                    [field('name')]: 'Office',
                    [field('currency')]: currency,
                    [field('document_date')]: day,
                },
                relations: { [`${NS}relation.custom_fee_note_account`]: supplier },
            }));
            for (const [at, line] of lines.entries())
                await ok(world.invoke('custom_fee_note_lines_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: owner,
                    values: {
                        [field('lines_line_number')]: String(at + 1),
                        [field('lines_amount')]: line.amount,
                        // '': the person chose no kind.
                        [field('lines_item')]: line.role === ''
                            ? null
                            : (line.role ?? (sold ? exports.REVENUE : exports.EXPENSE)),
                        ...(line.account && {
                            [field('lines_account_number')]: line.account,
                        }),
                        ...(line.from && { [field('lines_recognize_from')]: line.from }),
                        ...(line.until && {
                            [field('lines_recognize_until')]: line.until,
                        }),
                        ...(line.months !== undefined && {
                            [field('lines_recognition_periods')]: String(line.months),
                        }),
                    },
                    relations: {
                        [`${NS}relation.custom_fee_note_lines_parent`]: recordId,
                    },
                }));
            const review = () => prepared(ISSUE, recordId, owner);
            return {
                recordId,
                review: async () => (await review()).review,
                reviewed: async () => (await review()).confirm,
                issue: async (total) => {
                    const { review: shown, confirm } = await review();
                    strict_1.default.equal(shown.input.arguments.total.replace(/\.?0+$/u, ''), total);
                    return confirm();
                },
                void: () => world.invoke('custom_fee_note_action_void', {
                    recordId,
                    expectedRevision: 2,
                    arguments: {},
                }),
            };
        },
        /** A credit note for an invoice, which it names, or for none (`null`): of
         * one amount, or of a line for each amount and account. */
        credit: async (owner, day, invoice, taken, code) => {
            const credit = `${NS}field.custom_credit_note_`;
            const recordId = (0, node_crypto_1.randomUUID)();
            await ok(world.invoke('custom_credit_note_create', {
                recordId,
                legalEntityId: owner,
                values: {
                    [`${credit}name`]: 'Credit',
                    [`${credit}currency`]: 'CAD',
                    [`${credit}document_date`]: day,
                },
                relations: {
                    [`${NS}relation.custom_credit_note_account`]: supplier,
                    ...(invoice && {
                        [`${NS}relation.custom_credit_note_credits_invoice`]: invoice,
                    }),
                },
            }));
            const rows = typeof taken === 'string' ? [[taken, code]] : taken;
            for (const [at, [amount, account]] of rows.entries())
                await ok(world.invoke('custom_credit_note_lines_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: owner,
                    values: {
                        [`${credit}lines_line_number`]: String(at + 1),
                        [`${credit}lines_amount`]: amount,
                        [`${credit}lines_item`]: 'Credit',
                        ...(account && { [`${credit}lines_account_number`]: account }),
                    },
                    relations: {
                        [`${NS}relation.custom_credit_note_lines_parent`]: recordId,
                    },
                }));
            const review = () => prepared(exports.CREDIT_ISSUE, recordId, owner);
            return {
                recordId,
                review,
                issue: async () => (await review()).confirm(),
                void: () => world.invoke('custom_credit_note_action_void', {
                    recordId,
                    expectedRevision: 2,
                    arguments: {},
                }),
            };
        },
        /** Books month after month until nothing is due any more. */
        runAll: async (owner) => {
            for (let n = 0; n < 24; n += 1)
                if ((await said(press('run', owner))) !== 'admitted')
                    return;
            strict_1.default.fail('a month is due for ever');
        },
        run: (owner, ends) => press('run', owner, ends),
        reverse: (owner) => press('reverse', owner),
        /** The plan of a draft, and the plan of it in a design without the part. */
        plans: async (owner, record, issue = ISSUE) => {
            const [row] = await trusted([
                `WITH now AS (
           SELECT north_star_internal.open_item_post_binding(p.release_id,$1,'northstar.openitem:capability.open_item_issue') AS binding,
                  north_star_internal.ledger_release_projection(p.release_id,'northstar.compiler:projection-family.storage-target') AS storage
             FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=($2,$3))
         SELECT jsonb_agg(north_star_internal.open_item_post_plan(b,$4,$5,
             north_star_internal.open_item_post_facts(b,storage,$5,$4),'[]') ORDER BY n) AS plans
           FROM now, unnest(ARRAY[binding,binding #- '{item,posting,counterRole,lineAccountFieldId}']) WITH ORDINALITY x(b,n)`,
                [issue, ...scope, owner, record],
            ]);
            return row.plans;
        },
        /** What becomes of a yes while somebody saves a line of that bill: the line
         * is held, the header not yet, as the save takes them. */
        whileSaving: async (record, confirm) => {
            const lines = (0, storage_js_1.physicalNameFor)('table', `${NS}entity.custom_fee_note_lines`);
            const header = (0, storage_js_1.physicalNameFor)('table', `${NS}entity.custom_fee_note`);
            const parent = (0, storage_js_1.physicalNameFor)('column', `${NS}relation.custom_fee_note_lines_parent/target-record-id`);
            const client = await pool.connect();
            try {
                await client.query('BEGIN');
                const held = await client.query(`SELECT FROM north_star_module.${lines} WHERE ${parent}=$1 FOR NO KEY UPDATE`, [record]);
                strict_1.default.ok(held.rowCount, 'no line was held');
                let over = false;
                const done = confirm().then(({ outcome }) => outcome, (error) => error.message);
                const waits = async () => {
                    while (!over) {
                        const { rows } = await client.query("SELECT count(*)::integer AS n FROM pg_stat_activity WHERE wait_event_type='Lock' AND datname=current_database()");
                        if (rows[0].n > 0)
                            return 'waits for the line';
                        await new Promise((go) => setTimeout(go, 25));
                    }
                    return done;
                };
                const seen = await Promise.race([done, waits()]);
                over = true;
                await client.query(`SELECT FROM north_star_module.${header} WHERE record_id=$1 FOR SHARE`, [record]);
                await client.query('ROLLBACK');
                await done;
                return seen;
            }
            finally {
                client.release();
            }
        },
        /** Net debit of each account, in cents; one that is even is left out. */
        byAccount: async (owner) => Object.fromEntries((await pool.query(`SELECT a.account_code AS code, sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::text AS net
               FROM platform.ledger_lines l JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
              WHERE (l.tenant_id,l.environment_id,l.company_id)=($1,$2,$3)
              GROUP BY 1 HAVING sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END) <> 0`, [...scope, owner])).rows.map((row) => [row.code, Number(row.net)])),
        entries: async (owner) => (await pool.query('SELECT count(*)::integer AS n FROM platform.ledger_entries WHERE company_id=$1', [owner])).rows[0].n,
        kept: async (owner) => (await pool.query('SELECT count(*)::integer AS n FROM platform.open_item_line_accounts WHERE company_id=$1', [owner])).rows[0].n,
        offers: (owner) => app.entry.run(MANAGER, (view) => app.operationGateway.lineAccountOffers(view, `${NS}entity.custom_fee_note_lines`, owner)),
        /** What a person who may issue is asked on the page of a draft. */
        asked: (owner, recordId) => app.entry.run(MANAGER, (view) => app.operationGateway.lineAccountsToChoose(view, { entityId: `${NS}entity.custom_fee_note`, recordId }, owner)),
        /** What the database answers for the manager, and for a stranger. */
        listed: (owner) => app.entry.run(MANAGER, async (view) => {
            const ask = async (principal) => (await trusted([
                "SELECT set_config('north_star.principal_id',$1,true)",
                [principal],
            ], ['SET LOCAL ROLE north_star_runtime', []], [
                'SELECT platform.open_item_cash_choices($1,$2,$3) AS choices',
                [view.release.releaseId, ISSUE, owner],
            ]))[0].choices;
            return [await ask(view.principalId), await ask((0, node_crypto_1.randomUUID)())];
        }),
        /** The first day of the month `n` months from this one. */
        month: (n) => {
            const now = new Date();
            return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + n, 1))
                .toISOString()
                .slice(0, 10);
        },
    };
}
