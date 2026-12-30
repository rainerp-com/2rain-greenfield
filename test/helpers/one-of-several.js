"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.field = exports.entity = exports.oneOfShop = exports.severalSteps = exports.contactRule = exports.equipmentRule = exports.REACHED = exports.RECOGNISED = exports.SITE = exports.MACHINE = void 0;
/**
 * SMALL-GAPS-271: record types of two trades, each with a rule "at least one
 * of these": a workshop's machines (serial, plate, ...) and the sites a hire
 * firm delivers to (phone, mail, ...).
 */
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const validation_draft_js_1 = require("../../packages/customization/src/validation-draft.js");
const proof_names_js_1 = require("./proof-names.js");
Object.defineProperty(exports, "entity", { enumerable: true, get: function () { return proof_names_js_1.entity; } });
Object.defineProperty(exports, "field", { enumerable: true, get: function () { return proof_names_js_1.field; } });
exports.MACHINE = 'custom_machines';
exports.SITE = 'custom_sites';
exports.RECOGNISED = 'Say how it is recognised.';
exports.REACHED = 'Say how to reach them.';
const texts = (labels) => labels.map((label) => ({ label, type: 'text' }));
const local = (label) => label.toLowerCase().replaceAll(' ', '_');
const KNOWN_BY = ['Serial', 'Second serial', 'Plate', 'Make', 'Colour'];
const REACHED_BY = ['Phone', 'Mail', 'Gate code', 'Radio channel'];
const equipmentRule = (count, also = []) => ({
    type: exports.MACHINE,
    fields: [...also, ...KNOWN_BY.slice(0, count).map(local)],
    message: exports.RECOGNISED,
});
exports.equipmentRule = equipmentRule;
const contactRule = (type = exports.MACHINE) => ({
    type,
    fields: REACHED_BY.map(local),
    message: exports.REACHED,
});
exports.contactRule = contactRule;
const ruleStep = ({ type, fields, message }) => ({
    name: message,
    // As the form of Customize drafts it.
    draft: (authored) => (0, validation_draft_js_1.oneOfSeveralValidationDraft)((0, index_js_1.customizationTargets)((0, three_in_one_setup_js_1.normalized)(authored)).validationTargets.find(({ entityId }) => entityId === (0, proof_names_js_1.entity)(type)), { fieldIds: fields.map((one) => (0, proof_names_js_1.field)(`${type}_${one}`)), message }),
});
const severalSteps = (rules) => [
    {
        name: 'Machines',
        draft: () => (0, three_in_one_setup_js_1.recordType)('Machines', texts(['Name', ...KNOWN_BY, ...REACHED_BY])),
    },
    {
        name: 'Sites',
        draft: () => (0, three_in_one_setup_js_1.recordType)('Sites', texts(['Name', ...REACHED_BY])),
    },
    ...rules.map(ruleStep),
];
exports.severalSteps = severalSteps;
/** The application with those rules, as the compiler reads it. */
const oneOfShop = (rules) => (0, three_in_one_setup_js_1.normalized)((0, three_in_one_setup_js_1.composeSteps)((0, exports.severalSteps)(rules)).authored);
exports.oneOfShop = oneOfShop;
