"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * ROLE-PUBLISH-SIGNED-1 review fix S1 / orchestrator ruling 2: the role
 * composer's preview of a changed role says "nobody loses anything" only for a
 * counted zero; a count that could not be read is said to be unavailable.
 * Expected reds: test/evidence/ROLE-PUBLISH-SIGNED-1.expected-red.json.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const component_registry_js_1 = require("../../apps/web/src/component-registry.js");
const create = { permissionId: 'p.create', label: 'Create' };
const read = { permissionId: 'p.read', label: 'Read' };
const changed = (losses) => ({
    roleKey: 'desk',
    label: 'Desk',
    permissions: [create],
    revises: { priorLabel: 'Desk', added: [], removed: [read] },
    ...(losses !== undefined && { losses }),
});
const render = (losses) => (0, component_registry_js_1.roleTerms)({ choices: [create, read], terms: changed(losses) });
const NOBODY = /Nobody who holds this role now loses anything/u;
const UNAVAILABLE = /The number of people who hold this role now is unavailable/u;
(0, node_test_1.default)('a changed role preview names the holders who lose something and never says nobody loses', () => {
    const html = render({
        people: 2,
        lost: [{ ...read, people: 2 }],
    });
    strict_1.default.doesNotMatch(html, NOBODY, 'the preview said nobody loses anything while holders lose');
    strict_1.default.match(html, /When this goes live, 2 people who hold this role lose/u);
});
(0, node_test_1.default)('a changed role preview says nobody loses anything only for a counted zero', () => {
    strict_1.default.match(render({ people: 0, lost: [] }), NOBODY);
    for (const uncounted of [null, undefined]) {
        const html = render(uncounted);
        strict_1.default.doesNotMatch(html, NOBODY, 'the preview said nobody loses anything without a count');
        strict_1.default.match(html, UNAVAILABLE, 'the preview did not say the count is unavailable');
    }
});
(0, node_test_1.default)('the preview does not tell a sole owner that somebody else must approve', () => {
    const html = render({ people: 0, lost: [] });
    strict_1.default.doesNotMatch(html, /Another person must approve it/u);
    strict_1.default.match(html, /by another person who may approve changes, or by you if you are the owner and nobody else can/u);
});
