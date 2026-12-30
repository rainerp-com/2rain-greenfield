"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/** STAFF-PICKERS-1: the words, the seal's end and the ERP's list of names. */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const staff_names_js_1 = require("../../apps/api/src/staff-names.js");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const ID = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const COMPANY = {
    kind: 'company',
    id: ID,
    name: 'Harbour',
    detail: 'HB',
};
(0, node_test_1.default)('a vouched name ends after fifteen minutes and in another environment', () => {
    const key = (0, node_crypto_1.randomBytes)(32);
    const holder = { tenantId: 't', environmentId: 'e', principal: 'p' };
    const sealed = (0, staff_names_js_1.sealName)(key, holder, COMPANY, 1000);
    strict_1.default.deepEqual((0, staff_names_js_1.openName)(key, holder, sealed, 1000 + staff_names_js_1.NAME_SECONDS - 1), COMPANY);
    strict_1.default.throws(() => (0, staff_names_js_1.openName)(key, holder, sealed, 1000 + staff_names_js_1.NAME_SECONDS));
    strict_1.default.throws(() => (0, staff_names_js_1.openName)(key, { ...holder, environmentId: 'f' }, sealed, 1000));
    strict_1.default.throws(() => (0, staff_names_js_1.openName)((0, node_crypto_1.randomBytes)(32), holder, sealed, 1000));
});
(0, node_test_1.default)('a company role is said for the IDs the terms hold, or not named at all', () => {
    const staff = { staff: OTHER, name: 'Ann' };
    const grant = {
        kind: 'grant',
        company: ID,
        targets: [staff, { role: 'Clerk', roleVersion: ID }],
    };
    strict_1.default.equal((0, staff_names_js_1.roleSentence)(grant, COMPANY), `Give Ann (Staff ID ${OTHER}) the role Clerk in the company Harbour (HB · ID ${ID}).`);
    strict_1.default.equal((0, staff_names_js_1.roleSentence)({ kind: 'revoke', company: ID, targets: [staff] }, null), `Remove the company role of Ann (Staff ID ${OTHER}) in the company with ID ${ID} (chosen by ID, so its name is not shown).`);
    // SOLE-GIVER-1: about oneself, with the sentence before the yes.
    strict_1.default.equal((0, staff_names_js_1.roleSentence)({ ...grant, principal: OTHER }, COMPANY), `Give yourself, Ann (Staff ID ${OTHER}), the role Clerk in the company Harbour (HB · ID ${ID}). You are the only one who can give rights here. This is written in the history.`);
    strict_1.default.throws(() => (0, staff_names_js_1.roleSentence)({ ...grant, company: OTHER }, COMPANY));
    strict_1.default.throws(() => (0, staff_names_js_1.roleSentence)(grant, { ...COMPANY, kind: 'contact' }));
    strict_1.default.equal((0, staff_names_js_1.roleSentence)({ kind: 'customize', targets: [] }, null), null);
});
(0, node_test_1.default)('the wait is one plain sentence', () => {
    strict_1.default.match((0, staff_names_js_1.waitSentence)(1), /Wait 1 minute, then/u);
    strict_1.default.match((0, staff_names_js_1.waitSentence)(12), /Wait 12 minutes, then/u);
});
(0, node_test_1.default)('each name carries its own vouched choice, and one that cannot be linked carries none', async () => {
    const row = (id, state, name = 'Sam <b>') => ({
        id,
        name,
        detail: 'W-1',
        state,
    });
    const { html } = await (0, customize_screen_js_1.renderStaffNames)({
        kind: 'contact',
        search: '"x',
        rows: [row(ID, 'Not linked'), row(OTHER, 'Not eligible')],
        more: true,
    }, 'https://login.test', async (names) => names.map(({ id }) => 'seal-' + id), '');
    strict_1.default.ok(html.includes(`https://login.test/staff#chosen=seal-${ID}`));
    strict_1.default.ok(!html.includes('seal-' + OTHER));
    strict_1.default.ok(html.includes('Sam &lt;b&gt;') && !html.includes('Sam <b>'));
    strict_1.default.ok(html.includes('value="&quot;x"'));
    strict_1.default.match(html, /More names match/u);
});
