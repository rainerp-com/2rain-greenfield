"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.HIRE_INVOICE = void 0;
exports.publishedEarlier = publishedEarlier;
exports.hireInvoices = hireInvoices;
/**
 * BILL-AT-CAP-1: the invoices of the hires in rate-hires.ts, dated, issued and
 * voided as their own page does it, and the one price rule's price published
 * before the hires of the test's clock begin.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const open_item_js_1 = require("../../packages/canonical-model/src/open-item.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const billing_drafts_world_js_1 = require("./billing-drafts-world.js");
const NS = 'northstar.app:';
exports.HIRE_INVOICE = 'custom_hire_invoice';
const CREDIT = 'custom_hire_credit';
/** Prices are published at the wall clock; these hires begin before it. */
async function publishedEarlier({ pool }, day = '2026-01-02') {
    const client = await pool.connect();
    try {
        await client.query('SET session_replication_role = replica');
        await client.query('UPDATE platform.billing_rate_tables SET published_at=$1::date', [day]);
        await client.query('RESET session_replication_role');
    }
    finally {
        client.release();
    }
}
async function hireInvoices({ app, pool, world, }) {
    const scope = await app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => Promise.resolve([view.tenantId, view.environmentId, agent_world_js_1.COMPANY]));
    await pool.query("INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,'2000-01-01')", scope);
    await pool.query('INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3)', scope);
    for (const [code, role] of [
        ['1100', 'receivable'],
        ['4000', 'revenue'],
        ['1050', 'undeposited_funds'],
    ])
        await pool.query('INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$4)', [...scope, code, 'northstar.ledger:role.' + role]);
    const revision = async (local, recordId) => (await world.read(local, recordId)).revision;
    const invoke = async (operation, input) => {
        const result = await world.invoke(operation, input);
        strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
    };
    const date = async (invoice, day) => invoke(exports.HIRE_INVOICE + '_update', {
        recordId: invoice,
        expectedRevision: await revision(exports.HIRE_INVOICE, invoice),
        patch: { [`${NS}field.${exports.HIRE_INVOICE}_document_date`]: day },
    });
    return {
        scope,
        invoke,
        revision,
        date,
        /** An invoice with all its lines, dated and issued. */
        issueAll: async (invoice, lines, 
        /** Null keeps the date it has. */
        day, total, type = exports.HIRE_INVOICE) => {
            if (day)
                await date(invoice, day);
            const operation = type + '_action_issue';
            const { postingDigest } = await (0, billing_drafts_world_js_1.previewPosting)(pool, world, operation, invoice);
            await invoke(operation, {
                recordId: invoice,
                expectedRevision: await revision(type, invoice),
                arguments: {
                    total,
                    postingDigest,
                    ...(lines.length && {
                        lineSetDigest: (0, open_item_js_1.openItemLineSetDigest)(await Promise.all(lines.map(async (recordId) => ({
                            recordId,
                            revision: await revision(type + '_lines', recordId),
                        })))),
                    }),
                },
            });
        },
        /** One invoice with one line, dated and issued. */
        issue: async ({ invoice, line }, day, total) => {
            await date(invoice, day);
            const operation = exports.HIRE_INVOICE + '_action_issue';
            const { postingDigest } = await (0, billing_drafts_world_js_1.previewPosting)(pool, world, operation, invoice);
            await invoke(operation, {
                recordId: invoice,
                expectedRevision: await revision(exports.HIRE_INVOICE, invoice),
                arguments: {
                    total,
                    postingDigest,
                    lineSetDigest: (0, open_item_js_1.openItemLineSetDigest)([
                        {
                            recordId: line,
                            revision: await revision(exports.HIRE_INVOICE + '_lines', line),
                        },
                    ]),
                },
            });
        },
        /** A credit note that takes `amount` of one invoice line back. */
        credit: async (party, billed, amount, day) => {
            const id = (0, node_crypto_1.randomUUID)();
            const line = (0, node_crypto_1.randomUUID)();
            const field = (name) => `${NS}field.${CREDIT}_${name}`;
            await invoke(CREDIT + '_create', {
                recordId: id,
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [field('name')]: 'Too much',
                    [field('currency')]: 'CAD',
                    [field('document_date')]: day,
                },
                relations: {
                    [`${NS}relation.${CREDIT}_customer`]: party,
                    [`${NS}relation.${CREDIT}_invoice`]: billed.invoice,
                },
            });
            await invoke(CREDIT + '_lines_create', {
                recordId: line,
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [field('lines_amount')]: amount,
                    [field('lines_line_number')]: '1',
                },
                relations: {
                    [`${NS}relation.${CREDIT}_lines_parent`]: id,
                    [`${NS}relation.${CREDIT}_lines_invoice_line`]: billed.line,
                },
            });
            const issue = async () => {
                const operation = CREDIT + '_action_issue';
                const { postingDigest } = await (0, billing_drafts_world_js_1.previewPosting)(pool, world, operation, id);
                await invoke(operation, {
                    recordId: id,
                    expectedRevision: await revision(CREDIT, id),
                    arguments: {
                        total: amount,
                        postingDigest,
                        lineSetDigest: (0, open_item_js_1.openItemLineSetDigest)([
                            {
                                recordId: line,
                                revision: await revision(CREDIT + '_lines', line),
                            },
                        ]),
                    },
                });
            };
            return { id, issue };
        },
        voidInvoice: async (invoice) => invoke(exports.HIRE_INVOICE + '_action_void', {
            recordId: invoice,
            expectedRevision: await revision(exports.HIRE_INVOICE, invoice),
            arguments: {},
        }),
    };
}
