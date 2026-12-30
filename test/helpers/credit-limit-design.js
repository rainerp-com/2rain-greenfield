"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.withCreditRule = exports.creditRule = exports.letThroughParts = exports.THROUGH = exports.OVER = exports.REASON = exports.CREDIT_CURRENCY = exports.LIMIT = void 0;
const taken_billing_fixture_js_1 = require("./taken-billing-fixture.js");
exports.LIMIT = `${taken_billing_fixture_js_1.NS}field.party_credit_limit`;
exports.CREDIT_CURRENCY = `${taken_billing_fixture_js_1.NS}field.party_default_currency`;
exports.REASON = `${taken_billing_fixture_js_1.NS}field.${taken_billing_fixture_js_1.ORDER}_why_over_the_limit`;
exports.OVER = 'Open over the limit';
exports.THROUGH = 'open_over_the_limit';
/** The second action and the text its reason stands in. */
exports.letThroughParts = [
    {
        kind: 'addField',
        entity: `${taken_billing_fixture_js_1.NS}entity.${taken_billing_fixture_js_1.ORDER}`,
        field: { label: 'Why over the limit', type: 'text' },
    },
    {
        kind: 'extendLifecycle',
        entity: `${taken_billing_fixture_js_1.NS}entity.${taken_billing_fixture_js_1.ORDER}`,
        states: [],
        transitions: [{ label: exports.OVER, from: 'Draft', to: 'Open' }],
    },
];
const creditRule = (over = {}, action = 'Open') => ({
    kind: 'guardMove',
    entity: `${taken_billing_fixture_js_1.NS}entity.${taken_billing_fixture_js_1.ORDER}`,
    action,
    requires: {
        kind: 'creditLimit',
        customer: `${taken_billing_fixture_js_1.NS}relation.${taken_billing_fixture_js_1.ORDER}_customer`,
        limit: exports.LIMIT,
        amount: {
            field: `${taken_billing_fixture_js_1.NS}field.${taken_billing_fixture_js_1.ORDER}_lines_charge`,
            lines: `${taken_billing_fixture_js_1.NS}relation.${taken_billing_fixture_js_1.ORDER}_lines_parent`,
        },
        agreed: ['Open'],
        letThrough: { action: exports.OVER, reason: exports.REASON },
        ...over,
    },
});
exports.creditRule = creditRule;
/** The order with the rule, applied to `patches`. */
const withCreditRule = (patches, rule = (0, exports.creditRule)()) => {
    let at = { patches: [...patches], authored: undefined };
    for (const change of [...exports.letThroughParts, rule])
        at = (0, taken_billing_fixture_js_1.recorded)(at.patches, change);
    return at;
};
exports.withCreditRule = withCreditRule;
