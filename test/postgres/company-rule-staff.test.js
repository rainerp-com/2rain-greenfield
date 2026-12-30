"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-324 (estimate 129 s)
/**
 * COMPANY-RULES-1 slice 2 on the staff server: a customer whose application had
 * its rule before their sign-in was opened (`company-rule-setup.test.ts` proves
 * how our setup puts it there). The signed-in owner presses Returned
 * on the pages of the real server, reads what the rule asks for, and says yes:
 * at 250 hours nothing is added, at 251 the loader is in service and one charge
 * of 150.00 is made, which their own button bills.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const company_rule_fixture_js_1 = require("../helpers/company-rule-fixture.js");
const company_rule_world_js_1 = require("../helpers/company-rule-world.js");
const staff_document_stock_js_1 = require("../helpers/staff-document-stock.js");
const staff_priced_receipt_js_1 = require("../helpers/staff-priced-receipt.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_preview_client_js_1 = require("../helpers/staff-preview-client.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
(0, node_test_1.default)('on the staff server a signed-in owner presses an action with a rule: nothing at 250 hours, the loader in service and one billed charge of 150.00 at 251', { timeout: 1_200_000 }, async () => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const handle = await (0, staff_preview_client_js_1.ownerSession)(f);
        const visit = (0, staff_preview_client_js_1.transport)(f, handle);
        const { create, invoke } = await (0, staff_priced_receipt_js_1.staffStockCommands)(f, handle);
        const { entry, queryGateway } = await (0, staff_document_stock_js_1.staffDocumentGateway)(f, handle);
        const read = async (local, recordId) => {
            const { records } = await entry.run({}, (view) => queryGateway.invoke(view, {
                schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: `northstar.app:query.${local}_get`,
                arguments: {
                    recordId,
                    [`northstar.app:parameter.${local}_get_legal_entity_scope`]: f.company,
                },
            }));
            strict_1.default.ok(records[0], `no ${local}`);
            return records[0];
        };
        const stage = async (local, recordId) => String((await read(local, recordId)).values[`northstar.app:derived_state_field.machine.${local}`]).slice(`northstar.app:state.${local}_`.length);
        const client = (0, node_crypto_1.randomUUID)();
        await invoke('custom_client_create', {
            recordId: client,
            relations: {},
            values: { 'northstar.app:field.custom_client_name': 'Acme' },
        });
        const press = async (hours) => {
            const loader = await create('custom_loader', {
                name: `Loader ${hours}`,
            });
            const hire = await create('custom_hire', {
                name: `Hire ${hours}`,
                hours_used: hours,
                charge_quantity: '1',
                cleaning_price: '150',
                returned_on: '2026-12-23',
                currency: 'CAD',
            }, { loader, client });
            const path = `/?${new URLSearchParams({
                surface: 'northstar.app:surface.custom_hire_detail',
                record: hire,
                'northstar.app:parameter.custom_hire_get_legal_entity_scope': f.company,
            }).toString()}`;
            const shown = await visit(path, new URLSearchParams({
                _csrf: (0, staff_protocol_js_1.csrf)(handle),
                operationId: company_rule_fixture_js_1.RETURNED_OP,
                recordId: hire,
                expectedRevision: '1',
                idempotencyKey: (0, node_crypto_1.randomUUID)(),
            }));
            strict_1.default.equal(shown.status, 200, shown.html);
            const yes = new URLSearchParams(Array.from(shown.html.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)">/gu), (m) => [m[1], m[2].replaceAll('&quot;', '"')]));
            yes.set('_csrf', (0, staff_protocol_js_1.csrf)(handle));
            strict_1.default.ok(yes.get('confirmationGrant'), 'no yes is offered');
            strict_1.default.equal(await stage('custom_hire', hire), 'out');
            const done = await visit(path, yes);
            strict_1.default.ok(done.status < 400, done.html);
            strict_1.default.equal(await stage('custom_hire', hire), 'returned');
            const charges = (await f.pool.query(`SELECT target_record_id::text AS id FROM platform.docgen_raised_records
                WHERE source_record_id=$1 AND released_at IS NULL`, [hire])).rows.map(({ id }) => id);
            return {
                loader,
                charges,
                text: shown.html.replaceAll(/<[^>]+>/gu, ' '),
            };
        };
        const at250 = await press('250');
        strict_1.default.match(at250.text, /Cleaning rule \(Hours used 250\): nothing to add\./u);
        strict_1.default.deepEqual(at250.charges, [], '250 hours were charged');
        strict_1.default.equal(await stage('custom_loader', at250.loader), 'ready');
        const at251 = await press('251');
        strict_1.default.match(at251.text, /Cleaning rule \(Hours used 251\): asks for “Needs service” and “Raise cleaning charge”\./u);
        strict_1.default.match(at251.text, /\b150\b/u);
        strict_1.default.equal(at251.charges.length, 1);
        strict_1.default.equal(await stage('custom_loader', at251.loader), 'in_service');
        const charge = await read('custom_extra_charge', at251.charges[0]);
        strict_1.default.equal(charge.values['northstar.app:field.custom_extra_charge_price'], '150.00');
        const invoice = await create('custom_invoice', {
            name: 'December',
            currency: 'CAD',
            period_from: '2026-12-01',
            period_to: '2026-12-31',
        }, { client });
        await invoke(company_rule_world_js_1.COLLECT_OP.split('operation.')[1], {
            recordId: invoice,
            expectedRevision: 1,
        });
        const total = await f.pool.query(`SELECT count(*)::text AS records FROM platform.trust_business_change_documents
            WHERE record_id=$1 AND changes::text LIKE '%docgen_collected_lines%'`, [invoice]);
        strict_1.default.equal(total.rows[0].records, '1', 'the charge was not billed');
    }, {
        drafts: true,
        // One browser, one server, as behind a load balancer.
        sticky: () => true,
        initial: (0, company_rule_world_js_1.customerARelease)([(0, company_rule_fixture_js_1.cleaningRule)()]),
    });
});
