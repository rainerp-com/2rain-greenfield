"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.extensionFields = exports.builtins = void 0;
exports.extensionPatches = extensionPatches;
/** EXT-FIELDS-1: the built-in record types an owner may extend, and one field
 * of every kind that used to be refused on them. */
exports.builtins = [
    'item',
    'location',
    'party',
    'purchase_order',
    'sales_order',
];
exports.extensionFields = [
    { label: 'Thickness', type: 'decimal', scale: 3 },
    { label: 'Tolerance', type: 'quantity', scale: 2, unit: 'kg' },
    { label: 'Quote currency', type: 'currency' },
    {
        label: 'Quoted fee',
        type: 'money',
        currency: { kind: 'stored', fieldLabel: 'Quote currency' },
    },
    { label: 'Deposit', type: 'money', currency: { kind: 'fixed', code: 'CAD' } },
    { label: 'Handling notes', type: 'longText' },
];
function extensionPatches(local) {
    return exports.extensionFields.map((field) => ({
        kind: 'addField',
        entity: `northstar.app:entity.${local}`,
        field,
    }));
}
