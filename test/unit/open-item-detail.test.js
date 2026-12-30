"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
require("../helpers/use-orders-design.js");
const document_templates_js_1 = require("../../packages/compiler/src/document-templates.js");
const customer_statement_fixture_js_1 = require("../helpers/customer-statement-fixture.js");
const component_registry_js_1 = require("../../apps/web/src/component-registry.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const open_item_detail_js_1 = require("../../packages/canonical-model/src/open-item-detail.js");
const grouped_aggregate_v2_js_1 = require("../../packages/canonical-model/src/grouped-aggregate-v2.js");
const open_item_account_fixture_js_1 = require("../helpers/open-item-account-fixture.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const row = (overrides = {}) => ({
    partyId: 'aspen',
    partyTitle: 'Aspen',
    entityId: 'charge',
    recordId: 'repair',
    revision: '1',
    label: 'Repair',
    number: '01',
    scale: 2,
    side: 'debit',
    currency: 'CAD',
    total: '240.00',
    applied: '0.00',
    residual: '240.00',
    dueDate: '2026-11-30',
    documentDate: null,
    ...overrides,
});
const day = '2026-11-30';
const horizon = {
    readInstant: '2026-11-30T13:00:00Z',
    businessDate: day,
    calendarId: 'calendar',
    calendarVersion: 1,
    zone: 'UTC',
    boundary: '00:00:00',
};
(0, node_test_1.default)('declared accounts conserve Aspen residuals at issue and application', () => {
    const rental = row({
        recordId: 'lift',
        total: '1200.00',
        applied: '750.00',
        residual: '450.00',
        dueDate: '2026-10-30',
    });
    const receipt = row({
        side: 'credit',
        total: '700.0000',
        applied: '600.0000',
        residual: '100.0000',
        scale: 4,
        dueDate: null,
    });
    const run = (...extra) => (0, open_item_detail_js_1.summarizeOpenItems)([row(), ...extra], day)[0];
    const account = run(rental, receipt);
    strict_1.default.equal(account.net, '590.0000', 'a credit must reduce net owed');
    strict_1.default.equal(account.credit, '100.0000');
    strict_1.default.equal(account.overdue, '450.0000', 'due today is outside overdue charges');
    strict_1.default.equal(account.details.length, 3);
    const allocated = { ...rental, applied: '850.00', residual: '350.00' };
    strict_1.default.equal(run(allocated).net, '590.00');
    const payment = {
        ...receipt,
        total: '350.00',
        applied: '0.00',
        residual: '350.00',
        scale: 2,
    };
    strict_1.default.deepEqual([run(allocated, payment).net, run(allocated, payment).overdue], ['240.00', '350.00']);
    strict_1.default.deepEqual([run().net, run().overdue], ['240.00', '0.00']);
});
(0, node_test_1.default)('currency and debit age partitions cover every boundary and preserve exact units', () => {
    const ages = [-1, 0, 1, 30, 31, 60, 61, 90, 91, null];
    const items = ages.map((age, i) => row({
        recordId: String(i),
        total: '0.001',
        applied: '0',
        residual: '0.001',
        scale: 3,
        dueDate: age === null
            ? null
            : new Date(Date.parse(day) - age * 86400000)
                .toISOString()
                .slice(0, 10),
    }));
    const byCurrency = (0, open_item_detail_js_1.summarizeOpenItems)([
        ...items,
        row({ currency: 'USD', side: 'credit' }),
        row({ currency: '?' }),
    ], day);
    strict_1.default.equal(byCurrency.length, 3, 'each currency and missing currency require separate partitions');
    const cad = byCurrency.find((a) => a.currency === 'CAD');
    strict_1.default.deepEqual(cad.bands.map((b) => b.value), ['0.001', '0.003', '0.002', '0.002', '0.001', '0.001'], 'every civil band edge must appear once');
    strict_1.default.equal(cad.net, '0.010');
    strict_1.default.equal((0, open_item_detail_js_1.summarizeOpenItems)([
        row({ total: '12.34', residual: '12.34' }),
        row({
            scale: 3,
            side: 'credit',
            total: '0.005',
            applied: '0',
            residual: '0.005',
        }),
    ], day)[0].net, '12.335', 'mixed scales retain every source digit');
    strict_1.default.equal(cad.overdue, '0.007');
    strict_1.default.equal(byCurrency.find((a) => a.currency === 'USD')?.net, '-240.00', 'currencies must stay separate');
    strict_1.default.equal(byCurrency.find((a) => a.currency === null)?.net, '240.00');
    const ambiguous = [
        row({
            recordId: 'gb',
            currency: 'GBP',
            total: '100.00',
            residual: '100.00',
        }),
        row({
            recordId: 'jp',
            currency: 'JPY',
            side: 'credit',
            total: '100.00',
            residual: '100.00',
        }),
    ];
    const accounts = (0, open_item_detail_js_1.summarizeOpenItems)(ambiguous, day);
    strict_1.default.equal(accounts[0]?.net, null, 'mixed unrecognized currencies have no monetary net');
    strict_1.default.deepEqual(accounts[0]?.details.map((line) => line.currency), ['GBP', 'JPY']);
    for (const lines of [
        ambiguous,
        [ambiguous[0], { ...ambiguous[1], partyId: 'birch' }],
    ]) {
        const report = (0, open_item_detail_js_1.accountAgingReport)({
            accounts: (0, open_item_detail_js_1.summarizeOpenItems)(lines, day),
            horizon,
        });
        strict_1.default.equal(report.totals[0]?.cells.find((c) => c.measureId === 'net')?.value, null, 'mixed unrecognized currencies have no report total');
    }
    const big = '9'.repeat(38);
    strict_1.default.throws(() => (0, open_item_detail_js_1.summarizeOpenItems)([row({ total: big, residual: big, applied: '0', scale: 0 }), row()], day), /precision overflow/, 'an overflowing total must be withheld');
    const dst = (instant) => (0, grouped_aggregate_v2_js_1.businessDateOf)(instant, 'instant', 'instant', {
        businessDate: day,
        zone: 'America/Edmonton',
        boundary: '04:00:00',
    });
    strict_1.default.equal(dst('2026-03-08T09:30:00Z'), '2026-03-07');
    strict_1.default.equal(dst('2026-03-08T10:30:00Z'), '2026-03-08');
});
(0, node_test_1.default)('a currency report uses the precision of its own sources', () => {
    const amount = '50000000000000000000.00';
    const accounts = (0, open_item_detail_js_1.summarizeOpenItems)([
        row({ total: amount, residual: amount }),
        row({ total: amount, residual: amount, partyId: 'birch' }),
        row({
            currency: 'USD',
            scale: 18,
            total: '0.000000000000000001',
            residual: '0.000000000000000001',
        }),
    ], day);
    const report = (0, open_item_detail_js_1.accountAgingReport)({ accounts, horizon });
    strict_1.default.deepEqual(report.totals.map((r) => r.cells.find((c) => c.measureId === 'net')?.value), ['100000000000000000000.00', '0.000000000000000001']);
});
for (const defect of ['ineligible relationship', 'optional title']) {
    (0, node_test_1.default)('account binding refuses an ' + defect, () => {
        const { authored } = (0, open_item_account_fixture_js_1.accountFixture)();
        const def = structuredClone((0, index_js_1.normalizeApplicationPackage)(authored));
        strict_1.default.ok(def.languageVersion === 'v6');
        const population = def.surfaces.find((s) => s.surfaceId === open_item_account_fixture_js_1.balanceSurface).openItemAccount;
        const binding = (0, open_item_detail_js_1.bindOpenItemDetail)(def, population);
        if (defect === 'ineligible relationship') {
            def.relations.find((r) => r.relationId === binding.sources[0].item.counterpartyRelationId).joinEligibility = 'none';
        }
        else {
            def.fields.find((f) => f.fieldId === population.titleFieldId).presence =
                'optional';
        }
        strict_1.default.throws(() => (0, open_item_detail_js_1.bindOpenItemDetail)(def, population), /unavailable/i, 'account binding must refuse an ' + defect);
    });
}
(0, node_test_1.default)('the released population includes every receivable for its typed counterparty', () => {
    const { authored, bindings } = (0, open_item_account_fixture_js_1.accountFixture)();
    const compiled = (0, open_item_fixture_js_1.installableOpenItems)(authored, bindings);
    strict_1.default.ok(compiled.application);
    const def = (0, index_js_1.normalizeApplicationPackage)(authored);
    strict_1.default.ok(def.languageVersion === 'v6');
    const s = def.surfaces.find((s) => s.surfaceId === open_item_account_fixture_js_1.balanceSurface).openItemAccount;
    strict_1.default.throws(() => (0, open_item_detail_js_1.bindOpenItemDetail)(def, {
        ...s,
        sourceQueryIds: s.sourceQueryIds.slice(0, 2),
    }), /coverage unavailable/, 'omitting the credit source must refuse coverage');
    const declarations = (0, open_item_detail_js_1.declaredOpenItemDetails)(def);
    const reportReadModels = declarations.map(open_item_detail_js_1.agingReportSource);
    strict_1.default.ok((0, open_item_detail_js_1.openItemCatalogMatches)(def, {
        openItemDetails: declarations,
        reportReadModels,
    }));
    strict_1.default.equal((0, open_item_detail_js_1.openItemCatalogMatches)(def, {
        openItemDetails: declarations,
        reportReadModels: reportReadModels.map((r) => ({
            ...r,
            sourceQueryIds: r.sourceQueryIds.slice(0, -1),
        })),
    }), false, 'a report must retain complete released source lineage');
    const filtered = structuredClone(def);
    filtered.queries.find((q) => q.queryId === s.sourceQueryIds[1]).filter = {
        kind: 'booleanPredicate',
        value: false,
        schemaVersion: 'v6',
    };
    strict_1.default.throws(() => (0, open_item_detail_js_1.bindOpenItemDetail)(filtered, s), /unfiltered governed collection/);
    const detail = (0, open_item_detail_js_1.bindOpenItemDetail)(def, s);
    strict_1.default.equal(detail.sources.filter((source) => source.item.dueDateFieldId).length, 1);
    for (const [invoice, remittance] of [
        ['rental_invoice', 'rental_remittance'],
        ['wholesale_charge', 'wholesale_payment'],
        ['milestone_invoice', 'fabrication_remittance'],
        ['freight_bill', 'freight_payment'],
        ['service_call', 'service_remittance'],
    ]) {
        const renamed = JSON.parse(JSON.stringify(authored)
            .replaceAll('custom_fee_note', 'custom_' + invoice)
            .replaceAll('custom_receipt', 'custom_' + remittance));
        const release = (0, index_js_1.normalizeApplicationPackage)(renamed);
        strict_1.default.ok(release.languageVersion === 'v6');
        const template = (0, customer_statement_fixture_js_1.customerStatementTemplate)('ed1d4001-6661-4073-8135-b80000000001', invoice);
        const compiled = (0, document_templates_js_1.compileDocumentTemplates)({
            ...release,
            documentTemplateRevisions: [template],
            documentTemplatePointers: [
                {
                    schemaVersion: 'v6',
                    templateId: template.templateId,
                    activeRevisionId: template.revisionId,
                },
            ],
        });
        strict_1.default.equal(compiled.templates?.revisions[0]?.documentKind, 'customerStatement');
        const binding = (0, open_item_detail_js_1.bindOpenItemDetail)(release, release.surfaces.find((s) => s.surfaceId === open_item_account_fixture_js_1.balanceSurface)
            .openItemAccount);
        strict_1.default.ok(binding.sources.some((source) => source.item.entityId.endsWith('_' + invoice)));
        strict_1.default.ok(binding.sources.some((source) => source.item.entityId.endsWith('_' + remittance)));
    }
});
(0, node_test_1.default)('a balance list continuation refreshes when the underlying account changes', () => {
    const coverage = {
        kind: 'releasedPopulation',
        company: 'north',
        counterpartyEntityId: 'party',
        sourceEntityIds: ['charge'],
    };
    const accounts = (0, open_item_detail_js_1.summarizeOpenItems)(Array.from({ length: 51 }, (_, i) => row({
        partyId: String(i),
        partyTitle: 'Client ' + String(i).padStart(2, '0'),
    })), day);
    const result = {
        kind: 'accounts',
        accounts,
        horizon,
        coverage,
        aging: (0, open_item_detail_js_1.accountAgingReport)({ accounts, horizon }),
    };
    const first = (0, component_registry_js_1.openItemAccountsHtml)(result, new URL('https://example.invalid'), () => null);
    strict_1.default.match(first, /Client 49/u);
    strict_1.default.doesNotMatch(first, /Client 50/u);
    const next = /<a href="([^"]+)">Next<\/a>/u.exec(first)[1];
    const page = new URL(next.replaceAll('&amp;', '&'), 'https://example.invalid');
    const second = (0, component_registry_js_1.openItemAccountsHtml)(result, page, () => null);
    strict_1.default.match(second, /Client 50/u);
    const back = /<a href="([^"]+)">Previous<\/a>/u.exec(second)[1];
    const previous = new URL(back.replaceAll('&amp;', '&'), page);
    strict_1.default.match((0, component_registry_js_1.openItemAccountsHtml)(result, previous, () => null), /Client 49/u);
    const revised = { ...result, accounts: accounts.slice(1) };
    strict_1.default.match((0, component_registry_js_1.openItemAccountsHtml)(revised, previous, () => null), /Refresh balances/u, 'Previous must detect a changed first page');
    strict_1.default.match((0, component_registry_js_1.openItemAccountsHtml)(revised, page, () => null), /Refresh balances/u);
});
(0, node_test_1.default)('customer statements only admit the exact retained reader and all six item roles', () => {
    const { authored } = (0, open_item_account_fixture_js_1.accountFixture)();
    const release = (0, index_js_1.normalizeApplicationPackage)(authored);
    strict_1.default.ok(release.languageVersion === 'v6');
    const template = (0, customer_statement_fixture_js_1.customerStatementTemplate)('ed1d4001-6661-4073-8135-b80000000001');
    const withTemplate = (revision) => (0, document_templates_js_1.compileDocumentTemplates)({
        ...release,
        documentTemplateRevisions: [revision],
        documentTemplatePointers: [
            {
                schemaVersion: 'v6',
                templateId: template.templateId,
                activeRevisionId: template.revisionId,
            },
        ],
    });
    strict_1.default.ok(withTemplate(template).templates);
    strict_1.default.match(withTemplate({ ...template, documentKind: 'invoice' }).message ?? '', /frozen statement reader/u);
    strict_1.default.match(withTemplate({
        ...template,
        layout: template.layout.filter((block) => block.kind !== 'table'),
    }).message ?? '', /exact retained header and line fields/u, 'a customer PDF must render the entire retained line table');
});
(0, node_test_1.default)('a legacy receivables population cannot certify a whole-account statement', () => {
    const { authored } = (0, open_item_account_fixture_js_1.accountFixture)();
    const definition = structuredClone((0, index_js_1.normalizeApplicationPackage)(authored));
    strict_1.default.ok(definition.languageVersion === 'v6');
    const account = definition.surfaces.find((s) => s.surfaceId === open_item_account_fixture_js_1.balanceSurface).openItemAccount;
    account.counterpartyEntityId = definition.entities.find((entity) => entity.entityId === 'northstar.app:entity.party').entityId;
    const template = (0, customer_statement_fixture_js_1.customerStatementTemplate)('ed1d4001-6661-4073-8135-b80000000001');
    const result = (0, document_templates_js_1.compileDocumentTemplates)({
        ...definition,
        documentTemplateRevisions: [template],
        documentTemplatePointers: [
            {
                schemaVersion: 'v6',
                templateId: template.templateId,
                activeRevisionId: template.revisionId,
            },
        ],
    });
    strict_1.default.ok(result.message, 'legacy receivables were omitted from a customer copy');
});
