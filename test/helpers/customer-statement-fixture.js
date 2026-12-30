"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.customerStatementTemplate = customerStatementTemplate;
const customer_statement_js_1 = require("../../packages/canonical-model/src/customer-statement.js");
const open_item_account_fixture_js_1 = require("./open-item-account-fixture.js");
const open_item_fixture_js_1 = require("./open-item-fixture.js");
function customerStatementTemplate(company, key = 'aspen_statement', surface = open_item_account_fixture_js_1.balanceSurface) {
    const field = (role, label) => ({
        fieldId: (0, customer_statement_js_1.statementField)(role),
        label,
    });
    return {
        schemaVersion: 'v6',
        templateId: open_item_fixture_js_1.NS + ':template.custom_' + key,
        revisionId: open_item_fixture_js_1.NS + ':revision.custom_' + key + '_1',
        entityId: customer_statement_js_1.STATEMENT_ENTITY,
        label: 'Customer Statement',
        documentKind: 'customerStatement',
        statementSource: {
            kind: 'frozenOpenItemStatement/v1',
            accountSurfaceId: surface,
            companies: [company],
        },
        headerQueryId: customer_statement_js_1.STATEMENT_HEADER,
        identityFieldId: (0, customer_statement_js_1.statementField)('identity'),
        currencyFieldId: (0, customer_statement_js_1.statementField)('currency'),
        format: {
            locale: 'en-CA',
            timeZone: 'America/Edmonton',
            currency: 'CAD',
            dateStyle: 'medium',
            numberGrouping: true,
            pageSize: 'LETTER',
        },
        layout: [
            { kind: 'heading', text: 'Customer Statement' },
            { kind: 'field', ...field('customer', 'Customer') },
            { kind: 'field', ...field('date', 'Business date') },
            { kind: 'field', ...field('currency', 'Currency') },
            { kind: 'field', ...field('charges', 'Open charges') },
            { kind: 'field', ...field('credit', 'Unapplied credit') },
            { kind: 'field', ...field('net', 'Net owed') },
            { kind: 'field', ...field('overdue', 'Overdue charges') },
            {
                kind: 'table',
                label: 'Open items',
                queryId: customer_statement_js_1.STATEMENT_CHILDREN,
                parentRelationId: customer_statement_js_1.STATEMENT_PARENT,
                currencyFieldId: null,
                columns: [
                    field('number', 'Document'),
                    field('document_date', 'Date'),
                    field('due_date', 'Due'),
                    field('original', 'Original'),
                    field('applied', 'Applied'),
                    field('open', 'Still open'),
                ],
            },
        ],
        pageNumbers: true,
    };
}
