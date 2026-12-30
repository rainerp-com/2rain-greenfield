"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.role = exports.REVERSE = exports.RUN = void 0;
exports.withJobMonths = withJobMonths;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const pg_1 = require("pg");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const ledger_refusals_js_1 = require("../../apps/web/src/ledger-refusals.js");
const plain_refusals_js_1 = require("../../apps/web/src/plain-refusals.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const inventory_provider_error_mappings_js_1 = require("../../packages/postgres-provider/src/inventory-provider-error-mappings.js");
const inventory_posting_capability_executor_js_1 = require("../../packages/postgres-provider/src/inventory-posting-capability-executor.js");
const inventory_write_invariants_js_1 = require("../../packages/postgres-provider/src/inventory-write-invariants.js");
const ledger_capability_executor_js_1 = require("../../packages/postgres-provider/src/ledger-capability-executor.js");
const open_item_capability_executor_js_1 = require("../../packages/postgres-provider/src/open-item-capability-executor.js");
const receiving_capability_executor_js_1 = require("../../packages/postgres-provider/src/receiving-capability-executor.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const billing_drafts_world_js_1 = require("./billing-drafts-world.js");
const customization_fixture_js_1 = require("./customization-fixture.js");
const ledger_cost_object_fixture_js_1 = require("./ledger-cost-object-fixture.js");
const open_item_fixture_js_1 = require("./open-item-fixture.js");
const postgres_js_1 = require("./postgres.js");
/**
 * JOB-MARK-1: bills (or invoices) whose lines name a record that collects costs
 * AND run over months. Every issue, run, early end, undo and void goes through
 * the gateway as a person confirms it; archiving a record is a storage step.
 */
const NS = 'northstar.app:';
exports.RUN = `${NS}operation.bookkeeping_recognition_run`;
exports.REVERSE = `${NS}operation.bookkeeping_recognition_reverse`;
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
const role = (name) => `northstar.ledger:role.${name}`;
exports.role = role;
const note = (suffix) => `${NS}field.custom_fee_note_${suffix}`;
const credit = (suffix) => `${NS}field.custom_credit_note_${suffix}`;
function application(side, printedTax) {
    const { authored, bindings } = (0, open_item_fixture_js_1.openItemAuthored)({
        posting: true,
        ...(side === 'bill'
            ? {
                payable: true,
                spreadCosts: 'prepaid_expense',
                ...(printedTax !== undefined && {
                    tax: 'payable',
                    printedTax,
                }),
            }
            : {
                recognition: 'periods',
                ...(printedTax !== undefined && { tax: 'receivable' }),
            }),
        extraPatches: [
            {
                kind: 'addRecordType',
                label: 'Unit',
                companyOwnership: 'entityOwned',
                fields: [{ type: 'text', label: 'Name' }],
            },
            {
                kind: 'declareJournalCostObject',
                entityId: ledger_cost_object_fixture_js_1.UNIT,
                scope: 'line',
                relationId: ledger_cost_object_fixture_js_1.UNIT_LINK,
                operationId: `${NS}operation.bookkeeping_draft_post`,
            },
            { kind: 'addLink', entity: open_item_fixture_js_1.NOTE_LINES, label: 'Unit', target: ledger_cost_object_fixture_js_1.UNIT },
            { kind: 'addLink', entity: open_item_fixture_js_1.CREDIT_LINES, label: 'Unit', target: ledger_cost_object_fixture_js_1.UNIT },
        ],
    });
    for (const rule of authored.openItemPostings)
        if (rule.openItemEntityId === open_item_fixture_js_1.NOTE || rule.openItemEntityId === open_item_fixture_js_1.CREDIT)
            rule.counterRole = {
                ...rule.counterRole,
                costObjectLink: `${NS}relation.custom_${rule.openItemEntityId === open_item_fixture_js_1.NOTE ? 'fee' : 'credit'}_note_lines_unit`,
            };
    return (0, open_item_fixture_js_1.applicationFromFixture)({ authored, bindings });
}
async function withJobMonths(tenantSlug, side, body, 
/** BATCH-272: bills with tax, as the supplier prints it within so many cents.
 * An invoice prints none: 0 turns its tax on. */
printedTax, 
/** SHOP-RESULT-1A: another design with the same papers. */
compiled = application(side, printedTax), options) {
    await (0, postgres_js_1.withEphemeralPostgres)(tenantSlug, async ({ connection: c, pool }) => {
        const { app, steps } = await build(tenantSlug, side, c, pool, compiled);
        try {
            await body(steps);
        }
        finally {
            await app.close();
        }
    }, options);
}
async function build(tenantSlug, side, c, pool, compiledApplication) {
    const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
    const app = await (0, composed_application_runtime_js_1.createComposedApplicationRuntime)({
        capabilityOperationExecutorFactories: [
            inventory_posting_capability_executor_js_1.INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY,
            receiving_capability_executor_js_1.RECEIVING_CAPABILITY_EXECUTOR_FACTORY,
            ...open_item_capability_executor_js_1.OPEN_ITEM_CAPABILITY_EXECUTOR_FACTORIES,
            ...ledger_capability_executor_js_1.LEDGER_CAPABILITY_EXECUTOR_FACTORIES,
        ],
        compiledApplication,
        databaseUrl,
        tenantSlug,
        migrationsDirectory: customization_fixture_js_1.migrationsDirectory,
        inventoryScopeProvisioning: composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE,
        localDemoIdentity: true,
        providerErrorMappings: inventory_provider_error_mappings_js_1.INVENTORY_PROVIDER_ERROR_MAPPINGS,
        writeInvariants: inventory_write_invariants_js_1.INVENTORY_WRITE_INVARIANTS,
    });
    const world = (0, agent_world_js_1.worldOver)(app, String(c.database), databaseUrl, tenantSlug);
    const scope = Object.values((await pool.query('SELECT p.tenant_id AS t,p.environment_id AS e FROM platform.active_release_pointers p JOIN platform.tenants tn ON tn.id=p.tenant_id WHERE tn.slug=$1', [tenantSlug])).rows[0]);
    const ok = async (pending) => {
        const result = await pending;
        strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
    };
    /** Statements as the database itself sees the tenant. */
    const trusted = async (statements) => {
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            await client.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)", scope);
            let rows = [];
            for (const [text, values] of statements)
                ({ rows } = await client.query(text, [...values]));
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
    /** What a person reads of a refusal, or 'admitted'. */
    const said = (work) => work.then(() => 'admitted', (error) => (0, plain_refusals_js_1.plainRefusalSentence)(error) ??
        (0, ledger_refusals_js_1.issueAccountGuidance)(error) ??
        `${error.message} ${String(error.subjectId)}`);
    const principal = await app.entry.run(MANAGER, (view) => Promise.resolve(String(view.principalId)));
    let codes = 0;
    const company = async () => {
        const id = (0, node_crypto_1.randomUUID)();
        codes += 1;
        await ok(world.invoke('legal_entity_create', {
            recordId: id,
            relations: {},
            values: {
                [`${NS}field.legal_entity_name`]: `Jobs ${String(codes)}`,
                [`${NS}field.legal_entity_code`]: `JOB${String(codes)}`,
                [`${NS}field.legal_entity_is_default`]: false,
                [`${NS}field.legal_entity_status`]: `${NS}option.legal_entity_status_active`,
            },
        }));
        await trusted([
            ['SELECT north_star_internal.ledger_provision_company($1)', [id]],
            [
                'SELECT north_star_internal.ledger_set_books_start($1,$2)',
                [id, '2000-01-01'],
            ],
        ]);
        for (const [code, kind] of side === 'bill'
            ? [
                ['1400', 'prepaid_expense'],
                ['1500', 'fixed_asset'],
                ['2000', 'payable'],
                ['6000', 'expense'],
                ['6900', 'other_expense'],
            ]
            : [
                ['1100', 'receivable'],
                ['2400', 'deferred_revenue'],
                ['4000', 'revenue'],
                ['4100', 'other_income'],
            ])
            await pool.query('INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$5)', [...scope, id, code, (0, exports.role)(kind)]);
        return id;
    };
    const party = (0, node_crypto_1.randomUUID)();
    await ok(world.invoke('custom_account_create', {
        recordId: party,
        values: { [`${NS}field.custom_account_name`]: 'Party' },
        relations: {},
    }));
    const job = async (owner, name) => {
        const recordId = (0, node_crypto_1.randomUUID)();
        await ok(world.invoke('custom_unit_create', {
            recordId,
            legalEntityId: owner,
            values: { [`${NS}field.custom_unit_name`]: name },
            relations: {},
        }));
        return recordId;
    };
    const unitTable = async () => {
        const [found] = await trusted([
            [
                `SELECT s->>'physicalTableName' AS tbl,s#>>'{archive,archivedAtColumn}' AS col FROM platform.active_release_pointers p,
           jsonb_array_elements(north_star_internal.ledger_release_projection(p.release_id,
             'northstar.compiler:projection-family.storage-target')->'entities') s
          WHERE (p.tenant_id,p.environment_id)=($1,$2) AND s->>'entityId'=$3`,
                [...scope, ledger_cost_object_fixture_js_1.UNIT],
            ],
        ]);
        return found;
    };
    const archive = async (id) => {
        const { tbl, col } = await unitTable();
        await pool.query(`UPDATE north_star_module.${(0, pg_1.escapeIdentifier)(tbl)} SET ${(0, pg_1.escapeIdentifier)(col)}=now() WHERE record_id=$1`, [id]);
    };
    const document = async (type, owner, day, lines, invoice, printed, links = {}) => {
        const field = type === 'fee_note' ? note : credit;
        const recordId = (0, node_crypto_1.randomUUID)();
        await ok(world.invoke(`custom_${type}_create`, {
            recordId,
            legalEntityId: owner,
            values: {
                [field('name')]: 'Paper',
                [field('currency')]: 'CAD',
                [field('document_date')]: day,
                ...(printed && { [field('tax_as_printed')]: printed }),
            },
            relations: {
                [`${NS}relation.custom_${type}_account`]: party,
                ...(invoice && {
                    [`${NS}relation.custom_credit_note_credits_invoice`]: invoice,
                }),
                ...links,
            },
        }));
        const ids = [];
        for (const line of lines) {
            const id = (0, node_crypto_1.randomUUID)();
            await ok(world.invoke(`custom_${type}_lines_create`, {
                recordId: id,
                legalEntityId: owner,
                values: {
                    [field('lines_line_number')]: String(ids.length + 1),
                    [field('lines_amount')]: line.amount,
                    [field('lines_item')]: type === 'credit_note' && !line.role
                        ? 'Credit'
                        : (0, exports.role)(line.role ?? (side === 'bill' ? 'expense' : 'revenue')),
                    ...(line.code && { [field('lines_tax_code')]: line.code }),
                    ...(line.from && { [field('lines_recognize_from')]: line.from }),
                    ...(line.months !== undefined && {
                        [field('lines_recognition_periods')]: String(line.months),
                    }),
                },
                relations: {
                    [`${NS}relation.custom_${type}_lines_parent`]: recordId,
                    ...(line.job && {
                        [`${NS}relation.custom_${type}_lines_unit`]: line.job,
                    }),
                    ...line.links,
                },
            }));
            ids.push({ recordId: id, revision: 1 });
        }
        const issueOperation = `custom_${type}_action_issue`;
        const preview = () => (0, billing_drafts_world_js_1.previewPosting)(pool, world, issueOperation, recordId, owner);
        return {
            recordId,
            lineIds: ids.map((line) => line.recordId),
            preview,
            review: () => app.entry.run(MANAGER, (view) => app.operationGateway
                .prepareIssueConfirmation(view, `${NS}operation.${issueOperation}`, recordId, owner)
                .then(({ review }) => review)),
            issue: async (total) => ok(world.invoke(issueOperation, {
                recordId,
                expectedRevision: 1,
                arguments: {
                    total,
                    postingDigest: (await preview()).postingDigest,
                    lineSetDigest: (0, index_js_1.openItemLineSetDigest)(ids),
                },
            })),
            /** MONEY-ASKS-1: `said` is the reason and the answer; none by a step. */
            void: (said = {}) => ok(world.invoke(`custom_${type}_action_void`, {
                recordId,
                expectedRevision: 2,
                arguments: said,
            })),
        };
    };
    /** The page's review of a run, an early end or an undo, and its yes. */
    const press = async (operationId, owner, ends) => app.entry.run(MANAGER, async (view) => {
        const { review, grant } = await app.operationGateway.prepareIssueConfirmation(view, operationId, owner, owner, undefined, undefined, true, ends);
        const result = await app.operationGateway.invoke(view, {
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input: review.input,
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
            confirmationGrant: grant,
        }, app.operationMediation.issueInvocation(view, 'UI'));
        strict_1.default.equal(result.outcome, 'succeeded');
        return review;
    });
    const NET = `sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)`;
    const FROM = `FROM platform.ledger_lines l JOIN platform.ledger_entries x USING (tenant_id,environment_id,entry_id)
     JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(l.tenant_id,l.environment_id,l.company_id,l.account_id)
     LEFT JOIN platform.ledger_dimension_sets s ON (s.tenant_id,s.environment_id,s.company_id,s.set_id)=
       (l.tenant_id,l.environment_id,l.company_id,l.dimension_set_id)`;
    const figures = async (sql, values) => Object.fromEntries((await pool.query(sql, [
        ...scope,
        ...values,
    ])).rows.map((r) => [r.name, Number(r.net)]));
    /** Net debit in cents per account and job; `-` where a line names none. */
    const books = (owner, names = {}) => figures(`SELECT a.account_code||' '||coalesce($4::jsonb->>(s.members->0->>'recordId'),'-') AS name, ${NET}::text AS net ${FROM}
        WHERE (l.tenant_id,l.environment_id,l.company_id)=($1,$2,$3) GROUP BY 1 HAVING ${NET}<>0 ORDER BY 1`, [
        owner,
        JSON.stringify(Object.fromEntries(Object.entries(names).map(([k, v]) => [v, k]))),
    ]);
    /** Net debit in cents of one job, by month. */
    const byMonth = (owner, record) => figures(`SELECT to_char(x.accounting_date,'YYYY-MM') AS name, ${NET}::text AS net ${FROM}
        WHERE (l.tenant_id,l.environment_id,l.company_id)=($1,$2,$3) AND s.members->0->>'recordId'=$4
        GROUP BY 1 HAVING ${NET}<>0 ORDER BY 1`, [owner, record]);
    return {
        app,
        steps: {
            app,
            databaseUrl,
            world,
            pool,
            scope,
            principal,
            party,
            said,
            trusted,
            company,
            job,
            archive,
            unitTable,
            document,
            press,
            runAll: async (owner, times) => {
                for (let n = 0; n < times; n += 1)
                    await press(exports.RUN, owner);
            },
            books,
            byMonth,
        },
    };
}
