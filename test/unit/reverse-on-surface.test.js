"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const ledger_refusals_js_1 = require("../../apps/web/src/ledger-refusals.js");
const builder_js_1 = require("../../packages/domain/src/app/builder.js");
const editors = (value, found = []) => {
    if (Array.isArray(value))
        for (const v of value)
            editors(v, found);
    else if (value && typeof value === 'object') {
        const v = value;
        if (v.kind === 'draftDocumentEditor')
            found.push(v);
        for (const child of Object.values(value))
            editors(child, found);
    }
    return found;
};
(0, node_test_1.default)('the shipped Books journal draft does not offer Reverse on', () => {
    // The definition the release is generated from, and the shipped release.
    const shipped = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
    const journal = [(0, builder_js_1.composedApplicationDefinition)(), shipped].flatMap((app) => editors(app).filter((e) => e.headerLabel === 'Journal draft'));
    strict_1.default.ok(journal.length > 0, 'the Books journal draft editor is missing');
    for (const editor of journal)
        strict_1.default.deepEqual(editor.headerFields.map((f) => f.fieldId.split('.').pop()), [
            'bookkeeping_draft_kind',
            'bookkeeping_draft_currency',
            'bookkeeping_draft_date',
            'bookkeeping_draft_memo',
        ], 'the plain Books draft offers Reverse on, which its Post cannot honour');
});
(0, node_test_1.default)('ledger reverse-on refusals read as plain words', () => {
    for (const name of [
        'ledger.reverseOnNeedsReview',
        'ledger.reverseOnNotAfter',
    ]) {
        const sentence = (0, ledger_refusals_js_1.ledgerRefusalSentence)(new Error(name));
        strict_1.default.ok(sentence, `${name} has no plain-words sentence`);
        strict_1.default.doesNotMatch(sentence, /ledger\./u);
    }
    strict_1.default.equal((0, ledger_refusals_js_1.ledgerRefusalSentence)(new Error('ledger.notReady')), null);
    strict_1.default.equal((0, ledger_refusals_js_1.ledgerRefusalSentence)('ledger.reverseOnNotAfter'), null);
});
(0, node_test_1.default)('only a posting review with an ambiguous role receives account guidance', () => {
    const refusal = (message, code = 'P0001') => Object.assign(new Error(message), { code });
    const cash = 'ledger.ambiguousRole: northstar.ledger:role.cash';
    const message = (0, ledger_refusals_js_1.issueAccountGuidance)(refusal(cash));
    strict_1.default.ok(message?.includes('More than one active cash account'));
    strict_1.default.ok(message?.includes('Ask your bookkeeper'));
    const other = (0, ledger_refusals_js_1.issueAccountGuidance)(refusal('ledger.ambiguousRole: northstar.ledger:role.undeposited_funds'));
    strict_1.default.ok(other?.includes('More than one active account'));
    strict_1.default.ok(!other?.includes('undeposited_funds'));
    for (const error of [
        cash,
        new Error(cash),
        refusal(cash, '42501'),
        refusal('denied: ' + cash),
        refusal('ledger.unmappedRole: northstar.ledger:role.cash'),
        refusal('ledger.ambiguousRole: '),
        refusal(cash + ' extra detail'),
        refusal(cash + '\n'),
        refusal('openItem.unavailable'),
    ]) {
        strict_1.default.equal((0, ledger_refusals_js_1.issueAccountGuidance)(error), null);
    }
});
(0, node_test_1.default)('a missing unqualified posting account gives setup guidance without exposing the role', () => {
    const missing = 'ledger.unmappedRole: northstar.ledger:role.';
    const refusal = (message, code = 'P0001') => Object.assign(new Error(message), { code });
    // 0153 formats both the role and the qualifier. An empty qualifier leaves a space.
    const cash = missing + 'cash ';
    strict_1.default.match((0, ledger_refusals_js_1.issueAccountGuidance)(refusal(cash)) ?? '', /No cash account.*Ask your bookkeeper/u);
    const other = (0, ledger_refusals_js_1.issueAccountGuidance)(refusal(missing + 'undeposited_funds '));
    strict_1.default.ok(other?.includes('No account'));
    strict_1.default.doesNotMatch(other ?? '', /ledger|undeposited_funds/u);
    for (const error of [
        new Error(cash),
        refusal(cash, '42501'),
        refusal('denied: ' + cash),
        refusal(cash + 'qualifier'),
        refusal(cash + '\n'),
        refusal(missing + ' '),
    ])
        strict_1.default.equal((0, ledger_refusals_js_1.issueAccountGuidance)(error), null);
});
(0, node_test_1.default)('a posting account that is no longer active gives an actionable refusal', () => {
    const message = 'ledger.accountInactive';
    const guidance = (code, text = message) => (0, ledger_refusals_js_1.issueAccountGuidance)(Object.assign(new Error(text), { code }));
    strict_1.default.match(guidance('P0001') ?? '', /active account.*Ask your bookkeeper/u);
    strict_1.default.equal(guidance('42501'), null);
    strict_1.default.equal(guidance('P0001', message + ' extra'), null);
});
