"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const document_tolerance_js_1 = require("../../packages/canonical-model/src/document-tolerance.js");
// P2P-0 TOLERANCE-SETTINGS: the pure half. The SQL half (storage, the governed
// put, the company wall) is test/postgres/document-tolerances.test.ts.
const SETTING = 'example.sales:setting.shipment_invoice_tolerance';
(0, node_test_1.default)('the stored default is the built-in behaviour: every difference holds, nothing over the order', () => {
    strict_1.default.deepEqual(document_tolerance_js_1.DOCUMENT_TOLERANCE_STORED_DEFAULT, {
        pricePercent: '0',
        lineAbsoluteMinor: null,
        documentAbsoluteMinor: null,
        absoluteCurrency: null,
        overReceiptPercent: '0',
        holdFavourable: true,
    }, 'the stored default is not zero tolerance');
    strict_1.default.ok(Object.isFrozen(document_tolerance_js_1.DOCUMENT_TOLERANCE_STORED_DEFAULT));
});
(0, node_test_1.default)('the Recommended preset: 1 %, 5.00 per line in the company currency, nothing over the order, favourable held', () => {
    strict_1.default.deepEqual((0, document_tolerance_js_1.recommendedDocumentTolerance)('CAD'), {
        pricePercent: '1',
        lineAbsoluteMinor: 500n,
        documentAbsoluteMinor: null,
        absoluteCurrency: 'CAD',
        overReceiptPercent: '0',
        holdFavourable: true,
    });
    strict_1.default.equal((0, document_tolerance_js_1.recommendedDocumentTolerance)('USD').absoluteCurrency, 'USD');
    strict_1.default.deepEqual((0, document_tolerance_js_1.documentToleranceProblems)(SETTING, (0, document_tolerance_js_1.recommendedDocumentTolerance)('CAD')), []);
    strict_1.default.deepEqual((0, document_tolerance_js_1.documentToleranceProblems)(SETTING, document_tolerance_js_1.DOCUMENT_TOLERANCE_STORED_DEFAULT), []);
});
(0, node_test_1.default)('a value storage would refuse is named before the put', () => {
    const base = document_tolerance_js_1.DOCUMENT_TOLERANCE_STORED_DEFAULT;
    const cases = [
        ['bad id', 'not a setting', base, /canonical ID/u],
        ['negative', SETTING, { ...base, pricePercent: '-1' }, /price limit/u],
        ['over 100', SETTING, { ...base, pricePercent: '100.5' }, /at most 100/u],
        [
            'five places',
            SETTING,
            { ...base, pricePercent: '1.00005' },
            /four decimal/u,
        ],
        [
            'float text',
            SETTING,
            { ...base, overReceiptPercent: '1e1' },
            /over-receipt/u,
        ],
        [
            'negative amount',
            SETTING,
            { ...base, lineAbsoluteMinor: -1n, absoluteCurrency: 'CAD' },
            /not negative/u,
        ],
        [
            'amount without currency',
            SETTING,
            { ...base, documentAbsoluteMinor: 0n },
            /names its currency/u,
        ],
        [
            'currency alone',
            SETTING,
            { ...base, absoluteCurrency: 'CAD' },
            /only with an amount/u,
        ],
        [
            'amount beyond bigint',
            SETTING,
            {
                ...base,
                documentAbsoluteMinor: 2n ** 63n,
                absoluteCurrency: 'CAD',
            },
            /document amount limit is at most 9223372036854775807/u,
        ],
        [
            'lower-case currency',
            SETTING,
            { ...base, lineAbsoluteMinor: 1n, absoluteCurrency: 'cad' },
            /three-letter/u,
        ],
    ];
    for (const [name, setting, value, problem] of cases) {
        const problems = (0, document_tolerance_js_1.documentToleranceProblems)(setting, value);
        strict_1.default.ok(problems.some((text) => problem.test(text)), `${name}: ${JSON.stringify(problems)}`);
    }
    strict_1.default.deepEqual((0, document_tolerance_js_1.documentToleranceProblems)(SETTING, {
        ...base,
        pricePercent: null,
        overReceiptPercent: '100',
    }), [], 'off and 100 are admitted');
    strict_1.default.equal(document_tolerance_js_1.DOCUMENT_TOLERANCE_MAX_MINOR, 2n ** 63n - 1n);
    strict_1.default.deepEqual((0, document_tolerance_js_1.documentToleranceProblems)(SETTING, {
        ...base,
        lineAbsoluteMinor: document_tolerance_js_1.DOCUMENT_TOLERANCE_MAX_MINOR,
        documentAbsoluteMinor: document_tolerance_js_1.DOCUMENT_TOLERANCE_MAX_MINOR,
        absoluteCurrency: 'CAD',
    }), [], 'the largest stored amount is admitted');
});
(0, node_test_1.default)('nothing outside the settings module reads the settings or grants the permission', () => {
    const sources = (0, node_fs_1.globSync)('{apps,packages}/*/src/**/*.{ts,tsx,mjs}');
    const readers = sources.filter((path) => /platform\.document_tolerance|document_tolerance_configure/u.test((0, node_fs_1.readFileSync)(path, 'utf8')));
    strict_1.default.deepEqual(readers, ['packages/postgres-provider/src/document-tolerance-settings.ts'], 'a code path reads tolerance settings or grants their permission before any business switches them on');
});
