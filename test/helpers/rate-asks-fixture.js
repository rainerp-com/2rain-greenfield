"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.loadsRelease = exports.loadsAuthored = exports.RATES_FOR_WORK = exports.RATES = exports.LOAD_STEPS = exports.POTTER_LINK = exports.KILN_LINK = exports.WORK_OF = exports.WORK = exports.KILN = exports.LOAD = void 0;
/**
 * MADE-COST-1: pay rates on a record type nobody of us has heard of (Kiln
 * loads): its clock asks at the end what was done, it links to a Kiln (a type
 * of the test too) and to the Potter whose load it is, a person. A rate may
 * name each of the three. The words are test words only.
 */
const index_js_1 = require("../../packages/customization/src/index.js");
const time_billing_fixture_js_1 = require("./time-billing-fixture.js");
const NS = 'northstar.app';
exports.LOAD = 'custom_kiln_loads';
exports.KILN = 'custom_kilns';
const entity = (local) => `${NS}:entity.${local}`;
exports.WORK = `${NS}:field.${exports.LOAD}_work`;
const WORK_OF = (name) => `${NS}:option.${exports.LOAD}_work_${name}`;
exports.WORK_OF = WORK_OF;
exports.KILN_LINK = `${NS}:relation.${exports.LOAD}_kiln`;
exports.POTTER_LINK = `${NS}:relation.${exports.LOAD}_potter`;
const recordType = (label, fields = []) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }, ...fields],
});
const link = (label, target) => ({
    kind: 'addLink',
    entity: entity(exports.LOAD),
    label,
    target: entity(target),
    required: false,
});
/** What stands before any rate may be for work. */
exports.LOAD_STEPS = [
    () => recordType('Kilns'),
    () => recordType('Kiln loads', [
        { label: 'Work', type: 'choice', options: ['Firing', 'Glazing'] },
    ]),
    () => link('Kiln', exports.KILN),
    () => link('Potter', 'party'),
    // The first clock of an application brings its time rules along.
    (authored) => ({
        kind: 'changeSet',
        patches: (0, index_js_1.draftTimeEntries)(authored, { entityId: entity(exports.LOAD) }),
    }),
    () => ({ kind: 'declareJournalCostObject', entityId: entity(exports.LOAD) }),
    () => ({ kind: 'declareClockAsks', entity: entity(exports.LOAD), atEnd: [exports.WORK] }),
];
exports.RATES = {
    kind: 'declareLabourCost',
    entity: entity(exports.LOAD),
    worker: entity('party'),
};
exports.RATES_FOR_WORK = {
    ...exports.RATES,
    forWork: 'yes',
    by: [exports.WORK, exports.KILN_LINK, exports.POTTER_LINK],
};
const loadsAuthored = (more = [exports.RATES_FOR_WORK]) => (0, time_billing_fixture_js_1.timeBillingAuthored)(0, [...exports.LOAD_STEPS, ...more.map((one) => () => one)]);
exports.loadsAuthored = loadsAuthored;
let fixture;
const loadsRelease = () => (fixture ??= (0, time_billing_fixture_js_1.releaseOf)((0, exports.loadsAuthored)().authored));
exports.loadsRelease = loadsRelease;
