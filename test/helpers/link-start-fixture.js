"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.EVERY_LOCAL = exports.fromSite = exports.leadRule = exports.salesRule = exports.LEAD = exports.SALESPERSON = exports.LINK_START_TYPES = exports.CUSTOMER_FIELD = exports.link = exports.localOfKind = exports.kindFields = exports.EVERY_KIND = exports.JOBS = exports.CONTRACTS = exports.SITES = exports.PEOPLE = exports.relation = exports.field = exports.entity = exports.changeSet = void 0;
/**
 * LINK-START-1: two trades. A hire contract that starts with the salesperson,
 * the terms and the address of its customer; a repair job whose lead comes
 * from its customer, otherwise from its site, otherwise from the customer of
 * that site. Test words only: no runtime code knows them. All names are
 * invented.
 */
const record_members_js_1 = require("../../packages/canonical-model/src/record-members.js");
const starting_values_fixture_js_1 = require("./starting-values-fixture.js");
Object.defineProperty(exports, "changeSet", { enumerable: true, get: function () { return starting_values_fixture_js_1.changeSet; } });
Object.defineProperty(exports, "entity", { enumerable: true, get: function () { return starting_values_fixture_js_1.entity; } });
Object.defineProperty(exports, "field", { enumerable: true, get: function () { return starting_values_fixture_js_1.field; } });
Object.defineProperty(exports, "relation", { enumerable: true, get: function () { return starting_values_fixture_js_1.relation; } });
exports.PEOPLE = 'custom_people';
exports.SITES = 'custom_sites';
exports.CONTRACTS = 'custom_contracts';
exports.JOBS = 'custom_jobs';
/** One field of every kind the form "Add fields" knows. */
exports.EVERY_KIND = {
    text: { label: 'Access note' },
    number: { label: 'Days to pay' },
    date: { label: 'Valid until' },
    yesNo: { label: 'Needs a call first' },
    choice: { label: 'Terms', options: ['Weekly', 'Monthly'] },
    decimal: { label: 'Discount', scale: 2 },
    money: { label: 'Day price', currency: { kind: 'fixed', code: 'CAD' } },
    quantity: { label: 'Usual load', unit: 'kg', scale: 1 },
    longText: { label: 'Directions' },
    currency: { label: 'Paid in' },
};
const kindFields = (over = {}) => record_members_js_1.CUSTOM_FIELD_TYPES.map((type) => ({
    type,
    ...exports.EVERY_KIND[type],
    ...over[type],
}));
exports.kindFields = kindFields;
const localOfKind = (type) => String(exports.EVERY_KIND[type].label).toLowerCase().replaceAll(' ', '_');
exports.localOfKind = localOfKind;
const type = (label, fields = [], companyOwnership = 'entityOwned') => ({
    kind: 'addRecordType',
    label,
    companyOwnership,
    fields: [{ label: 'Name', type: 'text', required: true }, ...fields],
});
const link = (of, to, label, required = false) => ({
    kind: 'addLink',
    entity: (0, starting_values_fixture_js_1.entity)(of),
    target: (0, starting_values_fixture_js_1.entity)(to),
    label,
    required,
});
exports.link = link;
const moment = (of, label) => ({
    kind: 'addDateTimeField',
    schemaVersion: 'northstar.date-time-field/v1',
    target: { kind: 'tenantRecordType', recordTypeId: (0, starting_values_fixture_js_1.entity)(of) },
    fieldId: (0, starting_values_fixture_js_1.field)(`${of}_${label.toLowerCase().replaceAll(' ', '_')}`),
    label,
    required: false,
    zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
});
const address = (of, label) => ({
    kind: 'addAddressField',
    schemaVersion: 'v6',
    entity: (0, starting_values_fixture_js_1.entity)(of),
    fieldId: (0, starting_values_fixture_js_1.field)(`${of}_${label.toLowerCase().replaceAll(' ', '_')}`),
    label,
    required: false,
});
/** The built-in customers take a link once they have a field of their own: a
 * change of its own, before. */
exports.CUSTOMER_FIELD = {
    kind: 'addField',
    entity: (0, starting_values_fixture_js_1.entity)('party'),
    field: { label: 'Phone at night', type: 'text' },
};
/** People, customers with a salesperson, sites, contracts and jobs. A contract
 * has more choices than a site has. */
exports.LINK_START_TYPES = (0, starting_values_fixture_js_1.changeSet)([
    type('People', [], 'tenantShared'),
    (0, exports.link)('party', exports.PEOPLE, 'Salesperson'),
    type('Sites', (0, exports.kindFields)()),
    (0, exports.link)(exports.SITES, 'party', 'Owner'),
    (0, exports.link)(exports.SITES, exports.PEOPLE, 'Keyholder'),
    moment(exports.SITES, 'Opens'),
    address(exports.SITES, 'Gate'),
    type('Contracts', (0, exports.kindFields)({ choice: { options: ['Monthly', 'By the job', 'weekly'] } })),
    (0, exports.link)(exports.CONTRACTS, 'party', 'Customer'),
    (0, exports.link)(exports.CONTRACTS, exports.SITES, 'Site'),
    (0, exports.link)(exports.CONTRACTS, exports.PEOPLE, 'Salesperson'),
    moment(exports.CONTRACTS, 'Opens'),
    address(exports.CONTRACTS, 'Gate'),
    type('Jobs', [{ label: 'Note', type: 'text' }]),
    (0, exports.link)(exports.JOBS, 'party', 'Customer'),
    (0, exports.link)(exports.JOBS, exports.SITES, 'Site'),
    (0, exports.link)(exports.JOBS, exports.PEOPLE, 'Lead'),
]);
exports.SALESPERSON = (0, starting_values_fixture_js_1.relation)(`${exports.CONTRACTS}_salesperson`);
exports.LEAD = (0, starting_values_fixture_js_1.relation)(`${exports.JOBS}_lead`);
const OF_CUSTOMER = (0, starting_values_fixture_js_1.relation)('custom_party_salesperson');
exports.salesRule = {
    kind: 'declareStartingValue',
    entity: (0, starting_values_fixture_js_1.entity)(exports.CONTRACTS),
    fieldId: exports.SALESPERSON,
    from: `${(0, starting_values_fixture_js_1.relation)(`${exports.CONTRACTS}_customer`)} ${OF_CUSTOMER}`,
};
/** From the customer, otherwise the site, otherwise the owner of the site. */
exports.leadRule = {
    kind: 'declareStartingValue',
    entity: (0, starting_values_fixture_js_1.entity)(exports.JOBS),
    fieldId: exports.LEAD,
    from: `${(0, starting_values_fixture_js_1.relation)(`${exports.JOBS}_customer`)} ${OF_CUSTOMER}`,
    otherwise: `${(0, starting_values_fixture_js_1.relation)(`${exports.JOBS}_site`)} ${(0, starting_values_fixture_js_1.relation)(`${exports.SITES}_keyholder`)}`,
    otherwiseNext: `${(0, starting_values_fixture_js_1.relation)(`${exports.JOBS}_site`)} ${(0, starting_values_fixture_js_1.relation)(`${exports.SITES}_owner`)} ${OF_CUSTOMER}`,
};
/** Every field of a contract that is no link, from the same field of its site. */
const fromSite = (local) => ({
    kind: 'declareStartingValue',
    entity: (0, starting_values_fixture_js_1.entity)(exports.CONTRACTS),
    fieldId: (0, starting_values_fixture_js_1.field)(`${exports.CONTRACTS}_${local}`),
    from: `${(0, starting_values_fixture_js_1.relation)(`${exports.CONTRACTS}_site`)} ${(0, starting_values_fixture_js_1.field)(`${exports.SITES}_${local}`)}`,
});
exports.fromSite = fromSite;
exports.EVERY_LOCAL = [
    ...record_members_js_1.CUSTOM_FIELD_TYPES.map(exports.localOfKind),
    'opens',
    'gate',
];
