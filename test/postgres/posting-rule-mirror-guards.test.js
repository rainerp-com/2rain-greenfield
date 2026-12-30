"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-225 (estimate 70 s)
/**
 * POSTING-RULES-2 on PostgreSQL (batch-246 integration review H1 and H2):
 * an owner's posting rules beside a linked step, a bank deposit and a fixed
 * asset in one company, every balance asserted.
 *
 * The record types, lifecycles, rules and the linked step are Customize
 * patches (test/helpers/posting-rule-fixture.ts) installed at boot. Every
 * step and edit goes through the real gateway and the generic press, which
 * calls `platform.posting_rule_step` (0210) in the write's transaction; the
 * deposit is the bookkeeping page's operation through the gateway; the asset
 * registration is the register's own function (0206). Books, accounts and
 * designations are rows written here.
 *
 * Proves, each red without migration 0211:
 * - a deposited cash sale's Cancel (its rule's reverse step) is refused while
 *   the deposit is live, and nothing is reversed (review H2 scenario A);
 * - a cash sale posted and cancelled offers neither its post nor its mirror as
 *   an undeposited receipt, and a deposit naming its post line is refused
 *   (scenario B), while a standing cash sale is still offered;
 * - an asset purchase whose cost is a registered asset's cost line cannot be
 *   cancelled, and a purchase posted and cancelled cannot be registered
 *   (scenario C);
 * - beside them, a linked step on a ruled type's unruled move (Return) runs
 *   and posts nothing, and the forfeit rule posts once (review H1);
 * - a Job ticket whose ENDED rule reads a stored total of its lines takes
 *   its post step, posts nothing and is not held: a line edit rewrites the
 *   total (BATCH-249C, the M-3 ruling: an ended rule holds only a record it
 *   really posted, proved in posting-rule-customize-form).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const erp_capabilities_js_1 = require("../../apps/api/src/erp-capabilities.js");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const inventory_provider_error_mappings_js_1 = require("../../packages/postgres-provider/src/inventory-provider-error-mappings.js");
const inventory_write_invariants_js_1 = require("../../packages/postgres-provider/src/inventory-write-invariants.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const surface_runtime_js_1 = require("../../apps/web/src/surface-runtime.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const posting_rule_fixture_js_1 = require("../helpers/posting-rule-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const ns = 'northstar.app:';
const role = (name) => `northstar.ledger:role.${name}`;
const field = (local) => `${ns}field.custom_${local}`;
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
(0, node_test_1.default)('POSTING-RULES-2: posting rules beside a linked step, a bank deposit and a fixed asset keep every balance', async () => {
    const name = 'posting-rule-mirror';
    await (0, postgres_js_1.withEphemeralPostgres)(name, async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const { authored, bindings } = (0, posting_rule_fixture_js_1.postingRuleCustomized)([
            posting_rule_fixture_js_1.forfeitMember,
            ...posting_rule_fixture_js_1.handoffPatches,
            (0, posting_rule_fixture_js_1.handoffStep)('return'),
            ...posting_rule_fixture_js_1.mirrorGuardPatches,
            ...posting_rule_fixture_js_1.endedTotalPatches,
            ...(0, posting_rule_fixture_js_1.endedTotalRule)(),
        ]);
        const runtime = await (0, composed_application_runtime_js_1.createComposedApplicationRuntime)({
            capabilityOperationExecutorFactories: erp_capabilities_js_1.CAPABILITY_EXECUTOR_FACTORIES,
            compiledApplication: (0, open_item_fixture_js_1.installableOpenItems)(authored, bindings),
            databaseUrl,
            tenantSlug: name,
            migrationsDirectory: customization_fixture_js_1.migrationsDirectory,
            inventoryScopeProvisioning: composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE,
            localDemoIdentity: true,
            providerErrorMappings: inventory_provider_error_mappings_js_1.INVENTORY_PROVIDER_ERROR_MAPPINGS,
            writeInvariants: inventory_write_invariants_js_1.INVENTORY_WRITE_INVARIANTS,
        });
        try {
            await proof(pool, runtime, (0, agent_world_js_1.worldOver)(runtime, String(connection.database), databaseUrl, name), name);
        }
        finally {
            await runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
async function proof(pool, runtime, world, tenantSlug) {
    const { tenant, environment, release, fence } = (await pool.query('SELECT p.tenant_id AS tenant,p.environment_id AS environment,p.release_id AS release,p.fence::text AS fence FROM platform.active_release_pointers p JOIN platform.tenants tn ON tn.id=p.tenant_id WHERE tn.slug=$1', [tenantSlug])).rows[0];
    const scope = [tenant, environment];
    /** A statement in one READ COMMITTED transaction under the trusted scope. */
    const trusted = async (sql, params, principal = null) => {
        const db = await pool.connect();
        try {
            await db.query('BEGIN ISOLATION LEVEL READ COMMITTED');
            await db.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',coalesce($3,''),true)", [...scope, principal]);
            const rows = (await db.query(sql, [...params])).rows;
            await db.query('COMMIT');
            return rows;
        }
        catch (error) {
            await db.query('ROLLBACK');
            throw error;
        }
        finally {
            db.release();
        }
    };
    const refusal = (pending) => pending.then(() => 'admitted', (error) => String(error.message));
    const outcome = (pending) => pending.then((result) => result.outcome === 'succeeded' ? 'succeeded' : JSON.stringify(result), (error) => [error, error.cause]
        .filter(Boolean)
        .map((e) => String(e.message ?? e))
        .join(' <- '));
    // Books, accounts (code, role) and the rule roles' designations.
    const accounts = new Map();
    await trusted('SELECT north_star_internal.ledger_provision_company($1)', [
        agent_world_js_1.COMPANY,
    ]);
    await trusted('SELECT north_star_internal.ledger_set_books_start($1,$2)', [
        agent_world_js_1.COMPANY,
        '2026-01-01',
    ]);
    const designated = [
        'undeposited_funds',
        'revenue',
        'fixed_asset',
        'accrued_liability',
        'other_current_liability',
        'other_income',
    ];
    for (const [code, kind] of [
        ['1000', 'cash'],
        ['1050', 'undeposited_funds'],
        ['1500', 'fixed_asset'],
        ['1590', 'accumulated_depreciation'],
        ['2100', 'accrued_liability'],
        ['2300', 'other_current_liability'],
        ['4000', 'revenue'],
        ['4900', 'other_income'],
        ['6100', 'expense'],
        ['6900', 'other_expense'],
    ]) {
        const id = (0, node_crypto_1.randomUUID)();
        accounts.set(code, id);
        await trusted('SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)', [agent_world_js_1.COMPANY, id, code, role(kind), `Account ${code}`]);
        if (designated.includes(kind))
            await pool.query('INSERT INTO platform.ledger_account_bindings(tenant_id,environment_id,company_id,role_id,account_id) VALUES ($1,$2,$3,$4,$5)', [...scope, agent_world_js_1.COMPANY, role(kind), id]);
    }
    /** A principal whose published role holds exactly these grants. */
    const principalWith = async (grants) => {
        const roleId = (0, node_crypto_1.randomUUID)();
        await pool.query('INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)', [...scope, roleId, `rules_${roleId.slice(0, 8)}`]);
        for (const [permission, resource] of grants)
            await pool.query('INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES ($1,$2,$3,$4,$5)', [...scope, roleId, permission, resource]);
        const principal = (0, node_crypto_1.randomUUID)();
        await pool.query('INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,NULL)', [...scope, principal, roleId]);
        return principal;
    };
    const depositor = await principalWith([
        [
            'northstar.ledger:permission.bank_deposit',
            'northstar.ledger:capability.bank',
        ],
    ]);
    const registrar = await principalWith([
        [
            'northstar.ledger:permission.assets_configure',
            'northstar.ledger:capability.fixed_assets',
        ],
    ]);
    // Records, steps and what the journal holds for each.
    const revisions = new Map();
    const created = async (type, values, relations = {}) => {
        const recordId = (0, node_crypto_1.randomUUID)();
        const made = await outcome(world.invoke(`custom_${type}_create`, {
            recordId,
            legalEntityId: agent_world_js_1.COMPANY,
            values: Object.fromEntries(Object.entries(values).map(([k, v]) => [field(`${type}_${k}`), v])),
            relations,
        }));
        strict_1.default.equal(made, 'succeeded', `${type} not created: ${made}`);
        revisions.set(recordId, 1);
        return recordId;
    };
    const stepOf = async (type, action, recordId) => {
        const result = await outcome(world.invoke(`custom_${type}_action_${action}`, {
            recordId,
            expectedRevision: revisions.get(recordId),
        }));
        if (result === 'succeeded')
            revisions.set(recordId, revisions.get(recordId) + 1);
        return result;
    };
    /**
     * POSTING-RULES-3 (review M-1): presses a step on the record's own page,
     * as the person does, and returns the page the press answers with.
     */
    const pressOnPage = async (type, label, recordId) => {
        const pageUrl = '/?' +
            new URLSearchParams({
                surface: `${ns}surface.custom_${type}_detail`,
                record: recordId,
                [`${ns}parameter.custom_${type}_get_legal_entity_scope`]: agent_world_js_1.COMPANY,
            }).toString();
        const gateways = {
            queryGateway: runtime.queryGateway,
            operationGateway: runtime.operationGateway,
            operationMediation: runtime.operationMediation,
        };
        const page = await runtime.entry.run(MANAGER, (view) => (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(view, pageUrl, gateways));
        strict_1.default.equal(page.statusCode, 200, page.html);
        const hidden = (html) => Object.fromEntries(Array.from(html.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)">/gu), (m) => [m[1], m[2].replaceAll('&quot;', '"')]));
        const form = Array.from(page.html.matchAll(/<form\b[^>]*>([\s\S]*?)<\/form>/gu), (m) => m[1]).find((candidate) => new RegExp(`>\\s*${label}\\s*</button>`, 'u').test(candidate));
        strict_1.default.ok(form, `the ${type} page offers ${label}`);
        const fields = hidden(form);
        const button = new RegExp(`<button[^>]*\\bname="([^"]+)"[^>]*\\bvalue="([^"]*)"[^>]*>\\s*${label}\\s*</button>`, 'u').exec(form);
        if (button)
            fields[button[1]] = button[2];
        const press = (input) => runtime.entry.run(MANAGER, (view) => (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(view, pageUrl, input, gateways));
        let answered = await press(fields);
        // A move a person confirms: confirm, as the page asks.
        if (answered.statusCode === 200)
            answered = await press(hidden(answered.html));
        return answered;
    };
    /** The plain sentence a refused press shows, or the page when there is none. */
    const pageSentence = (page) => page.statusCode === 422
        ? (/<main role="alert" data-plain-refusal>[\s\S]*?<p>([\s\S]*?)<\/p>/u.exec(page.html)?.[1] ?? page.html)
        : `${page.statusCode} ${page.html}`;
    const stateOf = async (type, recordId) => String((await world.read(`custom_${type}`, recordId)).values[`${ns}derived_state_field.machine.custom_${type}`] ?? '');
    const entriesOf = async (record) => (await pool.query(`SELECT x.entry_id AS "entryId", x.entry_number::text AS number, x.reason_code AS reason,
                x.source_line_set_version::text AS ordinal,
                (SELECT json_agg(json_build_array(a.account_code, l.side, l.amount::text) ORDER BY l.line_number)
                   FROM platform.ledger_lines l JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
                  WHERE (l.tenant_id,l.environment_id,l.entry_id)=(x.tenant_id,x.environment_id,x.entry_id)) AS lines
           FROM platform.ledger_entries x
          WHERE (x.tenant_id,x.environment_id,x.record_id)=($1,$2,$3)
          ORDER BY x.entry_number`, [...scope, record])).rows;
    const companyRevision = async () => (await runtime.entry.run(MANAGER, (view) => runtime.queryGateway.invoke(view, {
        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: `${ns}query.legal_entity_get`,
        arguments: { recordId: agent_world_js_1.COMPANY },
    }))).records[0].revision;
    /** The bookkeeping page's deposit, through the gateway. */
    const deposit = async (entryNumbers, total) => outcome(world.invoke('bookkeeping_bank_deposit', {
        recordId: agent_world_js_1.COMPANY,
        expectedRevision: await companyRevision(),
        arguments: {
            date: '2026-12-16',
            bankAccountId: '1000',
            receipts: entryNumbers.join(', '),
            expectedTotal: total,
        },
    }));
    const candidates = async () => (await trusted('SELECT platform.bank_deposit_candidates($1,$2,$3) AS c', [agent_world_js_1.COMPANY, release, fence], depositor))[0].c.map((c) => `${c.entryId}:${c.lineNumber}`);
    const register = (source, record, entityId = posting_rule_fixture_js_1.ASSET_BUY) => refusal(trusted('SELECT platform.fixed_asset_register($1,$2,$3) AS r', [
        agent_world_js_1.COMPANY,
        (0, node_crypto_1.randomUUID)(),
        JSON.stringify({
            entityId,
            recordId: record,
            sourceEntryId: source,
            sourceLineNumber: 1,
            residual: '0',
            inService: '2026-12-15',
            lifeMonths: 36,
            method: 'straightLine',
            accumulatedAccountId: accounts.get('1590'),
            expenseAccountId: accounts.get('6100'),
            disposalAccountId: accounts.get('6900'),
        }),
    ], registrar));
    // H1 beside: the forfeit rule posts once; a linked step on Return (a move
    // that never touches the posted state) runs and posts nothing.
    const client = (0, node_crypto_1.randomUUID)();
    strict_1.default.equal(await outcome(world.invoke('custom_client_create', {
        recordId: client,
        values: { [field('client_name')]: 'A client' },
        relations: {},
    })), 'succeeded');
    const depositRecord = (kept) => created('deposit', {
        name: 'Deposit',
        currency: 'CAD',
        received_on: '2026-12-10',
        amount: '400',
        kept,
    }, { [`${ns}relation.custom_deposit_client`]: client });
    const forfeited = await depositRecord('150');
    strict_1.default.equal(await stepOf('deposit', 'forfeit', forfeited), 'succeeded');
    const returned = await depositRecord('90');
    const handoff = await created('handoff', { name: 'Handoff' }, { [`${ns}relation.custom_handoff_deposit`]: returned });
    // A move with a linked step is confirmed from its review on the page only.
    const completeOp = `${ns}operation.custom_handoff_action_complete`;
    const completed = await outcome(runtime.entry.run(MANAGER, async (view) => {
        const prepared = await runtime.operationGateway.prepareMoveReview(view, runtime.operationMediation.issueInvocation(view, 'UI'), completeOp, handoff, agent_world_js_1.COMPANY);
        strict_1.default.ok(prepared.grant, 'the linked move review gave no grant');
        return runtime.operationGateway.invoke(view, {
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId: completeOp,
            input: prepared.input ?? null,
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
            confirmationGrant: prepared.grant ?? null,
        }, runtime.operationMediation.issueInvocation(view, 'UI'));
    }));
    strict_1.default.equal(completed, 'succeeded', `the handoff was not completed: ${completed}`);
    strict_1.default.match(await stateOf('deposit', returned), /returned/u, 'the linked step did not move the deposit to Returned');
    strict_1.default.deepEqual((await entriesOf(returned)).length + (await entriesOf(handoff)).length, 0, 'a linked step on an unruled move posted');
    strict_1.default.deepEqual((await entriesOf(forfeited)).map((e) => [e.reason, e.lines]), [
        [
            'postingRule.post',
            [
                ['2300', 'D', '15000'],
                ['4900', 'C', '15000'],
            ],
        ],
    ]);
    // Scenario A: a deposited cash sale cannot be cancelled.
    const sale = (amount) => created('cash_sale', {
        name: 'Sale',
        currency: 'CAD',
        sold_on: '2026-12-12',
        amount,
    });
    const deposited = await sale('500');
    strict_1.default.equal(await stepOf('cash_sale', 'post', deposited), 'succeeded');
    const [depositedPost] = await entriesOf(deposited);
    strict_1.default.deepEqual(depositedPost.lines, [
        ['1050', 'D', '50000'],
        ['4000', 'C', '50000'],
    ]);
    const made = await deposit([depositedPost.number], '500.00');
    strict_1.default.equal(made, 'succeeded', `the cash sale was not deposited: ${made}`);
    const refusedCancel = await stepOf('cash_sale', 'cancel', deposited);
    strict_1.default.match(refusedCancel, /This record's money is in a bank deposit\. Void the deposit first, then take this step\./u, `a deposited cash sale was cancelled (H2 scenario A): ${refusedCancel}`);
    // Review M-1: the person pressing Cancel on the page reads that sentence.
    strict_1.default.equal(pageSentence(await pressOnPage('cash_sale', 'Cancel', deposited)), 'This record&#39;s money is in a bank deposit. Void the deposit first, then take this step.', 'the page did not say why a deposited cash sale cannot be cancelled');
    strict_1.default.equal((await entriesOf(deposited)).length, 1, 'the refused cancel left a mirror');
    strict_1.default.match(await stateOf('cash_sale', deposited), /posted/u);
    // Scenario B: a cash sale posted and cancelled is not an undeposited
    // receipt; a standing one still is.
    const cancelled = await sale('200');
    strict_1.default.equal(await stepOf('cash_sale', 'post', cancelled), 'succeeded');
    strict_1.default.equal(await stepOf('cash_sale', 'cancel', cancelled), 'succeeded');
    const [cancelledPost, cancelledMirror] = await entriesOf(cancelled);
    strict_1.default.deepEqual([cancelledPost.reason, cancelledMirror.reason, cancelledMirror.lines], [
        'postingRule.post',
        'postingRule.reverse',
        [
            ['1050', 'C', '20000'],
            ['4000', 'D', '20000'],
        ],
    ]);
    const standing = await sale('300');
    strict_1.default.equal(await stepOf('cash_sale', 'post', standing), 'succeeded');
    const [standingPost] = await entriesOf(standing);
    const offered = await candidates();
    strict_1.default.ok(offered.includes(`${standingPost.entryId}:1`), `a standing cash sale is not offered: ${offered.join(' ')}`);
    strict_1.default.ok(!offered.some((c) => c.startsWith(cancelledPost.entryId) ||
        c.startsWith(cancelledMirror.entryId)), `a reversed cash sale is offered as a receipt (H2 scenario B): ${offered.join(' ')}`);
    const reversedDeposit = await deposit([cancelledPost.number], '200.00');
    strict_1.default.match(reversedDeposit, /bank\.notUndepositedReceipt/u, `a reversed cash sale was deposited (H2 scenario B): ${reversedDeposit}`);
    // Scenario C: a capitalized purchase cannot be cancelled; a cancelled one
    // cannot be registered.
    const purchase = (cost) => created('asset_purchase', {
        name: 'Purchase',
        currency: 'CAD',
        bought_on: '2026-12-11',
        cost,
    });
    const capitalized = await purchase('1200');
    strict_1.default.equal(await stepOf('asset_purchase', 'approve', capitalized), 'succeeded');
    const [capitalizedPost] = await entriesOf(capitalized);
    strict_1.default.equal(await register(capitalizedPost.entryId, capitalized), 'admitted');
    const inService = 'The cost booked here is registered as a fixed asset in service. Withdraw that asset first (reverse its posted depreciation before that), or leave this as it is: what you owe the supplier is lowered with a supplier credit, not on the Fixed asset account, and your bookkeeper corrects the rest with a journal entry.';
    const refusedMirror = await stepOf('asset_purchase', 'cancel', capitalized);
    strict_1.default.ok(refusedMirror.includes(inService), `a capitalized purchase was cancelled (H2 scenario C): ${refusedMirror}`);
    strict_1.default.equal(pageSentence(await pressOnPage('asset_purchase', 'Cancel', capitalized)), inService, 'the page did not say why a capitalized purchase cannot be cancelled');
    strict_1.default.equal((await entriesOf(capitalized)).length, 1);
    const withdrawn = await purchase('800');
    strict_1.default.equal(await stepOf('asset_purchase', 'approve', withdrawn), 'succeeded');
    strict_1.default.equal(await stepOf('asset_purchase', 'cancel', withdrawn), 'succeeded');
    const [withdrawnPost, withdrawnMirror] = await entriesOf(withdrawn);
    strict_1.default.match(await register(withdrawnPost.entryId, withdrawn), /fixedAsset\.costLineRefused/u, 'a reversed purchase was registered as an asset (H2 scenario C)');
    strict_1.default.match(await register(withdrawnMirror.entryId, withdrawn), /fixedAsset\.costLineRefused/u, 'a rule mirror was registered as an asset');
    // Review L-2 (BATCH-249C): a rule that CREDITS a fixed asset; its mirror's
    // first line DEBITS it, and only the rule-mirror clause says it never stands.
    const sold = await created('asset_sale', {
        name: 'Sale',
        currency: 'CAD',
        sold_on: '2026-12-11',
        cost: '300',
    });
    strict_1.default.equal(await stepOf('asset_sale', 'approve', sold), 'succeeded');
    strict_1.default.equal(await stepOf('asset_sale', 'cancel', sold), 'succeeded');
    const [salePost, saleMirror] = await entriesOf(sold);
    strict_1.default.deepEqual(salePost.lines[0], ['1500', 'C', '30000']);
    strict_1.default.deepEqual(saleMirror.lines[0], ['1500', 'D', '30000']);
    strict_1.default.match(await register(saleMirror.entryId, sold, posting_rule_fixture_js_1.ASSET_SALE), /fixedAsset\.costLineRefused/u, 'a rule mirror that debits a fixed asset was registered (review L-2)');
    // M1 (narrowed by BATCH-249C): an ended rule holds only what it really posted.
    const ticket = await created('job_ticket', {
        name: 'Ticket',
        currency: 'CAD',
        ticket_date: '2026-12-12',
    });
    const ticketLines = [];
    for (const [index, amount] of ['10', '20'].entries()) {
        const line = (0, node_crypto_1.randomUUID)();
        ticketLines.push(line);
        strict_1.default.equal(await outcome(world.invoke('custom_job_ticket_lines_create', {
            recordId: line,
            legalEntityId: agent_world_js_1.COMPANY,
            values: {
                [field('job_ticket_lines_line_number')]: String(index + 1),
                [field('job_ticket_lines_amount')]: amount,
            },
            relations: {
                [`${ns}relation.custom_job_ticket_lines_parent`]: ticket,
            },
        })), 'succeeded');
    }
    const ticketRow = () => world.read('custom_job_ticket', ticket);
    const total = async () => String((await ticketRow()).values[field('job_ticket_total')]);
    strict_1.default.equal(await total(), '30.00');
    revisions.set(ticket, (await ticketRow()).revision);
    strict_1.default.equal(await stepOf('job_ticket', 'post', ticket), 'succeeded');
    strict_1.default.equal((await entriesOf(ticket)).length, 0, 'an ended rule posted on its post step');
    const lineRevisions = new Map();
    const adjust = async (amount) => {
        const line = ticketLines[0];
        const result = await outcome(world.invoke('custom_job_ticket_lines_action_adjust', {
            recordId: line,
            expectedRevision: lineRevisions.get(line) ??
                (await world.read('custom_job_ticket_lines', line)).revision,
            arguments: { [field('job_ticket_lines_amount')]: amount },
        }));
        return result;
    };
    // BATCH-249C (POSTING-RULES-3 M-3 ruling): the ticket took the step after
    // its rule ended and posted nothing, so nothing holds it: the line move
    // goes through and the stored total follows. (A record that really posted
    // under a rule ended later stays held: posting-rule-customize-form.)
    const freeAdjust = await adjust('15');
    strict_1.default.equal(freeAdjust, 'succeeded', `a ticket that took its step after its rule ended stayed held: ${freeAdjust}`);
    strict_1.default.equal(await total(), '35.00');
    // Its reverse step has nothing to reverse.
    revisions.set(ticket, (await ticketRow()).revision);
    strict_1.default.equal(await stepOf('job_ticket', 'undo', ticket), 'succeeded');
    strict_1.default.equal((await entriesOf(ticket)).length, 0);
    // Every balance of the company, from the lines and from the projection.
    const balances = Object.fromEntries((await pool.query(`SELECT a.account_code AS code, sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::text AS net
           FROM platform.ledger_lines l JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
          WHERE (l.tenant_id,l.environment_id,l.company_id)=($1,$2,$3) GROUP BY 1 ORDER BY 1`, [...scope, agent_world_js_1.COMPANY])).rows.map((r) => [r.code, r.net]));
    strict_1.default.deepEqual(balances, {
        '1000': '50000', // the deposit
        '1050': '30000', // 500 - 500 deposited + 200 - 200 + 300
        '1500': '120000', // 1200 + 800 - 800
        '2100': '-120000',
        '2300': '15000',
        '4000': '-80000', // -500 - 200 + 200 - 300
        '4900': '-15000',
    });
    const projected = (await pool.query(`SELECT count(*)::text AS mismatched FROM (
         SELECT b.account_id, sum(b.debit_total - b.credit_total) AS net FROM platform.ledger_balances b
          WHERE (b.tenant_id,b.environment_id,b.company_id)=($1,$2,$3) GROUP BY 1) p
       FULL JOIN (SELECT l.account_id, sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END) AS net
          FROM platform.ledger_lines l WHERE (l.tenant_id,l.environment_id,l.company_id)=($1,$2,$3) GROUP BY 1) s
         USING (account_id) WHERE p.net IS DISTINCT FROM s.net`, [...scope, agent_world_js_1.COMPANY])).rows[0].mismatched;
    strict_1.default.equal(projected, '0', 'the balance projection differs from the lines');
}
