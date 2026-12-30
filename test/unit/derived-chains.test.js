"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * X12-DERIVED-CHAINS: a derived value reads other derived values and totals,
 * evaluated in dependency order, with a cycle refused at compile by name.
 * Each discriminating test names the check whose removal reds it
 * (test/evidence/X12-DERIVED-CHAINS.expected-red.json).
 *
 * The fixture's field IDs sort differently from the dependency order
 * (allowance < amount, but the allowance reads the amount), so an order by
 * field ID is a wrong evaluation order these tests see.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const line_totals_js_1 = require("../../packages/canonical-model/src/line-totals.js");
const protocol_js_1 = require("../../packages/compiler/src/protocol.js");
const application_before_stock_count_workflow_js_1 = require("../helpers/application-before-stock-count-workflow.js");
const derived_chains_fixture_js_1 = require("../helpers/derived-chains-fixture.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const bind = (authored) => (0, line_totals_js_1.bindLineTotals)((0, index_js_1.normalizeApplicationPackage)(authored));
const bound = (authored) => {
    const result = bind(authored);
    strict_1.default.ok(result.status === 'bound', JSON.stringify(result));
    return result.binding;
};
function refuses(authored, message, reason) {
    const result = bind(authored);
    strict_1.default.equal(result.status, 'refused', reason);
    strict_1.default.equal(result.status === 'refused' && result.message, message, reason);
}
const f = (fieldId) => ({ kind: 'field', fieldId });
const linesOf = (authored) => bound(authored).derived.get(`${line_totals_fixture_js_1.NS}:entity.custom_rental_contract_lines`);
(0, node_test_1.default)('X12 binder: line derivations are ordered by dependency, not by field ID or declaration order', () => {
    // Declared net, allowance, amount; field-ID order is allowance, amount, net.
    strict_1.default.deepEqual(linesOf((0, derived_chains_fixture_js_1.chainAuthored)()).map(({ fieldId }) => fieldId), [derived_chains_fixture_js_1.LINE_AMOUNT, derived_chains_fixture_js_1.LINE_DISCOUNT, derived_chains_fixture_js_1.LINE_NET], 'the derived values are not in evaluation order');
    strict_1.default.equal(bound((0, derived_chains_fixture_js_1.chainAuthored)()).chained, true);
});
(0, node_test_1.default)('X12 evaluator: each value reads the rounded value before it, exactly once (1.5 x 0.33 = 0.50; 12.5% of it 0.06; net 0.44)', () => {
    const values = {
        [(0, line_totals_fixture_js_1.l)('days')]: '1.5',
        [(0, line_totals_fixture_js_1.l)('daily_rate')]: '0.33',
        [(0, line_totals_fixture_js_1.l)('discount')]: '12.5',
    };
    const { values: derived } = (0, line_totals_js_1.evaluateDerivedChain)(linesOf((0, derived_chains_fixture_js_1.chainAuthored)()), values);
    // Exact through the chain (no rounding at the amount) would give 0.43.
    strict_1.default.deepEqual(derived, { [derived_chains_fixture_js_1.LINE_AMOUNT]: '0.5', [derived_chains_fixture_js_1.LINE_DISCOUNT]: '0.06', [derived_chains_fixture_js_1.LINE_NET]: '0.44' }, 'a dependent did not read its operand as rounded and stored');
    // The same values in field-ID order: the allowance reads no amount yet.
    const byId = [...linesOf((0, derived_chains_fixture_js_1.chainAuthored)())].sort((a, b) => a.fieldId < b.fieldId ? -1 : 1);
    strict_1.default.notDeepEqual((0, line_totals_js_1.evaluateDerivedChain)(byId, values).values, derived);
});
(0, node_test_1.default)('X12 evaluator: a changed input recomputes every dependent from the new value, not the prior one', () => {
    const prior = {
        [(0, line_totals_fixture_js_1.l)('days')]: '2',
        [(0, line_totals_fixture_js_1.l)('daily_rate')]: '10',
        [(0, line_totals_fixture_js_1.l)('discount')]: '10',
        [derived_chains_fixture_js_1.LINE_AMOUNT]: '20',
        [derived_chains_fixture_js_1.LINE_DISCOUNT]: '2',
        [derived_chains_fixture_js_1.LINE_NET]: '18',
    };
    const { values, outcomes } = (0, line_totals_js_1.evaluateDerivedChain)(linesOf((0, derived_chains_fixture_js_1.chainAuthored)()), {
        ...prior,
        [(0, line_totals_fixture_js_1.l)('days')]: '3',
    });
    strict_1.default.deepEqual(values, {
        [derived_chains_fixture_js_1.LINE_AMOUNT]: '30',
        [derived_chains_fixture_js_1.LINE_DISCOUNT]: '3',
        [derived_chains_fixture_js_1.LINE_NET]: '27',
    });
    strict_1.default.equal(outcomes.size, 3, 'a dependent was evaluated more than once');
});
(0, node_test_1.default)('X12 binder: a cycle is refused at compile, by name', () => {
    const authored = (0, derived_chains_fixture_js_1.chainAuthored)();
    authored.derivedDecimals = [
        { ...derived_chains_fixture_js_1.amountDerivation, expression: { ...f(derived_chains_fixture_js_1.LINE_NET) } },
        derived_chains_fixture_js_1.discountDerivation,
        derived_chains_fixture_js_1.netDerivation,
    ];
    refuses(authored, `Derived values cannot read each other in a circle: ${derived_chains_fixture_js_1.LINE_DISCOUNT} -> ${derived_chains_fixture_js_1.LINE_AMOUNT} -> ${derived_chains_fixture_js_1.LINE_NET} -> ${derived_chains_fixture_js_1.LINE_DISCOUNT}.`, 'a cycle of derived values was admitted');
    const self = (0, derived_chains_fixture_js_1.chainAuthored)();
    self.derivedDecimals = [
        {
            ...derived_chains_fixture_js_1.amountDerivation,
            expression: {
                kind: 'arithmetic',
                operator: 'add',
                left: f(derived_chains_fixture_js_1.LINE_AMOUNT),
                right: f((0, line_totals_fixture_js_1.l)('days')),
            },
        },
    ];
    refuses(self, `A derivation cannot read itself: ${derived_chains_fixture_js_1.LINE_AMOUNT} -> ${derived_chains_fixture_js_1.LINE_AMOUNT}.`, 'a derived value reading itself was admitted');
});
(0, node_test_1.default)('X12 reader: a pinned derived list out of evaluation order is refused, so no reader evaluates a dependent first', () => {
    const ordered = linesOf((0, derived_chains_fixture_js_1.chainAuthored)());
    strict_1.default.ok((0, line_totals_js_1.parseCompiledDerivedFields)(structuredClone(ordered)));
    strict_1.default.equal((0, line_totals_js_1.parseCompiledDerivedFields)(structuredClone([...ordered].reverse())), null, 'an out-of-order pinned derived list was read');
});
(0, node_test_1.default)('X12 binder: the derived total reads the subtotal and freight; a total of stored fields alone and a cycle refuse', () => {
    const totals = bound((0, derived_chains_fixture_js_1.chainAuthored)()).derivedTotals.get(line_totals_fixture_js_1.CONTRACT);
    strict_1.default.deepEqual(totals.map(({ fieldId }) => fieldId), [derived_chains_fixture_js_1.GRAND_TOTAL]);
    const storedOnly = (0, derived_chains_fixture_js_1.chainAuthored)();
    storedOnly.derivedTotals = [
        { ...derived_chains_fixture_js_1.grandTotal, expression: { ...f(derived_chains_fixture_js_1.FREIGHT) }, absentAs: undefined },
    ];
    delete storedOnly.derivedTotals[0].absentAs;
    refuses(storedOnly, 'A derived total reads a total or another derived total; a value of stored fields alone is a derived value.', 'a derived total over stored fields alone was admitted');
    const circle = (0, derived_chains_fixture_js_1.chainAuthored)();
    const other = (0, line_totals_fixture_js_1.h)('total_with_tax');
    circle.derivedTotals = [
        {
            ...derived_chains_fixture_js_1.grandTotal,
            expression: {
                kind: 'arithmetic',
                operator: 'add',
                left: f(derived_chains_fixture_js_1.SUBTOTAL),
                right: f(other),
            },
            absentAs: undefined,
        },
        {
            ...derived_chains_fixture_js_1.grandTotal,
            fieldId: other,
            label: 'With tax',
            expression: {
                kind: 'arithmetic',
                operator: 'add',
                left: f(derived_chains_fixture_js_1.GRAND_TOTAL),
                right: f(derived_chains_fixture_js_1.SUBTOTAL),
            },
            absentAs: undefined,
        },
    ];
    for (const entry of circle.derivedTotals)
        delete entry.absentAs;
    refuses(circle, `Derived totals cannot read each other in a circle: ${derived_chains_fixture_js_1.GRAND_TOTAL} -> ${other} -> ${derived_chains_fixture_js_1.GRAND_TOTAL}.`, 'a cycle of derived totals was admitted');
    const stored = (0, derived_chains_fixture_js_1.chainAuthored)();
    stored.derivedDecimals = [
        ...stored.derivedDecimals,
        {
            schemaVersion: 'v6',
            fieldId: derived_chains_fixture_js_1.FREIGHT,
            entityId: line_totals_fixture_js_1.CONTRACT,
            expression: {
                kind: 'arithmetic',
                operator: 'multiply',
                left: f(derived_chains_fixture_js_1.GRAND_TOTAL),
                right: { kind: 'decimalLiteral', value: '1' },
            },
            rounding: 'halfAwayFromZero',
        },
    ];
    refuses(stored, 'A stored derived value cannot read a total; compute it as a derived total of the record instead.', 'a stored derived value reading a derived total was admitted');
});
(0, node_test_1.default)('X12 binder: a derived total chained through another is ordered after it', () => {
    const authored = (0, derived_chains_fixture_js_1.chainAuthored)();
    const deposit = (0, line_totals_fixture_js_1.h)('balance');
    authored.derivedTotals = [
        {
            ...derived_chains_fixture_js_1.grandTotal,
            fieldId: deposit,
            label: 'Balance',
            expression: {
                kind: 'arithmetic',
                operator: 'subtract',
                left: f(derived_chains_fixture_js_1.GRAND_TOTAL),
                right: f(derived_chains_fixture_js_1.FREIGHT),
            },
            absentAs: [{ fieldId: derived_chains_fixture_js_1.FREIGHT, value: '0' }],
        },
        derived_chains_fixture_js_1.grandTotal,
    ];
    // balance < grand_total by ID, but it reads the grand total.
    strict_1.default.deepEqual(bound(authored)
        .derivedTotals.get(line_totals_fixture_js_1.CONTRACT)
        .map(({ fieldId }) => fieldId), [derived_chains_fixture_js_1.GRAND_TOTAL, deposit], 'a derived total is not after the derived total it reads');
    const pinned = bound(authored).derivedTotals.get(line_totals_fixture_js_1.CONTRACT);
    const rollups = new Set([derived_chains_fixture_js_1.SUBTOTAL]);
    strict_1.default.ok((0, line_totals_js_1.parseCompiledDerivedTotals)(structuredClone(pinned), rollups));
    strict_1.default.equal((0, line_totals_js_1.parseCompiledDerivedTotals)(structuredClone([...pinned].reverse()), rollups), null, 'an out-of-order pinned derived-total list was read');
});
function compiled(authored) {
    const result = (0, line_totals_fixture_js_1.compileRental)(authored);
    strict_1.default.ok(result.status === 'compiled', JSON.stringify(result.status === 'compiled' ? null : result.diagnostics));
    return result;
}
const floor = (release, familyId) => release.bundle.releaseManifest.projections.find((entry) => entry.familyId === familyId).requiredRuntimeCapability.minimumVersion;
function queryCatalog(release) {
    const reference = release.bundle.releaseManifest.projections.find((entry) => entry.familyId === protocol_js_1.PROJECTION_FAMILY_IDS.queryCatalog);
    const decode = (hash) => JSON.parse(new TextDecoder().decode(release.bundle.artifacts.find((a) => a.contentHash === hash)
        .canonicalBytes));
    const manifest = decode(reference.artifactRoot);
    const chunks = manifest.chunks ?? [];
    const parts = chunks.length
        ? chunks.map(({ contentHash }) => decode(contentHash))
        : [manifest];
    return parts.flatMap((part) => part.queries ?? []);
}
(0, node_test_1.default)('X12 compiler: a chain raises the operation floor and a derived total the query floor; the get carries the total in order', () => {
    const release = compiled((0, application_before_stock_count_workflow_js_1.withoutBooks)((0, derived_chains_fixture_js_1.chainAuthored)()));
    strict_1.default.equal(floor(release, protocol_js_1.PROJECTION_FAMILY_IDS.operationCatalog), line_totals_js_1.DERIVED_CHAIN_OPERATION_READER, 'a derived chain did not raise the operation floor');
    strict_1.default.equal(floor(release, protocol_js_1.PROJECTION_FAMILY_IDS.queryCatalog), line_totals_js_1.DERIVED_TOTAL_QUERY_READER, 'a derived total did not raise the query floor');
    const get = queryCatalog(release).find(({ queryId }) => queryId === `${line_totals_fixture_js_1.NS}:query.custom_rental_contract_get`);
    strict_1.default.deepEqual(get.derivedTotals.map((d) => d.fieldId), [derived_chains_fixture_js_1.GRAND_TOTAL]);
    const without = compiled((0, application_before_stock_count_workflow_js_1.withoutBooks)((0, derived_chains_fixture_js_1.chainAuthored)({ derivedTotal: false })));
    strict_1.default.equal(floor(without, protocol_js_1.PROJECTION_FAMILY_IDS.queryCatalog), line_totals_js_1.ROLLUP_QUERY_READER);
    strict_1.default.ok(queryCatalog(without).every((query) => !('derivedTotals' in query)));
    // One derivation reading no other keeps slice 1's floor.
    const unchained = (0, derived_chains_fixture_js_1.chainAuthored)({ derivedTotal: false });
    unchained.derivedDecimals = [derived_chains_fixture_js_1.amountDerivation];
    unchained.rollups = [
        { ...unchained.rollups[0], aggregandFieldId: derived_chains_fixture_js_1.LINE_AMOUNT },
    ];
    strict_1.default.equal(floor(compiled((0, application_before_stock_count_workflow_js_1.withoutBooks)(unchained)), protocol_js_1.PROJECTION_FAMILY_IDS.operationCatalog), line_totals_js_1.LINE_TOTALS_OPERATION_READER);
});
(0, node_test_1.default)('X12 fix round: an absence default on a total in a derived total is refused, so an absent subtotal never reads as a number', () => {
    // Lines 100.00, (no amount), 50.00 and freight 25.00: the subtotal is
    // absent; a default of 0 would read the total as 25.00.
    const defaulted = (0, derived_chains_fixture_js_1.chainAuthored)();
    defaulted.derivedTotals = [
        {
            ...derived_chains_fixture_js_1.grandTotal,
            absentAs: [
                { fieldId: derived_chains_fixture_js_1.SUBTOTAL, value: '0' },
                { fieldId: derived_chains_fixture_js_1.FREIGHT, value: '0' },
            ],
        },
    ];
    refuses(defaulted, 'An absence default cannot name a total or a derived total: an absent total stays absent, it never counts as a number.', 'an absence default on a total was admitted');
    // A default on a stored operand (freight) stays admitted.
    strict_1.default.equal(bind((0, derived_chains_fixture_js_1.chainAuthored)()).status, 'bound');
});
(0, node_test_1.default)('X12 fix round: a stored derived value cannot read a figure the core writes on an open item or a taxed document', () => {
    // The roles are attached to the normalized package: the binder reads them
    // by field (open-item binding itself is not under test here).
    const normalized = () => structuredClone((0, index_js_1.normalizeApplicationPackage)((0, derived_chains_fixture_js_1.chainAuthored)()));
    const opensItem = (role) => {
        const authored = normalized();
        // The discount derivation reads l('discount'); name it as the core's.
        const roles = {
            numberFieldId: (0, line_totals_fixture_js_1.h)('number'),
            subtotalFieldId: (0, line_totals_fixture_js_1.h)('oi_subtotal'),
            totalFieldId: (0, line_totals_fixture_js_1.h)('oi_total'),
            appliedFieldId: (0, line_totals_fixture_js_1.h)('oi_applied'),
            balanceFieldId: (0, line_totals_fixture_js_1.h)('oi_balance'),
        };
        roles[role] = (0, line_totals_fixture_js_1.l)('discount');
        authored.openItems = [
            {
                schemaVersion: 'v6',
                entityId: line_totals_fixture_js_1.CONTRACT,
                side: 'debit',
                currencyFieldId: (0, line_totals_fixture_js_1.h)('currency'),
                ...roles,
            },
        ];
        return authored;
    };
    for (const [role, name] of [
        ['balanceFieldId', 'balance'],
        ['totalFieldId', 'total'],
        ['appliedFieldId', 'applied amount'],
        ['subtotalFieldId', 'subtotal'],
    ]) {
        const result = (0, line_totals_js_1.bindLineTotals)(opensItem(role));
        strict_1.default.equal(result.status, 'refused', `the ${name} was read`);
        strict_1.default.equal(result.status === 'refused' && result.message, `A stored derived value cannot read the document's ${name}, which the server writes; compute it as a derived total of the record instead.`);
    }
    const taxed = normalized();
    taxed.documentTaxes = [
        {
            schemaVersion: 'v6',
            entityId: line_totals_fixture_js_1.CONTRACT,
            lineTaxCodeFieldId: (0, line_totals_fixture_js_1.l)('tax_code'),
            taxTotalFieldId: (0, line_totals_fixture_js_1.l)('discount'),
        },
    ];
    const result = (0, line_totals_js_1.bindLineTotals)(taxed);
    strict_1.default.equal(result.status, 'refused', 'the tax total was read');
    strict_1.default.equal(result.status === 'refused' && result.message, "A stored derived value cannot read the document's tax total, which the server writes; compute it as a derived total of the record instead.");
});
