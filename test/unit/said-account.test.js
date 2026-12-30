"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const said_account_js_1 = require("../../packages/canonical-model/src/said-account.js");
const open_item_js_1 = require("../../packages/canonical-model/src/open-item.js");
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const starting_value_offers_js_1 = require("../../packages/customization/src/starting-value-offers.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
// BILL-ACCOUNT-1, without a database: the part in Customize and its words.
const NOTE = 'northstar.app:entity.custom_fee_note';
const RECEIPT = 'northstar.app:entity.custom_receipt';
const role = (name) => `northstar.ledger:role.${name}`;
const offer = (code, kind = 'expense', usual = false) => ({
    accountId: code,
    code,
    label: `Name ${code}`,
    roleId: role(kind),
    usual,
});
const apply = (authored, patch) => customization.applyCustomizationPatches(structuredClone(authored), [
    customization.CustomizationPatchSchema.parse(patch),
]);
const choice = {
    kind: 'declareOpenItemPosting',
    entity: NOTE,
    defaultRoleId: role('revenue'),
    allowedRoleIds: [role('other_income'), role('revenue')],
    lineChoosesAccount: true,
    lineAccounts: true,
};
const { authored: posting } = (0, open_item_fixture_js_1.openItemAuthored)({ posting: true });
const ruleOf = (authored) => authored.openItemPostings.find((rule) => rule.openItemEntityId === NOTE);
(0, node_test_1.default)('a type that posts already gets the account of its lines and nothing else', () => {
    const done = apply(posting, choice);
    strict_1.default.ok(done.status === 'applied', JSON.stringify(done));
    const after = done.authored;
    const before = ruleOf(posting);
    strict_1.default.deepEqual(ruleOf(after), {
        ...before,
        counterRole: {
            ...before.counterRole,
            lineAccountFieldId: 'northstar.app:field.custom_fee_note_lines_account_number',
        },
    });
    strict_1.default.equal((0, open_item_js_1.declaresLineAccounts)(posting), false);
    strict_1.default.equal((0, open_item_js_1.declaresLineAccounts)(after), true);
    strict_1.default.ok((0, document_posting_engines_js_1.postingOperationReaderFloors)(after).includes(open_item_js_1.LINE_ACCOUNT_OPERATION_READER), 'an older program would open it');
    const again = apply(after, choice);
    strict_1.default.equal(again.status, 'refused');
    strict_1.default.match(JSON.stringify(again), /say their account already/u);
});
(0, node_test_1.default)('it is refused with other roles, with another part beside it, and without lines', () => {
    for (const [other, words] of [
        [{ defaultRoleId: role('other_income') }, /with other roles/u],
        [
            { allowedRoleIds: [role('revenue')], lineChoosesAccount: false },
            /with other roles/u,
        ],
        [{ recognizeOverTime: 'periods' }, /Only the account of each line/u],
        [
            {
                entity: RECEIPT,
                defaultRoleId: role('undeposited_funds'),
                allowedRoleIds: [role('undeposited_funds')],
                lineChoosesAccount: false,
            },
            /Only lines a person enters/u,
        ],
    ]) {
        const refused = apply(posting, { ...choice, ...other });
        strict_1.default.equal(refused.status, 'refused', JSON.stringify(other));
        strict_1.default.match(JSON.stringify(refused), words);
    }
});
(0, node_test_1.default)('the form of a posting type sends exactly its roles, and is gone afterwards', () => {
    const offered = (authored) => customization
        .customizationTargets(authored)
        .lineAccountTargets?.find((t) => t.entityId === NOTE);
    strict_1.default.deepEqual(offered(posting), {
        entityId: NOTE,
        label: 'Fee note',
        defaultRoleId: role('revenue'),
        roleIds: [role('other_income'), role('revenue')],
        chosen: true,
    });
    const sent = (0, customize_screen_js_1.patchFromForm)({
        kind: 'declareOpenItemPosting',
        entity: NOTE,
        defaultRoleId: role('revenue'),
        lineChoosesAccount: 'on',
        [`role:${role('other_income')}`]: 'on',
        [`role:${role('revenue')}`]: 'on',
        lineAccounts: 'on',
    });
    const done = apply(posting, sent);
    strict_1.default.ok(done.status === 'applied', JSON.stringify(done));
    strict_1.default.equal(offered(done.authored), undefined);
});
(0, node_test_1.default)('the approver reads what changes; of a bill’s lines only the account may start from a linked record', () => {
    const party = (0, open_item_fixture_js_1.openItemAuthored)({ posting: true }).authored;
    const done = customization.applyCustomizationPatches(party, [
        customization.CustomizationPatchSchema.parse(choice),
        customization.CustomizationPatchSchema.parse({
            kind: 'addField',
            entity: 'northstar.app:entity.custom_account',
            field: { type: 'text', label: 'Usual account' },
        }),
    ]);
    strict_1.default.ok(done.status === 'applied', JSON.stringify(done));
    const after = done.authored;
    const lines = `${NOTE}_lines`;
    const offers = (0, starting_value_offers_js_1.startingValueOffers)(after).filter(({ entityId }) => entityId === lines);
    strict_1.default.deepEqual(offers.map(({ fieldId }) => fieldId), ['northstar.app:field.custom_fee_note_lines_account_number'], 'another field of an invoice line starts by itself');
    strict_1.default.ok(offers[0].sources.some(({ value }) => value.endsWith('field.custom_account_usual_account')));
    const text = customization.renderReleaseDiff({
        from: posting,
        to: after,
        diff: { changes: [] },
        storage: [],
    }).text;
    strict_1.default.match(text, /Each line of Fee note can say in "Account number" which account it goes to, .*\(Other income, Revenue\).*Documents issued already keep their entries\./u);
});
(0, node_test_1.default)('a line is asked only where a silent one would go nowhere', () => {
    const two = [offer('6000'), offer('6050'), offer('6900', 'other_expense')];
    strict_1.default.deepEqual((0, said_account_js_1.accountsAsked)(two, role('expense')).map(({ code }) => code), ['6000', '6050']);
    strict_1.default.deepEqual((0, said_account_js_1.accountsAsked)([offer('6000', 'expense', true), offer('6050')], role('expense')), []);
    strict_1.default.deepEqual((0, said_account_js_1.accountsAsked)(two, role('revenue')), []);
    strict_1.default.equal((0, said_account_js_1.lineAccountAsked)(two.slice(0, 2)), 'Choose the account. This line can go to 6000 Name 6000, 6050 Name 6050.');
    strict_1.default.equal((0, said_account_js_1.lineAccountsMissing)(['line 2', 'line 4'], two.slice(0, 2)), 'Line 2, line 4 say no account, and this company has more than one of the kind “Expense”: 6000 Name 6000, 6050 Name 6050. Choose one in “Account number” on each of them; until then it is not issued.');
});
(0, node_test_1.default)('every refusal of the database has its words, and nothing else does', () => {
    const line = '0b6c8f0e-5a1d-4a53-9d0c-3f2a1b4c5d6e';
    const say = (why, code = '6050') => (0, said_account_js_1.lineAccountSentence)(`openItemPost.lineAccount${why}: ${line} ${role('expense')} ${code}`, 'line 3');
    strict_1.default.match(say('Unknown'), /^Line 3 says account 6050, and this company/u);
    strict_1.default.match(say('Retired'), /switched off/u);
    strict_1.default.match(say('Kind'), /not of the kind “Expense”/u);
    strict_1.default.match(say('Reserved'), /another company/u);
    strict_1.default.ok(say('Unknown', '9'.repeat(500)).length < 300);
    strict_1.default.match((0, said_account_js_1.lineAccountSentence)('recognition.accountRetired: 6050 Rent'), /account 6050 Rent, as its line said/u);
    strict_1.default.match((0, said_account_js_1.lineAccountSentence)('recognition.creditAccount: 4010 Hire'), /go to account 4010 Hire/u);
    strict_1.default.match((0, said_account_js_1.lineAccountSentence)('recognition.creditAccounts: apart'), /without naming this invoice.* Or void the invoice/u);
    strict_1.default.match((0, said_account_js_1.lineAccountSentence)('recognition.creditAccounts: again'), /takes back\. Void the invoice and issue it again/u);
    strict_1.default.equal((0, said_account_js_1.lineAccountSentence)('ledger.accountInactive'), undefined);
});
