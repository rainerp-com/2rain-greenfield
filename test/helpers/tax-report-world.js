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
exports.READS_REPORTS = exports.READS_LEDGER = exports.TAX_B = exports.TAX_A = void 0;
exports.taxReportApplication = taxReportApplication;
exports.taxReportWorld = taxReportWorld;
/**
 * SALES-TAX-T8: one company that issues invoices and credits with tax and
 * records suppliers' bills with tax. The invoice ("fee note") and the credit
 * are the open-item fixture's; the supplier bill is declared by the same
 * Customize members an owner's change uses. Every rate, name and number is
 * invented: tax A 10 %, claimed back in full; tax B 4 %, not claimed back.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const agent_world_js_1 = require("../agent/agent-world.js");
const billing_drafts_world_js_1 = require("./billing-drafts-world.js");
const open_item_fixture_js_1 = require("./open-item-fixture.js");
exports.TAX_A = 'tax-a';
exports.TAX_B = 'tax-b';
/** The engine right that comes with every ledger report, and with more. */
exports.READS_LEDGER = [
    'northstar.ledger:permission.journal_read',
    'northstar.ledger:capability.journal',
];
/** The application's own right to its ledger reports, "Read posted books". */
exports.READS_REPORTS = [
    'northstar.app:permission.bookkeeping_report_read',
    'northstar.app:entity.legal_entity',
];
const role = (name) => `northstar.ledger:role.${name}`;
const BILL = 'custom_supplier_bill';
const money = {
    type: 'money',
    currency: { kind: 'stored', fieldLabel: 'Currency' },
};
const supplierBill = () => [
    {
        kind: 'addRecordType',
        label: 'Supplier bill',
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Name', type: 'text', required: true },
            { label: 'Currency', type: 'currency', required: true },
            { label: 'Number', type: 'text' },
            { label: 'Document date', type: 'date' },
            ...['Subtotal', 'Total', 'Applied', 'Balance'].map((label) => ({
                label,
                ...money,
            })),
        ],
    },
    {
        kind: 'declareLifecycle',
        entity: `${open_item_fixture_js_1.NS}:entity.${BILL}`,
        initial: 'Draft',
        states: ['Draft', 'Open', 'Partially settled', 'Settled', 'Void'].map((label) => ({ label })),
        transitions: [
            { label: 'Issue', from: 'Draft', to: 'Open' },
            { label: 'Void', from: 'Open', to: 'Void' },
        ],
    },
    {
        kind: 'addLineTable',
        entity: `${open_item_fixture_js_1.NS}:entity.${BILL}`,
        label: 'Lines',
        fields: [
            { label: 'Item', type: 'text' },
            { label: 'Amount', ...money },
        ],
    },
    {
        kind: 'addLink',
        entity: `${open_item_fixture_js_1.NS}:entity.${BILL}`,
        label: 'Account',
        target: open_item_fixture_js_1.ACCOUNT,
        required: true,
    },
    {
        kind: 'declareOpenItem',
        entity: `${open_item_fixture_js_1.NS}:entity.${BILL}`,
        direction: 'payable',
        side: 'debit',
        counterparty: `${open_item_fixture_js_1.NS}:relation.${BILL}_account`,
        currencyField: `${open_item_fixture_js_1.NS}:field.${BILL}_currency`,
        numberField: `${open_item_fixture_js_1.NS}:field.${BILL}_number`,
        subtotalField: `${open_item_fixture_js_1.NS}:field.${BILL}_subtotal`,
        totalField: `${open_item_fixture_js_1.NS}:field.${BILL}_total`,
        appliedField: `${open_item_fixture_js_1.NS}:field.${BILL}_applied`,
        balanceField: `${open_item_fixture_js_1.NS}:field.${BILL}_balance`,
        documentDateField: `${open_item_fixture_js_1.NS}:field.${BILL}_document_date`,
        lines: {
            relation: `${open_item_fixture_js_1.NS}:relation.${BILL}_lines_parent`,
            amountField: `${open_item_fixture_js_1.NS}:field.${BILL}_lines_amount`,
        },
        states: {
            draft: `${open_item_fixture_js_1.NS}:state.${BILL}_draft`,
            open: `${open_item_fixture_js_1.NS}:state.${BILL}_open`,
            partiallySettled: `${open_item_fixture_js_1.NS}:state.${BILL}_partially_settled`,
            settled: `${open_item_fixture_js_1.NS}:state.${BILL}_settled`,
            void: `${open_item_fixture_js_1.NS}:state.${BILL}_void`,
        },
        issue: `${open_item_fixture_js_1.NS}:transition.${BILL}_issue`,
        void: `${open_item_fixture_js_1.NS}:transition.${BILL}_void`,
        numbering: { prefix: 'SB' },
    },
    {
        kind: 'declareDocumentTax',
        schemaVersion: 'v6',
        entity: `${open_item_fixture_js_1.NS}:entity.${BILL}`,
    },
    {
        kind: 'declareOpenItemPosting',
        entity: `${open_item_fixture_js_1.NS}:entity.${BILL}`,
        defaultRoleId: role('expense'),
        allowedRoleIds: [role('expense')],
    },
];
function taxReportApplication() {
    const { authored, bindings } = (0, open_item_fixture_js_1.openItemAuthored)({
        tax: 'receivable',
        posting: true,
    });
    const done = customization.applyCustomizationPatches(authored, supplierBill().map((patch) => customization.CustomizationPatchSchema.parse(patch)));
    strict_1.default.ok(done.status === 'applied', JSON.stringify(done));
    return (0, open_item_fixture_js_1.installableOpenItems)(done.authored, [
        ...bindings,
        ...done.permissionBindings.filter((entry) => !bindings.some((known) => JSON.stringify(known) === JSON.stringify(entry))),
    ]);
}
async function taxReportWorld(pool, databaseUrl, slug) {
    const app = await (0, composition_root_js_1.startComposedApplication)({
        compiledApplication: taxReportApplication(),
        port: 0,
        tenantSlug: slug,
        databaseUrl,
    });
    const world = (0, agent_world_js_1.worldOver)(app.runtime, slug, databaseUrl, slug);
    const scope = await app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => Promise.resolve([view.tenantId, view.environmentId]));
    const ok = async (local, input) => {
        const result = await world.invoke(local, input);
        strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
    };
    const party = (0, node_crypto_1.randomUUID)();
    await ok('custom_account_create', {
        recordId: party,
        relations: {},
        values: { [`${open_item_fixture_js_1.NS}:field.custom_account_name`]: 'Harbour Works' },
    });
    const receipt = async (action) => {
        const id = (0, node_crypto_1.randomUUID)();
        await pool.query(`INSERT INTO platform.tax_catalog_receipts(tenant_id,environment_id,receipt_id,principal_id,action,digest,details)
       VALUES ($1,$2,$3,$4,$5,repeat('c',64),'{}')`, [...scope, id, (0, node_crypto_1.randomUUID)(), action]);
        return id;
    };
    await pool.query("INSERT INTO platform.tax_places(tenant_id,environment_id,jurisdiction_id,label) VALUES ($1,$2,'place-1','Place 1')", [...scope]);
    for (const [code, taxes] of [
        ['BOTH', [exports.TAX_A, exports.TAX_B]],
        ['ONLY-A', [exports.TAX_A]],
        ['NONE', []],
        // Half of A is claimed back; A at a rate of 0.
        ['HALF', [exports.TAX_A]],
        ['ZERO', [exports.TAX_A]],
    ])
        await pool.query('SELECT north_star_internal.tax_put_code($1,$2,$3,$4)', [
            ...scope,
            JSON.stringify({
                code,
                label: `${code} (invented)`,
                active: true,
                version: {
                    effectiveFrom: '2020-01-01',
                    components: taxes.map((id) => ({
                        componentId: id,
                        jurisdictionId: 'place-1',
                        label: id === exports.TAX_A ? 'Tax A' : 'Tax B',
                        ratePercent: code === 'ZERO' ? '0' : id === exports.TAX_A ? '10' : '4',
                        recoverablePercent: code === 'HALF' ? '50' : id === exports.TAX_A ? '100' : '0',
                    })),
                },
            }),
            await receipt('putCode'),
        ]);
    const account = async (code, kind, company = agent_world_js_1.COMPANY) => (await pool.query(`INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label)
         VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$6) RETURNING account_id AS id`, [...scope, company, code, role(kind), kind.replaceAll('_', ' ')])).rows[0].id;
    /** Which account one use of one tax is booked on from now on. */
    const choose = (use, tax, accountId, company = agent_world_js_1.COMPANY) => pool.query(`INSERT INTO platform.ledger_account_bindings(tenant_id,environment_id,company_id,role_id,qualifier,account_id)
       VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT (tenant_id,environment_id,company_id,role_id,qualifier,currency_code) DO UPDATE SET account_id=EXCLUDED.account_id`, [...scope, company, role(use), tax, accountId]);
    /** A company with its books, accounts and tax number. */
    const books = async (company) => {
        await pool.query("INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,'2020-01-01')", [...scope, company]);
        await pool.query('INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3)', [...scope, company]);
        await pool.query(`INSERT INTO platform.tax_registrations(tenant_id,environment_id,registration_id,company_id,jurisdiction_id,
         registration_number,effective_from,receipt_id) VALUES ($1,$2,gen_random_uuid(),$3,'place-1','NO-31','2020-01-01',$4)`, [...scope, company, await receipt('putRegistration')]);
        const at = {};
        for (const [code, kind] of [
            ['1000', 'cash'],
            ['1100', 'receivable'],
            ['1300', 'tax_recoverable'],
            ['2000', 'payable'],
            ['2100', 'tax_payable'],
            ['2110', 'tax_payable'],
            ['3000', 'opening_balance'],
            ['4000', 'revenue'],
            ['6000', 'expense'],
        ])
            at[code] = await account(code, kind, company);
        await choose('tax_payable', exports.TAX_A, at['2100'], company);
        await choose('tax_payable', exports.TAX_B, at['2110'], company);
        await choose('tax_recoverable', exports.TAX_A, at['1300'], company);
        return at;
    };
    /** A document with its lines, issued; its ID. */
    const issue = async (kind, date, lines, { currency = 'CAD', company = agent_world_js_1.COMPANY, total, } = {}) => {
        const type = `custom_${kind}`;
        const field = (name) => `${open_item_fixture_js_1.NS}:field.${type}_${name}`;
        const recordId = (0, node_crypto_1.randomUUID)();
        await ok(`${type}_create`, {
            recordId,
            legalEntityId: company,
            values: {
                [field('name')]: 'By hand',
                [field('currency')]: currency,
                [field('document_date')]: date,
                ...(kind === 'credit_note' && { [field('tax_point')]: date }),
            },
            relations: { [`${open_item_fixture_js_1.NS}:relation.${type}_account`]: party },
        });
        const ids = [];
        for (const { amount, code = 'BOTH', exempt } of lines) {
            const line = (0, node_crypto_1.randomUUID)();
            await ok(`${type}_lines_create`, {
                recordId: line,
                legalEntityId: company,
                values: {
                    [field('lines_line_number')]: String(ids.length + 1),
                    [field('lines_amount')]: amount,
                    [field('lines_tax_code')]: code,
                    ...(kind === 'fee_note' && {
                        [field('lines_item')]: role('revenue'),
                        ...(exempt && {
                            [field('lines_exemption_reason')]: 'Proof on file',
                            [field('lines_exempt_components')]: exempt,
                        }),
                    }),
                },
                relations: { [`${open_item_fixture_js_1.NS}:relation.${type}_lines_parent`]: recordId },
            });
            ids.push({ recordId: line, revision: 1 });
        }
        const action = `${type}_action_issue`;
        const plan = await (0, billing_drafts_world_js_1.previewPosting)(pool, world, action, recordId, company);
        const cents = plan.legs
            .filter((leg) => leg.side === 'D')
            .reduce((sum, leg) => sum + Number(leg.amount), 0);
        await ok(action, {
            recordId,
            expectedRevision: 1,
            arguments: {
                total: total ?? (cents / 100).toFixed(2),
                postingDigest: plan.postingDigest,
                lineSetDigest: (0, index_js_1.openItemLineSetDigest)(ids),
            },
        });
        return recordId;
    };
    const voided = async (kind, recordId) => ok(`custom_${kind}_action_void`, {
        recordId,
        expectedRevision: 2,
        arguments: {},
    });
    const inScope = async (work) => {
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            await client.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)", [...scope]);
            const result = await work(client);
            await client.query('COMMIT');
            return result;
        }
        catch (error) {
            await client.query('ROLLBACK');
            throw error;
        }
        finally {
            client.release();
        }
    };
    /** Another company, with its own books, accounts and tax number. */
    const company = async (name) => {
        const id = (0, node_crypto_1.randomUUID)();
        await ok('legal_entity_create', {
            recordId: id,
            relations: {},
            values: {
                [`${open_item_fixture_js_1.NS}:field.legal_entity_name`]: name,
                [`${open_item_fixture_js_1.NS}:field.legal_entity_code`]: name
                    .replace(/\s/gu, '')
                    .toUpperCase(),
                [`${open_item_fixture_js_1.NS}:field.legal_entity_is_default`]: false,
                [`${open_item_fixture_js_1.NS}:field.legal_entity_status`]: `${open_item_fixture_js_1.NS}:option.legal_entity_status_active`,
            },
        });
        return { id, at: await books(id) };
    };
    /** Rows no operation would write: a fault put into the books on purpose. */
    const planted = async (sql, values) => {
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            await client.query("SET LOCAL session_replication_role = 'replica'");
            const { rowCount } = await client.query(sql, [...values]);
            await client.query('COMMIT');
            return rowCount;
        }
        catch (error) {
            await client.query('ROLLBACK');
            throw error;
        }
        finally {
            client.release();
        }
    };
    /**
     * `count` more bills like an issued one, `perDay` on each day from `from`:
     * the document itself, its stored tax, its entry and its disposition, copied
     * row by row under new IDs. A fault-free company of any size, quickly.
     */
    const copies = async (company, seed, [first, last], { from, perDay }) => {
        const { rows: [header], } = await inScope((client) => client.query(`SELECT v->>'physicalTableName' AS name, (SELECT c->>'physicalName' FROM jsonb_array_elements(v->'columns') c
          WHERE c->>'canonicalFieldId' = '${open_item_fixture_js_1.NS}:field.custom_fee_note_number') AS numbered
         FROM platform.active_release_pointers p, jsonb_array_elements(
           north_star_internal.ledger_release_projection(p.release_id,'northstar.compiler:projection-family.storage-target')->'entities') v
        WHERE (p.tenant_id,p.environment_id) = ($1,$2) AND v->>'entityId' = '${open_item_fixture_js_1.NS}:entity.custom_fee_note'`, [...scope]));
        const id = (tag) => `overlay(overlay(md5('${tag}'||n||'${company}') placing '4' from 13 for 1) placing '8' from 17 for 1)`;
        const day = `(date '${from}' + ((n - 1) / ${String(perDay)})::integer)`;
        const fresh = {
            entry: `'entry_id',${id('e')},'record_id',${id('r')}`,
            tax: `'assessment_id',${id('a')}`,
        };
        const ofBill = `(SELECT assessment_id FROM platform.document_tax_assessments WHERE record_id = $1)`;
        const ofEntry = `(SELECT entry_id FROM platform.ledger_entries WHERE record_id = $1)`;
        await Promise.all([
            [
                'platform.ledger_entries',
                `${fresh.entry},'entry_number',1000000+n,'accounting_date',${day}`,
                'x.record_id = $1',
            ],
            [
                'platform.ledger_lines',
                `'entry_id',${id('e')}`,
                `x.entry_id = ${ofEntry}`,
            ],
            [
                'platform.open_item_post_dispositions',
                `${fresh.entry},'grant_id',${id('g')}`,
                'x.record_id = $1',
            ],
            [
                'platform.document_tax_assessments',
                `${fresh.tax},'record_id',${id('r')},'invocation_id',${id('i')},'tax_point',${day}`,
                'x.record_id = $1',
            ],
            [
                'platform.document_tax_lines',
                fresh.tax,
                `x.assessment_id = ${ofBill}`,
            ],
            [
                'platform.document_tax_component_totals',
                fresh.tax,
                `x.assessment_id = ${ofBill}`,
            ],
            [
                `north_star_module.${header.name}`,
                `'record_id',${id('r')},'${header.numbered}','FN-C'||n`,
                'x.record_id = $1',
            ],
        ].map(async ([table, changed, where]) => {
            const columns = (await pool.query(`SELECT quote_ident(attname) AS name FROM pg_attribute
              WHERE attrelid = $1::regclass AND attnum > 0 AND NOT attisdropped AND attgenerated = '' ORDER BY attnum`, [table])).rows.map(({ name }) => name);
            await planted(`INSERT INTO ${table} (${columns.join(',')})
           SELECT ${columns.map((name) => `(made.r).${name}`).join(',')} FROM (
             SELECT jsonb_populate_record(NULL::${table}, to_jsonb(x) || jsonb_build_object(${changed})) AS r
               FROM ${table} x CROSS JOIN generate_series(${String(first)},${String(last)}) n WHERE ${where} OFFSET 0) made`, [seed]);
        }));
        await pool.query('ANALYZE');
    };
    /**
     * `each` receipts for every issued bill of a company, on the bill's own day:
     * cash against the customer, as the ledger books money received.
     */
    const receipts = async (company, each) => {
        const id = (tag) => `md5('${tag}'||n||x.entry_id::text)::uuid`;
        const ofBills = `FROM platform.ledger_entries x CROSS JOIN generate_series(1,${String(each)}) n`;
        const bills = `x.company_id = $1 AND x.reason_code = 'openItem.issue' AND x.source_type_id = '${open_item_fixture_js_1.NS}:entity.custom_fee_note'`;
        await planted(`INSERT INTO platform.ledger_lines SELECT (made.r).* FROM (
         SELECT jsonb_populate_record(NULL::platform.ledger_lines, to_jsonb(l) || jsonb_build_object('entry_id',${id('m')}) || side.changed) AS r
           ${ofBills} JOIN platform.ledger_lines l USING (tenant_id,environment_id,company_id,entry_id)
           CROSS JOIN (SELECT '{"side":"C"}'::jsonb AS changed UNION ALL
             SELECT jsonb_build_object('line_number',2,'role_id',a.kind_role_id,'account_id',a.account_id)
               FROM platform.ledger_accounts a WHERE a.company_id = $1 AND a.account_code = '1000') side
          WHERE ${bills} AND l.role_id = '${role('receivable')}' OFFSET 0) made`, [company]);
        const made = await planted(`INSERT INTO platform.ledger_entries SELECT (made.r).* FROM (
         SELECT jsonb_populate_record(NULL::platform.ledger_entries, to_jsonb(x) || jsonb_build_object('entry_id',${id('m')},
           'record_id',${id('p')},'source_type_id','${open_item_fixture_js_1.NS}:entity.custom_receipt','entry_number',x.entry_number+n*5000000)) AS r
           ${ofBills} WHERE ${bills} OFFSET 0) made`, [company]);
        await pool.query('ANALYZE');
        return made;
    };
    /** An entry somebody types, in cents, by the ledger's one writer. */
    const byHand = (date, lines, kind = 'manual', company = agent_world_js_1.COMPANY) => inScope(async (client) => {
        const { rows: [release], } = await client.query('SELECT release_id AS id FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=($1,$2)', [...scope]);
        await client.query("SELECT north_star_internal.ledger_write_entry($1,$2,$3,$4,'CAD',$5,$6,NULL)", [
            release.id,
            company,
            kind,
            JSON.stringify({ civil: date }),
            JSON.stringify(lines.map(([accountId, side, amount]) => ({
                accountId,
                side,
                amount,
            }))),
            { operationReceiptId: (0, node_crypto_1.randomUUID)(), entryOrdinal: 1 },
        ]);
    });
    /** The demo's second person, with every right of today but the two that
     * read the ledger reports. `role`: what a role with this permission alone gets. */
    const secondPerson = async () => {
        const principal = await app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=buyer' } }, (view) => Promise.resolve((0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view).principalId));
        const holds = async (companyId, grants) => {
            const id = (0, node_crypto_1.randomUUID)();
            await pool.query('INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)', [...scope, id, `t8-${id.slice(0, 8)}`]);
            await pool.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
           SELECT $1,$2,$3,g->>0,g->>1 FROM jsonb_array_elements($4::jsonb) g`, [...scope, id, JSON.stringify(grants)]);
            await pool.query('INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,$5)', [...scope, principal, id, companyId]);
        };
        const everything = (await pool.query(`SELECT DISTINCT g.permission_id AS p, g.resource_id AS r FROM platform.current_policy_permission_grants g
          WHERE g.revoked_at IS NULL AND g.permission_id <> ALL($1)`, [[exports.READS_LEDGER[0], exports.READS_REPORTS[0]]])).rows.map(({ p, r }) => [p, r]);
        await pool.query('UPDATE platform.current_policy_memberships SET revoked_at = now() WHERE principal_id = $1 AND revoked_at IS NULL', [principal]);
        const role = async (permission) => (await pool.query(`SELECT north_star_internal.staff_selected_grants(platform.document_app($1,$2,p.release_id),$3,false) AS grants
             FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id) = ($1,$2)`, [...scope, JSON.stringify([`${open_item_fixture_js_1.NS}:permission.${permission}`])])).rows[0].grants;
        return { holds, everything, role };
    };
    return {
        app,
        secondPerson,
        world,
        pool,
        scope,
        ok,
        account,
        choose,
        company,
        issue,
        voided,
        byHand,
        planted,
        copies,
        receipts,
    };
}
