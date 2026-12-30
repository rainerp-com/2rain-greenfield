"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BUTTON-ACTS-2: a change brings buttons that its form knows nothing of. Whoever
 * opens a saved change in the form that wrote it reads it without them, whatever
 * kind brought them; and a page has the one script only where it has a form.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const surface_client_js_1 = require("../../apps/web/src/surface-client.js");
const brings_buttons_js_1 = require("../../packages/customization/src/brings-buttons.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const staff_field_preview_js_1 = require("../../packages/postgres-provider/src/staff-field-preview.js");
(0, node_test_1.default)('a saved change is read as its form wrote it, without the buttons it brought', () => {
    const kinds = [
        // Kinds older than descriptors say it in `brings-buttons.ts`.
        'declareLineFill',
        'declareCustomerLink',
        'declareOpenItem',
        'addBookingSlotTasks',
        ...index_js_1.CHANGE_KINDS.map(({ kind }) => kind),
    ].filter((kind) => (0, brings_buttons_js_1.bringsButtons)(kind));
    strict_1.default.ok(kinds.length > 6, kinds.join(', '));
    for (const kind of kinds) {
        const written = { kind, label: 'As it was written' };
        const saved = { ...written, buttons: [{ label: { text: 'Brought' } }] };
        const read = (change) => (0, staff_field_preview_js_1.savedForm)(Buffer.from(JSON.stringify(change)));
        strict_1.default.deepEqual(read(saved), written, kind);
        const set = (member) => ({
            kind: 'changeSet',
            patches: [{ kind: 'addRecordType', label: 'Another' }, member],
        });
        strict_1.default.deepEqual(read(set(saved)), set(written), `${kind} in a set`);
    }
});
(0, node_test_1.default)('a page has the one script where a form stands on it, and a paper has none', () => {
    const page = (main) => `<!doctype html><html><body><main>${main}</main></body></html>`;
    const form = page('<form method="post"><button>Yes</button></form>');
    const scripted = (0, surface_client_js_1.withPageScript)(form);
    strict_1.default.ok(scripted.includes(`<script>${surface_client_js_1.SURFACE_CLIENT_SCRIPT}</script>`));
    strict_1.default.equal((0, surface_client_js_1.withPageScript)(scripted), scripted);
    for (const nothing of [
        page('<h1>Statement</h1><p>Print a form of this.</p>'),
        page('<h1>Your app is not available</h1><a href="/">Try again</a>'),
    ])
        strict_1.default.equal((0, surface_client_js_1.withPageScript)(nothing), nothing);
});
