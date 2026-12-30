"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const component_registry_js_1 = require("../../apps/web/src/component-registry.js");
const surface_runtime_js_1 = require("../../apps/web/src/surface-runtime.js");
// OWNER-JOURNEYS-5: a closed list of more than five options is a box with
// suggestions; a person picks and reads the option's words, never its id,
// and the form reader turns the words back into the option.
const options = [
    'Warehouse',
    'Store',
    'Storage',
    'Receiving',
    'Shipping',
    'In transit',
].map((label) => ({
    label,
    optionId: 'northstar.app:option.' + label.toLowerCase().replace(' ', '_'),
}));
const typeField = {
    fieldId: 'type',
    kind: 'enumFieldType',
    required: false,
    options,
};
const surface = {
    fields: [
        typeField,
        { fieldId: 'name', kind: 'textFieldType', required: false },
    ],
};
(0, node_test_1.default)('a long list suggests words and shows the chosen option by its words', () => {
    const html = (0, component_registry_js_1.renderEnumControl)(options, 'value:type', '', 3, 'northstar.app:option.in_transit');
    strict_1.default.match(html, /^<input name="value:type" value="In transit" list=/u);
    strict_1.default.ok(html.includes('<option value="Warehouse"></option>'));
    strict_1.default.ok(!html.includes('northstar.app:option'), 'an option id is shown');
    // Five or fewer stay a menu whose values are the ids.
    strict_1.default.match((0, component_registry_js_1.renderEnumControl)(options.slice(0, 5), 'value:type', '', 3, undefined), /^<select name="value:type"[^>]*><option value=""><\/option><option value="northstar.app:option.warehouse">Warehouse<\/option>/u);
});
(0, node_test_1.default)('the words of exactly one option become that option; anything else is kept', () => {
    strict_1.default.equal((0, surface_runtime_js_1.enumChoiceFromWords)(surface, 'type', 'In transit'), 'northstar.app:option.in_transit');
    strict_1.default.equal((0, surface_runtime_js_1.enumChoiceFromWords)(surface, 'type', ' Warehouse '), 'northstar.app:option.warehouse');
    // An id posted by an older page is kept; unknown words go on to the
    // provider, which refuses them by name.
    strict_1.default.equal((0, surface_runtime_js_1.enumChoiceFromWords)(surface, 'type', 'northstar.app:option.store'), 'northstar.app:option.store');
    strict_1.default.equal((0, surface_runtime_js_1.enumChoiceFromWords)(surface, 'type', 'warehouse'), 'warehouse');
    strict_1.default.equal((0, surface_runtime_js_1.enumChoiceFromWords)(surface, 'type', ''), '');
    strict_1.default.equal((0, surface_runtime_js_1.enumChoiceFromWords)(surface, 'type', undefined), undefined);
    // Not an enumeration: the text is kept as typed.
    strict_1.default.equal((0, surface_runtime_js_1.enumChoiceFromWords)(surface, 'name', 'Warehouse'), 'Warehouse');
    // Two options with the same words: neither is guessed.
    strict_1.default.equal((0, surface_runtime_js_1.enumChoiceFromWords)({
        fields: [
            {
                ...typeField,
                options: [...options, { label: 'Store', optionId: 'x:option.b' }],
            },
        ],
    }, 'type', 'Store'), 'Store');
});
