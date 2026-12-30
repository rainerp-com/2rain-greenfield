"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.prepareTaxCatalog = prepareTaxCatalog;
exports.issueDraftFixture = issueDraftFixture;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const agent_world_js_1 = require("../agent/agent-world.js");
const billing_drafts_world_js_1 = require("./billing-drafts-world.js");
const open_item_fixture_js_1 = require("./open-item-fixture.js");
const GST = 'ca.gst', PST = 'ca-bc.pst';
const role = (name) => 'northstar.ledger:role.' + name;
async function prepareTaxCatalog(w) {
    // The catalog and the registrations (document-tax-issue's setup).
    const receipt = async (action) => {
        const id = (0, node_crypto_1.randomUUID)();
        await w.pool.query(`INSERT INTO platform.tax_catalog_receipts(tenant_id,environment_id,receipt_id,principal_id,action,digest,details)
             VALUES ($1,$2,$3,$4,$5,repeat('c',64),'{}')`, [w.tenant, w.environment, id, (0, node_crypto_1.randomUUID)(), action]);
        return id;
    };
    const component = (componentId, jurisdictionId, ratePercent) => ({
        componentId,
        jurisdictionId,
        label: componentId,
        ratePercent,
        recoverablePercent: '0',
    });
    const version = async (code, effectiveFrom, components) => {
        await w.pool.query('SELECT north_star_internal.tax_put_code($1,$2,$3,$4)', [
            w.tenant,
            w.environment,
            JSON.stringify({
                code,
                label: `${code} (fixture)`,
                active: true,
                version: { effectiveFrom, components },
            }),
            await receipt('putCode'),
        ]);
    };
    for (const [code, components] of [
        ['TEST-GST-PST', [component(GST, 'ca', '5'), component(PST, 'ca-bc', '7')]],
        [
            'TEST-GST-PST-ALIAS',
            [component(GST, 'ca', '5'), component(PST, 'ca-bc', '7')],
        ],
        ['TEST-GST', [component(GST, 'ca', '5')]],
        ['TEST-ZERO', []],
    ])
        await version(code, '2020-01-01', components);
    for (const jurisdiction of ['ca', 'ca-bc'])
        await w.pool.query(`INSERT INTO platform.tax_registrations(tenant_id,environment_id,registration_id,company_id,jurisdiction_id,
               registration_number,effective_from,receipt_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,'RT-0001','2020-01-01',$5)`, [
            w.tenant,
            w.environment,
            agent_world_js_1.COMPANY,
            jurisdiction,
            await receipt('putRegistration'),
        ]);
    return { version };
}
function issueDraftFixture(w) {
    const { pool, world } = w;
    const manual = async (code = 'TEST-GST-PST', exemptComponent, company = agent_world_js_1.COMPANY) => {
        const s = await w.service('Rent');
        const id = (0, node_crypto_1.randomUUID)();
        strict_1.default.equal(await (0, billing_drafts_world_js_1.outcome)(world.invoke('custom_fee_note_create', {
            recordId: id,
            legalEntityId: company,
            values: {
                [(0, open_item_fixture_js_1.note)('name')]: 'Rent',
                [(0, open_item_fixture_js_1.note)('currency')]: 'CAD',
                [(0, open_item_fixture_js_1.note)('document_date')]: '2025-12-31',
            },
            relations: {
                'northstar.app:relation.custom_fee_note_account': s.customer,
            },
        })), 'succeeded');
        strict_1.default.equal(await (0, billing_drafts_world_js_1.outcome)(world.invoke('custom_fee_note_lines_create', {
            recordId: (0, node_crypto_1.randomUUID)(),
            legalEntityId: company,
            values: {
                [(0, open_item_fixture_js_1.line)('line_number')]: '1',
                [(0, open_item_fixture_js_1.line)('item')]: role('revenue'),
                [(0, open_item_fixture_js_1.line)('amount')]: '210',
                [(0, open_item_fixture_js_1.line)('tax_code')]: code,
                ...(exemptComponent && {
                    [(0, open_item_fixture_js_1.line)('exempt_components')]: exemptComponent,
                    [(0, open_item_fixture_js_1.line)('exemption_reason')]: 'Exempt rental',
                }),
            },
            relations: {
                'northstar.app:relation.custom_fee_note_lines_parent': id,
            },
        })), 'succeeded');
        return id;
    };
    const legs = async (id, reason = 'openItem.issue') => (await pool.query(`SELECT a.account_code,l.qualifier,l.side,l.amount::text FROM platform.ledger_entries x
      JOIN platform.ledger_lines l USING(tenant_id,environment_id,company_id,entry_id)
      JOIN platform.ledger_accounts a USING(tenant_id,environment_id,company_id,account_id)
      WHERE x.record_id=$1 AND x.reason_code=$2 ORDER BY a.account_code`, [id, reason])).rows.map((r) => [r.account_code, r.qualifier, r.side, r.amount]);
    return { manual, legs };
}
