"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * INVOICE-WORDS-1 without PostgreSQL: which fields of an invoice line are only
 * words, how the words are made and cut, what the Customize forms and the AI
 * drafter offer and draft, what the approver reads, and how words are added
 * to a button that is already live. Orders and products are test words only.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const supplied_line_words_js_1 = require("../../packages/postgres-provider/src/supplied-line-words.js");
const change_title_js_1 = require("../../packages/postgres-provider/src/change-title.js");
const change_member_js_1 = require("../../packages/customization/src/change-member.js");
const plain_refusals_js_1 = require("../../apps/web/src/plain-refusals.js");
const invoice_words_fixture_js_1 = require("../helpers/invoice-words-fixture.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const priced_supply_fixture_js_1 = require("../helpers/priced-supply-fixture.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const ITEM = (0, invoice_words_fixture_js_1.field)('invoice_lines_item');
const suggested = {
    into: ITEM,
    own: (0, invoice_words_fixture_js_1.field)('order_lines_description'),
    link: {
        relation: (0, invoice_words_fixture_js_1.relation)('order_lines_product'),
        name: (0, invoice_words_fixture_js_1.field)('product_name'),
        code: (0, invoice_words_fixture_js_1.field)('product_code'),
    },
};
/** The payloads of one compiled release, by kind. */
function payloads(application) {
    const { artifacts } = application
        .application;
    const found = {};
    for (const artifact of artifacts)
        for (const [key, value] of Object.entries(artifact))
            if (/base64/iu.test(key) && typeof value === 'string')
                try {
                    const payload = JSON.parse(Buffer.from(value, 'base64').toString('utf8'));
                    if (payload.kind)
                        found[payload.kind] = payload;
                }
                catch {
                    // Not a JSON payload.
                }
    return {
        operation: found.operationCatalogPayload,
        query: found.queryCatalogPayload,
        surface: found.surfaceManifestPayload,
        formulaRule: found.formulaRulePayload,
    };
}
(0, node_test_1.default)('only a text nothing reads is words; the release decides, never a name', () => {
    const release = payloads((0, invoice_words_fixture_js_1.invoiceWordsApplication)());
    strict_1.default.ok(release.operation && release.query && release.surface);
    const texts = [ITEM, (0, invoice_words_fixture_js_1.field)('invoice_number'), (0, invoice_words_fixture_js_1.field)('invoice_currency')];
    strict_1.default.deepEqual([...(0, index_js_1.wordFieldIds)(release, texts)], [ITEM], 'the number and the currency of an invoice are not words');
    // The same field, read by a rule, a tax code, a formula or a later engine.
    const reads = [
        ['formulaRule', { rules: [{ watchedFields: { [ITEM]: 'text' } }] }],
        ['operation', { operations: [{ openItem: { tax: { code: ITEM } } }] }],
        ['operation', { operations: [{ text: `lower(${ITEM}) = 'a'` }] }],
        ['query', { queries: [{ rollups: [{ predicate: { fieldId: ITEM } }] }] }],
        ['surface', { somethingNew: [{ fieldId: ITEM }] }],
        [
            'surface',
            {
                documentGenerations: [{ target: { lines: { copy: { from: ITEM } } } }],
            },
        ],
    ];
    for (const [family, payload] of reads)
        strict_1.default.deepEqual([...(0, index_js_1.wordFieldIds)({ ...release, [family]: payload }, [ITEM])], [], `${family} ${JSON.stringify(payload)}`);
    // A longer ID that starts alike is another field.
    strict_1.default.deepEqual([
        ...(0, index_js_1.wordFieldIds)({ ...release, formulaRule: { rules: [{ fieldId: `${ITEM}_code` }] } }, [ITEM]),
    ], [ITEM]);
});
(0, node_test_1.default)('in a whole business the text of an invoice line stays words; a unit does not', () => {
    // Orders, repairs, rentals billed by a rate plan, clocked time, stock slips
    // and credit notes, all made by the Customize forms.
    const { authored } = (0, three_in_one_setup_js_1.composeThreeInOne)();
    const release = payloads((0, line_totals_fixture_js_1.rentalApplication)(authored, (0, index_js_2.customPermissionBindings)(authored)));
    const words = [
        'customer_invoices_lines_item',
        'credit_notes_lines_item',
        'supplier_bills_lines_description',
    ].map(invoice_words_fixture_js_1.field);
    const claims = [
        'purchase_orders_lines_unit',
        'goods_receipts_lines_unit',
        'sales_orders_lines_stock_slip_lines_unit',
    ].map(invoice_words_fixture_js_1.field);
    strict_1.default.deepEqual([...(0, index_js_1.wordFieldIds)(release, [...words, ...claims])].sort(), [...words].sort());
    // What a customer's link shows is still only words.
    const shown = { customerLinks: [{ purpose: { disclosedFieldIds: words } }] };
    strict_1.default.equal((0, index_js_1.wordFieldIds)({ operation: shown, query: shown, surface: shown }, words)
        .size, 3);
});
(0, node_test_1.default)('the words are the line’s own, else the name with its code, cut at a word', () => {
    strict_1.default.equal((0, index_js_1.lineWords)({ own: ' Fit  the hose ', name: 'Hose' }, 80), 'Fit the hose');
    strict_1.default.equal((0, index_js_1.lineWords)({ own: ' ', name: 'Hose', code: 'H-1' }, 80), 'Hose (H-1)');
    strict_1.default.equal((0, index_js_1.lineWords)({ name: 'H-1', code: 'H-1' }, 80), 'H-1');
    strict_1.default.equal((0, index_js_1.lineWords)({ code: 'H-1' }, 80), 'H-1');
    strict_1.default.equal((0, index_js_1.lineWords)({}, 80), null);
    strict_1.default.equal((0, index_js_1.cutAtWord)('one two three', 13), 'one two three');
    strict_1.default.equal((0, index_js_1.cutAtWord)('one two three four', 13), 'one two...');
    strict_1.default.equal((0, index_js_1.cutAtWord)('x'.repeat(30), 10), 'xxxxxxx...');
    strict_1.default.equal([...(0, index_js_1.cutAtWord)('😀'.repeat(30), 10)].length, 10);
    strict_1.default.equal((0, index_js_1.lineWords)({ own: 'word '.repeat(300) }, 4000).length <= 400, true);
});
(0, node_test_1.default)('a text a button copies is what it bills; a text nothing copies stays free', () => {
    const release = payloads((0, invoice_words_fixture_js_1.invoiceWordsApplication)());
    const [serial, remark] = ['serial', 'remark'].map((name) => (0, invoice_words_fixture_js_1.field)(`invoice_lines_${name}`));
    strict_1.default.deepEqual([...(0, index_js_1.wordFieldIds)(release, [ITEM, serial, remark])], [ITEM, remark]);
    strict_1.default.deepEqual([...(0, index_js_1.copiedLineFieldIds)(release.surface)], [serial]);
});
(0, node_test_1.default)('a new draft is named only in the field that names an invoice, and the approver reads which', () => {
    const PO = (0, invoice_words_fixture_js_1.field)('invoice_customer_po');
    const NAME = (0, invoice_words_fixture_js_1.field)('invoice_name');
    const def = (authored) => (0, index_js_1.normalizeApplicationPackage)(authored);
    const stored = (application) => payloads(application).surface.documentGenerations.find((g) => g.sourceEntityId === (0, invoice_words_fixture_js_1.entity)('order'))
        .target.draftNameFieldId;
    const read = (authored, from = (0, invoice_words_fixture_js_1.wordsAuthored)()) => (0, index_js_2.renderReleaseDiff)({
        diff: { changes: [] },
        from: def(from),
        to: def(authored),
        storage: [],
    }).text;
    const compiled = (authored) => (0, line_totals_fixture_js_1.rentalApplication)(authored, (0, index_js_2.customPermissionBindings)(authored));
    // A reminder reads the name: it stays the name, and the order number that
    // the customer gave is never filled in its place.
    const plain = (0, invoice_words_fixture_js_1.wordsAuthored)([(0, invoice_words_fixture_js_1.billButton)('order').member, (0, invoice_words_fixture_js_1.reminderButton)()]);
    strict_1.default.equal(stored(compiled(plain)), NAME);
    strict_1.default.match(read(plain), /A new draft is named in “Name” by its customer, its amount and the day; a person may type another name\./u);
    // A button that fills the name itself: no name, and never the next text.
    const raise = {
        kind: 'declareDocumentGeneration',
        schemaVersion: 'v6',
        label: 'Raise invoice',
        source: (0, invoice_words_fixture_js_1.entity)('old_order'),
        target: {
            kind: 'create',
            entity: (0, invoice_words_fixture_js_1.entity)('invoice'),
            header: [
                { from: (0, invoice_words_fixture_js_1.field)('old_order_name'), to: NAME },
                { from: (0, invoice_words_fixture_js_1.field)('old_order_currency'), to: (0, invoice_words_fixture_js_1.field)('invoice_currency') },
                { from: (0, invoice_words_fixture_js_1.relation)('old_order_client'), to: (0, invoice_words_fixture_js_1.relation)('invoice_client') },
            ],
            repeat: 'eachPress',
            backLink: (0, invoice_words_fixture_js_1.relation)('invoice_old_order'),
        },
    };
    const link = {
        kind: 'addLink',
        entity: (0, invoice_words_fixture_js_1.entity)('invoice'),
        label: 'Old order',
        target: (0, invoice_words_fixture_js_1.entity)('old_order'),
    };
    const before = (0, invoice_words_fixture_js_1.wordsAuthored)([(0, invoice_words_fixture_js_1.billButton)('order').member, link]);
    const filled = (0, priced_supply_fixture_js_1.applyTo)(before, [raise]);
    strict_1.default.ok(filled.status === 'applied', JSON.stringify(filled).slice(0, 300));
    strict_1.default.equal(stored(compiled(filled.authored)), undefined);
    // The change that ends the name says so, on the button it is not about.
    strict_1.default.match(read(filled.authored, before), /“Bill lines”: A new draft gets no name, because the button “Raise invoice” already fills “Name”\./u);
    // A type that is called by its number, or by nothing a person types.
    const numbered = structuredClone(plain);
    const keys = numbered.queries.find((q) => q.queryId === (0, invoice_words_fixture_js_1.id)('query', 'custom_invoice_resolve')).resolveMatchKeys;
    keys[0].field.targetId = (0, invoice_words_fixture_js_1.field)('invoice_number');
    strict_1.default.deepEqual((0, index_js_1.draftNameField)(def(numbered), (0, invoice_words_fixture_js_1.entity)('invoice')), {
        why: 'unnamed',
    });
    strict_1.default.equal((0, index_js_1.draftNameSentence)({ why: 'unnamed' }, 'Invoice'), 'A new draft gets no name, because “Invoice” is not called by a text a person types.');
    strict_1.default.notEqual(stored(compiled(plain)), PO);
    // Two invoices of one customer, amount and day may not share the name.
    const alone = structuredClone(plain);
    alone.fields.find((f) => f.fieldId === NAME).businessKey = 'company';
    const unique = (0, index_js_1.draftNameField)(alone, (0, invoice_words_fixture_js_1.entity)('invoice'));
    strict_1.default.deepEqual(unique, { why: 'unique', label: 'Name' });
    strict_1.default.equal((0, index_js_1.draftNameSentence)(unique, 'Invoice'), 'A new draft gets no name, because no two “Invoice” may have the same “Name”.');
    // Nobody chooses the field.
    const chosen = structuredClone(plain);
    chosen.documentGenerations.find((g) => g.target.kind === 'bill').target.draftNameFieldId = PO;
    strict_1.default.throws(() => compiled(chosen), /worked out from the design/u);
});
(0, node_test_1.default)('the form suggests the words, the owner may change them or choose none', () => {
    const lines = (words) => (0, invoice_words_fixture_js_1.billButton)('order', words).member.target.lines.words;
    strict_1.default.deepEqual(lines(), suggested);
    strict_1.default.equal(lines(null), undefined);
    const own = { into: ITEM, own: (0, invoice_words_fixture_js_1.field)('order_lines_description') };
    strict_1.default.deepEqual(lines(own), own);
    strict_1.default.throws(() => lines({ into: ITEM, own: (0, invoice_words_fixture_js_1.field)('order_lines_amount') }), /Choose the words on the invoice line from the listed fields, or none\./u);
    strict_1.default.equal((0, invoice_words_fixture_js_1.billButton)('order').words, 'Each line says what is billed in Item: its own Description, or, when that is blank, the name and code of its Product. A new draft is named in “Name” by its customer, its amount and the day; a person may type another name.');
});
(0, node_test_1.default)('the assistant drafts the same words, others, or none', () => {
    const targets = (0, index_js_2.customizationTargets)((0, index_js_1.normalizeApplicationPackage)((0, invoice_words_fixture_js_1.wordsAuthored)()));
    const target = targets.lineBilling.find((t) => t.source === (0, invoice_words_fixture_js_1.entity)('order'));
    const draft = (more) => (0, index_js_2.draftDocumentGenerationFromInput)(targets, {
        kind: 'declareDocumentGeneration',
        label: 'Bill lines',
        billMapping: (0, index_js_2.lineBillingKey)(target),
        ...more,
    }).target.lines.words;
    strict_1.default.deepEqual(draft({}), suggested);
    strict_1.default.equal(draft({ billWords: null }), undefined);
    strict_1.default.throws(() => draft({ billWords: { into: (0, invoice_words_fixture_js_1.field)('invoice_lines_amount'), own: ITEM } }));
});
(0, node_test_1.default)('a cost, an amount or a field filled another way is never words', () => {
    const member = (0, invoice_words_fixture_js_1.billButton)('order').member;
    const refusal = (words, copy) => {
        const result = (0, priced_supply_fixture_js_1.applyTo)((0, invoice_words_fixture_js_1.wordsAuthored)(), [
            {
                ...member,
                target: {
                    ...member.target,
                    lines: { ...member.target.lines, words, ...(copy ? { copy } : {}) },
                },
            },
        ]);
        return 'message' in result ? String(result.message) : result.status;
    };
    strict_1.default.equal(refusal({ into: (0, invoice_words_fixture_js_1.field)('invoice_lines_amount'), own: suggested.own }), 'Choose a text field of Lines for the words.');
    strict_1.default.equal(refusal({ into: ITEM, own: (0, invoice_words_fixture_js_1.field)('order_lines_amount') }), 'Choose a text field of Lines for the words.');
    strict_1.default.equal(refusal({ into: ITEM }), 'Choose what the words on Lines are taken from.');
    strict_1.default.equal(refusal({
        into: ITEM,
        link: { ...suggested.link, name: (0, invoice_words_fixture_js_1.field)('client_name') },
    }), 'Choose the name of what Lines links to for the words.');
    strict_1.default.equal(refusal({ into: ITEM, own: suggested.own }, [
        { from: suggested.own, to: ITEM },
    ]), 'Item is filled another way on the invoice; choose another text field for the words.');
});
(0, node_test_1.default)('a release with words takes its own reader rung; one without keeps its bytes', () => {
    const rung = `"minimumVersion":${String(index_js_1.DOCGEN_WORDS_SURFACE_READER)}`;
    const surface = (application) => JSON.stringify(application).includes(rung);
    strict_1.default.ok(surface((0, invoice_words_fixture_js_1.invoiceWordsApplication)()));
    const old = (0, index_js_1.documentGenerationsOf)((0, index_js_1.normalizeApplicationPackage)((0, invoice_words_fixture_js_1.wordsAuthored)([
        (0, invoice_words_fixture_js_1.billButton)('order').member,
        (0, invoice_words_fixture_js_1.billButton)('old_order', null).member,
    ]))).find((g) => g.sourceEntityId === (0, invoice_words_fixture_js_1.entity)('old_order'));
    const target = old.target;
    strict_1.default.ok(!('words' in target.lines));
    // The digest a drafted line was billed under does not move for it.
    strict_1.default.equal((0, index_js_1.billDeclarationDigest)(target), (0, index_js_1.billDeclarationDigest)({
        ...target,
        lines: { ...target.lines, words: undefined },
    }));
});
(0, node_test_1.default)('words are added to a live button by one change, and the approver reads it', () => {
    const live = (0, invoice_words_fixture_js_1.wordsAuthored)([(0, invoice_words_fixture_js_1.billButton)('old_order', null).member]);
    const targets = (0, index_js_2.customizationTargets)((0, index_js_1.normalizeApplicationPackage)(live));
    const [button] = targets.wordedButtons;
    strict_1.default.equal(button.now, null);
    const member = (0, index_js_2.draftDocumentGenerationFromInput)(targets, {
        kind: 'declareDocumentGeneration',
        label: 'Bill lines',
        buttonWords: { button: button.button, billed: button.billed },
    });
    strict_1.default.equal((0, change_member_js_1.changeMemberTitle)(member), 'Changes the words on the invoice lines of “Bill lines”');
    strict_1.default.equal((0, change_title_js_1.customizeChangeTitle)(member), 'Bill lines: words on the invoice line');
    const result = (0, priced_supply_fixture_js_1.applyTo)(live, [member]);
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result).slice(0, 300));
    const text = (0, index_js_2.renderReleaseDiff)({
        diff: { changes: [] },
        from: (0, index_js_1.normalizeApplicationPackage)(live),
        to: (0, index_js_1.normalizeApplicationPackage)(result.authored),
        storage: [],
    }).text;
    strict_1.default.match(text, /“Bill lines” on “Old order”: each line it drafts now carries words, saying in “Item” what is billed: its own “Description”, or, when that is blank, the “Name” and “Code” of its “Product”\. Amounts, accounts and who may use it do not change\./u);
    // Nothing else of the release moved: no right, no action, no page.
    const without = (authored) => {
        const copy = structuredClone(authored);
        for (const g of copy.documentGenerations)
            delete g.target.lines.words;
        return copy;
    };
    strict_1.default.deepEqual(without(result.authored), without(live));
    // And taken off again, by the same change.
    const [now] = (0, index_js_2.customizationTargets)((0, index_js_1.normalizeApplicationPackage)(result.authored)).wordedButtons;
    strict_1.default.deepEqual(now.now.into, ITEM);
    const off = (0, priced_supply_fixture_js_1.applyTo)(result.authored, [
        { ...member, target: { ...member.target, words: null } },
    ]);
    strict_1.default.ok(off.status === 'applied');
    strict_1.default.deepEqual(off.authored, live);
    // A button that is not there, or another type's, is refused.
    const wrong = (0, priced_supply_fixture_js_1.applyTo)(live, [
        { ...member, target: { ...member.target, button: (0, invoice_words_fixture_js_1.id)('operation', 'x') } },
    ]);
    strict_1.default.equal('message' in wrong && wrong.message, 'Choose a button that bills lines or collects records.');
});
(0, node_test_1.default)('the Customize pages offer, fill in, change and take off the words', async () => {
    const live = (0, invoice_words_fixture_js_1.wordsAuthored)([(0, invoice_words_fixture_js_1.billButton)('old_order', null).member]);
    const targets = (0, index_js_2.customizationTargets)((0, index_js_1.normalizeApplicationPackage)(live));
    const drafted = [];
    const service = {
        targets: () => Promise.resolve(targets),
        status: () => Promise.resolve({
            activeChain: [],
            activeFence: 1,
            upgrades: [],
            upgradeRefusal: null,
            activeReleaseId: 'r',
            patches: [],
            rollbackAvailable: false,
        }),
        draft: (input) => {
            drafted.push(index_js_2.CustomizationPatchSchema.parse(input));
            return Promise.resolve({
                status: 'drafted',
                canonicalDiffDigest: 'c'.repeat(64),
                patchId: '11111111-1111-4111-8111-111111111111',
                releaseId: 'r',
                releaseRoot: 'b'.repeat(64),
                renderedDigest: 'd'.repeat(64),
                renderedDiff: 'drafted',
                revisionId: 'v',
                reused: false,
            });
        },
    };
    const url = 'http://local/?customize';
    const post = (more) => (0, customize_screen_js_1.renderCustomizeScreen)(service, url, {
        action: 'draft',
        kind: 'declareDocumentGeneration',
        ...more,
    });
    const words = () => drafted.at(-1).target.lines
        ?.words ?? drafted.at(-1).target.words;
    const overview = await (0, customize_screen_js_1.renderCustomizeScreen)(service, url, null);
    strict_1.default.match(overview.html, /Words on the invoice line/u);
    strict_1.default.match(overview.html, /a button you already have/u);
    const mapping = (0, index_js_2.lineBillingTargets)(live).find((t) => t.source === (0, invoice_words_fixture_js_1.entity)('order'));
    const bill = { billMapping: (0, index_js_2.lineBillingKey)(mapping), label: 'Bill lines' };
    const page = await post({ ...bill, billWords: 'suggested' });
    strict_1.default.deepEqual(words(), suggested);
    strict_1.default.match(page.html, /Each line says what is billed in Item/u);
    await post({ ...bill, billWords: 'none' });
    strict_1.default.equal(words(), undefined);
    // The fields, on a page of their own, filled in.
    const count = drafted.length;
    const choose = await post({ ...bill, billWords: 'choose' });
    strict_1.default.equal(drafted.length, count, 'nothing is drafted before the answer');
    strict_1.default.match(choose.html, new RegExp(`value="${ITEM}" selected`, 'u'));
    await post({
        ...bill,
        billWordsInto: ITEM,
        billWordsOwn: (0, invoice_words_fixture_js_1.field)('order_lines_description'),
        billWordsLink: '',
    });
    strict_1.default.deepEqual(words(), {
        into: ITEM,
        own: (0, invoice_words_fixture_js_1.field)('order_lines_description'),
    });
    // The live button.
    const wordsButton = (0, index_js_2.wordedButtonKey)(targets.wordedButtons[0]);
    const fields = await post({ wordsButton });
    strict_1.default.match(fields.html, /Preview change/u);
    await post({
        wordsButton,
        billWordsInto: ITEM,
        billWordsOwn: '',
        billWordsLink: JSON.stringify([
            (0, invoice_words_fixture_js_1.relation)('old_order_lines_product'),
            (0, invoice_words_fixture_js_1.field)('product_name'),
            (0, invoice_words_fixture_js_1.field)('product_code'),
        ]),
    });
    strict_1.default.deepEqual(words(), {
        into: ITEM,
        link: {
            relation: (0, invoice_words_fixture_js_1.relation)('old_order_lines_product'),
            name: (0, invoice_words_fixture_js_1.field)('product_name'),
            code: (0, invoice_words_fixture_js_1.field)('product_code'),
        },
    });
});
(0, node_test_1.default)('the page says the refusal of a changed line in words, by its key alone', () => {
    const refusal = (more) => (0, plain_refusals_js_1.plainRefusalSentence)(Object.assign(new Error('openItem.lineSourceChanged'), {
        code: 'SEMANTIC_OPERATION_INPUT_INVALID',
        ...more,
    }));
    strict_1.default.equal(refusal({ sentence: 'Say this.' }), 'Say this.');
    strict_1.default.equal(refusal({}), null);
    strict_1.default.equal((0, plain_refusals_js_1.plainRefusalSentence)(Object.assign(new Error('openItem.other'), {
        code: 'SEMANTIC_OPERATION_INPUT_INVALID',
        sentence: 'Not this.',
    })), null);
});
(0, node_test_1.default)('a press says apart what was drafted anew and what was only taken off', () => {
    const LINE = (0, invoice_words_fixture_js_1.entity)('invoice_lines');
    strict_1.default.deepEqual((0, supplied_line_words_js_1.droppedWordsNotes)({ anew: [], gone: [] }, LINE), []);
    strict_1.default.deepEqual((0, supplied_line_words_js_1.droppedWordsNotes)({ anew: ['Door'], gone: ['Lamp'] }, LINE), [
        {
            text: 'Words typed on the draft were not kept, because their lines were drafted anew from what is billed now: “Door”. Read the new words, and type yours again if they still fit.',
            plain: 'Words typed on the draft were not kept, because their lines were drafted anew from what is billed now. Read the new words, and type yours again if they still fit.',
            about: [LINE],
        },
        {
            text: 'Words typed on the draft went with the lines that were taken off it: “Lamp”.',
            plain: 'Words typed on the draft went with the lines that were taken off it.',
            about: [LINE],
        },
    ]);
});
