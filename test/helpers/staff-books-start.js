"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.LEDGER_BOOKS_GRANT = exports.STAFF_ACCOUNT_PUT = exports.STAFF_BOOKS_START = void 0;
exports.provisionStaffBookkeeper = provisionStaffBookkeeper;
exports.unseatOwner = unseatOwner;
exports.assertSeatedBookkeeper = assertSeatedBookkeeper;
exports.holdsFor = holdsFor;
exports.companyRevision = companyRevision;
exports.storedBooks = storedBooks;
exports.staffLedgerCommands = staffLedgerCommands;
exports.staffStartBooks = staffStartBooks;
exports.staffPutAccounts = staffPutAccounts;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const staff_document_stock_js_1 = require("./staff-document-stock.js");
const staff_books_form_js_1 = require("./staff-books-form.js");
const NS = 'northstar.app:';
exports.STAFF_BOOKS_START = NS + 'operation.bookkeeping_books_start_set';
exports.STAFF_ACCOUNT_PUT = NS + 'operation.bookkeeping_account_put';
const STAFF_CHART_SETUP = NS + 'operation.bookkeeping_chart_setup';
exports.LEDGER_BOOKS_GRANT = [
    'northstar.ledger:permission.books_configure',
    'northstar.ledger:capability.books',
];
/**
 * The installed staff fixture lacks the ledger configuration permission.
 * As in ledger-books-by-hand.test.ts,
 * this adds one fixture role holding only that grant and one membership for
 * `principal` scoped to `company` (never unscoped). Nothing else is granted,
 * no approval is simulated, and `revoke` ends the membership.
 */
async function provisionStaffBookkeeper(pool, realm, principal, company) {
    const { tenantId, environmentId } = realm;
    const role = (0, node_crypto_1.randomUUID)();
    {
        await pool.query('INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)', [
            tenantId,
            environmentId,
            role,
            'test-books-configure-' + role.slice(0, 8),
        ]);
        await pool.query('INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES ($1,$2,$3,$4,$5)', [tenantId, environmentId, role, ...exports.LEDGER_BOOKS_GRANT]);
        await pool.query('INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,$5)', [tenantId, environmentId, principal, role, company]);
    }
    return {
        role,
        async revoke() {
            const revoked = await pool.query(`UPDATE platform.current_policy_memberships SET revoked_at=clock_timestamp()
          WHERE (tenant_id,environment_id,principal_id,role_id)=($1,$2,$3,$4) AND revoked_at IS NULL`, [tenantId, environmentId, principal, role]);
            strict_1.default.equal(revoked.rowCount, 1, 'the fixture membership was not live');
        },
    };
}
/**
 * OWNER-SEAT-1: the install step seats the owner, so a seated owner already
 * holds every published permission and its engine grants. A test that must
 * observe an owner WITHOUT `permission` revokes that one seat row (the seat
 * sync never revives a revoked row). Disclosed as fixture state in each use.
 */
async function unseatOwner(pool, realm, permission) {
    const revoked = await pool.query(`UPDATE platform.current_policy_permission_grants g SET revoked_at=clock_timestamp()
       FROM platform.current_policy_roles r
      WHERE (r.tenant_id,r.environment_id,r.role_id)=(g.tenant_id,g.environment_id,g.role_id)
        AND r.tenant_id=$1 AND r.environment_id=$2 AND r.role_key='staff-owner'
        AND g.permission_id=$3 AND g.revoked_at IS NULL`, [realm.tenantId, realm.environmentId, permission]);
    strict_1.default.equal(revoked.rowCount, 1, 'the owner was not seated with ' + permission);
}
/** OWNER-SEAT-1: the owner's books grant comes from the install seat alone. */
async function assertSeatedBookkeeper(pool, realm, principal, company) {
    strict_1.default.equal(await holdsFor(pool, realm, principal, exports.LEDGER_BOOKS_GRANT[0], company), true, 'the install step did not seat the owner with the books grant');
}
/** Whether `principal` currently holds `permission` for `company`. */
async function holdsFor(pool, realm, principal, permission, company) {
    const { rows } = await pool.query(`SELECT count(*)::int AS n FROM platform.current_policy_memberships m
     JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
     JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
     WHERE (m.tenant_id,m.environment_id,m.principal_id,g.permission_id)=($1,$2,$3,$4)
       AND m.revoked_at IS NULL AND r.revoked_at IS NULL AND g.revoked_at IS NULL
       AND (m.legal_entity_id IS NULL OR m.legal_entity_id=$5)`, [realm.tenantId, realm.environmentId, principal, permission, company]);
    return rows[0].n > 0;
}
/** The released legal-entity master's stored revision for `company`. */
async function companyRevision(pool, realm, company) {
    const { tenantId, environmentId } = realm;
    const master = (await pool.query(`SELECT v->>'physicalTableName' AS "tableName", v#>>'{optimisticRevision,column}' AS column
         FROM platform.active_release_pointers p
         JOIN platform.tenant_release_projection_links projection USING (tenant_id, environment_id, release_id)
         JOIN platform.tenant_release_chunk_links chunk USING (tenant_id, environment_id, release_id, projection_instance_id)
         JOIN platform.release_artifact_blobs blob ON blob.content_hash = chunk.chunk_hash
           AND blob.artifact_kind = 'projectionChunk'
         CROSS JOIN jsonb_array_elements(convert_from(blob.canonical_bytes, 'UTF8')::jsonb->'entities') v
        WHERE (p.tenant_id, p.environment_id) = ($1,$2)
          AND projection.projection_family_id = 'northstar.compiler:projection-family.storage-target'
          AND v ? 'legalEntityMaster'`, [tenantId, environmentId])).rows;
    strict_1.default.equal(master.length, 1, 'one released legal-entity master');
    const quoted = (name) => `"${name.replaceAll('"', '""')}"`;
    const { rows } = await pool.query(`SELECT ${quoted(master[0].column)}::text AS revision
       FROM north_star_module.${quoted(master[0].tableName)}
      WHERE (tenant_id, environment_id, record_id) = ($1,$2,$3)`, [tenantId, environmentId, company]);
    strict_1.default.equal(rows.length, 1, 'no stored company ' + company);
    return Number(rows[0].revision);
}
/** What books start and account put persist for `company`, read directly. */
async function storedBooks(pool, realm, company) {
    const scope = [realm.tenantId, realm.environmentId, company];
    return {
        companies: (await pool.query(`SELECT to_char(books_start,'YYYY-MM-DD') AS start FROM platform.ledger_companies
         WHERE (tenant_id,environment_id,company_id)=($1,$2,$3)`, scope)).rows,
        accounts: (await pool.query(`SELECT account_id,account_code,kind_role_id,active,label FROM platform.ledger_accounts
         WHERE (tenant_id,environment_id,company_id)=($1,$2,$3) ORDER BY account_code`, scope)).rows,
        // Spent ledger approvals whose input names this company.
        consumed: (await pool.query(`SELECT operation_id AS operation, principal_id::text AS principal, count(*)::int AS n
         FROM platform.ledger_approval_grants
         WHERE (tenant_id,environment_id)=($1,$2) AND input->>'recordId'=$3::text
           AND consumed_at IS NOT NULL
         GROUP BY operation_id, principal_id ORDER BY operation_id, principal_id`, scope)).rows,
    };
}
/**
 * Confirmed requests through the signed-in staff gateway. `send` returns
 * 'succeeded' with its trust, or the refusal's message and code; sending
 * the same prepared command again is a retry under the same key.
 */
async function staffLedgerCommands(f, handle) {
    const { entry, operationGateway, operationMediation } = await (0, staff_document_stock_js_1.staffDocumentGateway)(f, handle);
    const prepare = (operationId, input) => entry.run({}, (view) => Promise.resolve({
        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId,
        input,
        idempotencyKey: (0, node_crypto_1.randomUUID)(),
        confirmationGrant: operationMediation.issueConfirmationGrant(view, operationId, input),
    }));
    const send = (command) => entry
        .run({}, (view) => operationGateway.invoke(view, command, operationMediation.issueInvocation(view, 'UI')))
        .then((result) => result.outcome === 'succeeded'
        ? { text: 'succeeded', trust: result.trust }
        : {
            text: `${result.outcome} ${JSON.stringify(result)}`,
            trust: undefined,
        }, (error) => ({
        text: `${String(error.message)} ${String(error.code)}`,
        trust: undefined,
    }));
    return { prepare, send };
}
/**
 * Starts `company`'s books on `date` and adds the starter or individual accounts
 * through the published bookkeeping operations, each confirmed and retried
 * once. Requires an existing `books_configure` holding for the signed-in
 * principal (see `provisionStaffBookkeeper`). Returns the stored account ID
 * for each kind.
 */
async function staffStartBooks(f, handle, principal, company, date, accounts, via = 'gateway') {
    return staffPutAccounts(f, handle, principal, company, accounts, via, date);
}
/** Without a new start date, add accounts to an existing set of books.
 * Both paths confirm each operation and check its retry against stored facts. */
async function staffPutAccounts(f, handle, principal, company, accounts, via, startDate) {
    const { pool } = f;
    const realm = f.realm;
    const before = await storedBooks(pool, realm, company);
    const gateway = via === 'gateway' ? await staffLedgerCommands(f, handle) : undefined;
    const form = via === 'form' ? (0, staff_books_form_js_1.staffBooksForm)(f, handle) : undefined;
    const run = async (operationId, args, values) => {
        let retry;
        if (gateway) {
            const command = await gateway.prepare(operationId, {
                recordId: company,
                expectedRevision: await companyRevision(pool, realm, company),
                arguments: args,
            });
            const first = await gateway.send(command);
            strict_1.default.equal(first.text, 'succeeded', operationId + ': ' + first.text);
            retry = async () => {
                const second = await gateway.send(command);
                strict_1.default.equal(second.text, 'succeeded', 'retry: ' + second.text);
                strict_1.default.deepEqual(second.trust, first.trust, 'the retry was not a replay');
            };
        }
        else {
            strict_1.default.ok(form);
            const action = operationId === exports.STAFF_BOOKS_START
                ? staff_books_form_js_1.BOOKS_START_ACTION
                : operationId === STAFF_CHART_SETUP
                    ? NS + 'action.bookkeeping_chart_setup'
                    : staff_books_form_js_1.ACCOUNT_PUT_ACTION;
            const sent = await form.run(company, action, values);
            const receipt = (0, staff_books_form_js_1.assertBooksTaskDone)(sent.confirmed.html, action);
            retry = async () => {
                const again = await form.resend(company, sent.confirmed, sent.confirm);
                const replay = (0, staff_books_form_js_1.assertBooksTaskDone)(again.html, 'retry of ' + action);
                strict_1.default.ok(receipt === replay, action + ' returned another receipt on retry');
            };
        }
        const after = await storedBooks(pool, realm, company);
        await retry();
        strict_1.default.deepEqual(await storedBooks(pool, realm, company), after, 'a retry of ' + operationId + ' changed the books');
        return after;
    };
    const spent = (rows, operationId) => rows.find((r) => r.operation === operationId && r.principal === principal)
        ?.n ?? 0;
    let started = before;
    if (startDate === undefined) {
        strict_1.default.equal(before.companies.length, 1, 'missing company books');
        strict_1.default.notEqual(before.companies[0].start, null, 'books not started');
    }
    else {
        const date = startDate;
        const prior = before.companies[0]?.start ?? null;
        if (form) {
            strict_1.default.equal(prior, null, 'the commercial flow already had a books start');
            strict_1.default.deepEqual(before.accounts, [], 'the commercial flow already had accounts');
        }
        started = await run(exports.STAFF_BOOKS_START, { date, expectedPrior: prior }, { date, prior: prior ?? '' });
        strict_1.default.deepEqual(started.companies, [{ start: date }]);
        strict_1.default.deepEqual(started.accounts, before.accounts);
        strict_1.default.equal(spent(started.consumed, exports.STAFF_BOOKS_START), spent(before.consumed, exports.STAFF_BOOKS_START) + 1, 'books start did not spend exactly one approval');
    }
    if (accounts === 'canada-v2') {
        // The released starter creates the whole chart in one reviewed task.
        // Resolve only the six roles needed by this cycle, by explicit code.
        strict_1.default.deepEqual(started.accounts, []);
        const args = { starter: 'canada', version: '2', jurisdiction: 'CA' };
        const chart = await run(STAFF_CHART_SETUP, args, args);
        strict_1.default.deepEqual(chart.companies, started.companies);
        strict_1.default.deepEqual(chart.consumed, [
            ...started.consumed,
            { operation: STAFF_CHART_SETUP, principal, n: 1 },
        ]);
        strict_1.default.equal(chart.accounts.length, 31);
        const ids = {};
        for (const [code, kind] of Object.entries({
            '1050': 'undeposited_funds',
            '1100': 'receivable',
            '1200': 'inventory_asset',
            '2400': 'accrued_liability',
            '4000': 'revenue',
            '5000': 'cost_of_sales',
        })) {
            const rows = chart.accounts.filter((a) => a.account_code === code);
            strict_1.default.equal(rows.length, 1, code);
            const account = rows[0];
            strict_1.default.ok(account.active, code);
            strict_1.default.equal(account.kind_role_id, 'northstar.ledger:role.' + kind, code);
            ids[kind] = account.account_id;
        }
        strict_1.default.equal(new Set(Object.values(ids)).size, 6);
        return ids;
    }
    let current = started;
    const ids = {};
    for (const { code, kind, label } of accounts) {
        const prior = current;
        const account = { code, kind, label, active: 'yes' };
        current = await run(exports.STAFF_ACCOUNT_PUT, { ...account, expectedLabel: null, expectedActive: null }, { ...account, prior_label: '', prior_active: '' });
        const added = current.accounts.filter((a) => !prior.accounts.some((p) => p.account_id === a.account_id));
        strict_1.default.equal(added.length, 1, 'expected one new account for ' + code);
        strict_1.default.deepEqual({ ...added[0], account_id: undefined }, {
            account_id: undefined,
            account_code: code,
            kind_role_id: 'northstar.ledger:role.' + kind,
            active: true,
            label,
        }, 'the stored account is not the one the owner entered');
        strict_1.default.equal(spent(current.consumed, exports.STAFF_ACCOUNT_PUT), spent(prior.consumed, exports.STAFF_ACCOUNT_PUT) + 1, 'the account put did not spend exactly one approval');
        strict_1.default.deepEqual(current.companies, started.companies);
        ids[kind] = added[0].account_id;
    }
    return ids;
}
