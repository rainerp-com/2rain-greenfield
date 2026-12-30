"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const page_look_js_1 = require("../../apps/web/src/page-look.js");
const customize_page_look_js_1 = require("../../apps/web/src/customize-page-look.js");
const surface_presentation_js_1 = require("../../packages/canonical-model/src/surface-presentation.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const presentation_revision_js_1 = require("../../packages/customization/src/presentation-revision.js");
const bill_price_design_js_1 = require("../helpers/bill-price-design.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
/** A company's own sales orders, with a day and a word of its own. */
const definition = (0, index_js_1.normalizeApplicationPackage)(['Promised day', 'Remark'].reduce((made, label) => (0, part_for_record_designs_js_1.changed)(made, {
    kind: 'addField',
    entity: bill_price_design_js_1.JOBS,
    field: { label, type: label === 'Remark' ? 'text' : 'date' },
}), (0, bill_price_design_js_1.billPriceDesign)()));
const targets = (0, presentation_revision_js_1.presentationTargets)(definition);
const pageOf = (label) => targets.find((one) => one.page && one.label === label);
const order = pageOf('Sales orders detail');
const parts = order.page;
const button = (label, on = order) => on.page.buttons.find((one) => one.label === label).id;
const pay = button('Bill lines');
const lines = parts.tables[0];
const draft = (input) => (0, presentation_revision_js_1.presentationMember)(targets, {
    kind: 'addPresentationRevision',
    surface: order.surfaceId,
    ...input,
});
const v6 = { schemaVersion: 'v6' };
const value = (fieldId) => ({ ...v6, kind: 'field', fieldId, select: 'value' });
/** “… is empty”, in the one language of conditions. */
const empty = (fieldId) => ({
    ...v6,
    kind: 'not',
    term: { ...v6, kind: 'required', operand: value(fieldId) },
});
const values = (fields, archived = false) => ({ recordId: 'r1', archived, values: fields });
/** A drafted member without one of its keys. */
const bare = (made, key = 'kind') => Object.fromEntries(Object.entries(made).filter(([k]) => k !== key));
/** The page with a look on it, as a release compiles it. */
function shown(input) {
    const revision = bare(draft(input));
    const surface = definition.surfaces.find((one) => one.surfaceId === order.surfaceId);
    return {
        ...surface,
        presentation: (0, surface_presentation_js_1.compilePresentation)(definition, { ...surface, presentation: revision }, 'authoring'),
        fieldIds: parts.fields.map((one) => one.id),
        layouts: undefined,
        composition: undefined,
    };
}
const plain = (label) => `<button class="x">${label}</button>`;
(0, node_test_1.default)('several buttons stand under one name, each with its own look, in the order the company gave', () => {
    const look = (0, page_look_js_1.pageLook)(shown({
        menus: [{ name: 'Money', icon: 'invoice', purpose: 'main' }],
        buttons: [
            { button: pay, at: 'menu', menu: 'Money', icon: 'check' },
            {
                button: button('Cancel'),
                at: 'menu',
                menu: 'money',
                purpose: 'danger',
            },
            { button: button('Close'), at: 'menu' },
        ],
    }), values({}));
    look.startBar();
    for (const label of ['Close', 'Cancel', 'Bill lines'])
        strict_1.default.equal(look.offer(button(label), plain(label)), '');
    strict_1.default.match(look.front, /<summary data-purpose="main">.*Money.*Bill lines.*data-purpose="danger">Cancel/su);
    strict_1.default.equal(look.front.match(/<details/gu)?.length, 1);
    strict_1.default.doesNotMatch(look.front, /Close/u);
    strict_1.default.match(look.menu, /Close/u);
});
(0, node_test_1.default)('an empty drop-down is not drawn, and one put on a part the page does not show falls back to the bar', () => {
    const field = parts.fields[0].id;
    const surface = shown({
        menus: [{ name: 'Money', at: 'field', beside: field }],
        buttons: [{ button: pay, at: 'menu', menu: 'Money' }],
    });
    const drawn = (0, page_look_js_1.pageLook)(surface, values({}));
    drawn.startBar();
    strict_1.default.equal(drawn.front + drawn.beside('field', field), '');
    drawn.offer(pay, plain('Bill lines'));
    strict_1.default.match(drawn.beside('field', field), /Bill lines/u);
    const without = (0, page_look_js_1.pageLook)({ ...surface, fieldIds: [] }, values({}));
    without.startBar();
    without.offer(pay, plain('Bill lines'));
    strict_1.default.match(without.front, /Money.*Bill lines/su);
});
(0, node_test_1.default)('a field opens the pop-up behind it, and a value that is pressed already keeps its own press', () => {
    const field = parts.fields[1].id;
    const look = (0, page_look_js_1.pageLook)(shown({
        buttons: [{ button: pay, at: 'field', beside: field, opens: true }],
    }), values({}));
    look.startBar();
    strict_1.default.equal(look.offer(pay, plain('Bill lines')), '');
    strict_1.default.match(look.fieldValue(field, '120.00'), /<button class="x"><span class="field-opens__value">120\.00<\/span><span class="field-opens__does">Bill lines<\/span><\/button>/u);
    strict_1.default.match(look.fieldValue(field, '<a href="/x">Acme</a>'), /^<a href="\/x">Acme<\/a><div class="placed-buttons"><button/u);
    strict_1.default.equal(look.fieldValue(parts.fields[0].id, 'SO-1'), 'SO-1');
});
(0, node_test_1.default)('a row shows two buttons and folds the others, unless the company says which', () => {
    const names = ['Bill lines', 'Close', 'Cancel'];
    const buttons = (as) => names.map((label) => ({
        buttonId: button(label),
        label,
        ...(as && { as }),
        refusedBy: () => false,
    }));
    const page = shown({ buttons: [{ button: pay, at: 'rows' }] });
    const draw = (of, archived = false) => (0, page_look_js_1.rowButtonsHtml)(page, values({}, archived), of, '/r', null, 'SO-1');
    const folded = draw(buttons());
    const [before, after] = folded.split('<details');
    strict_1.default.equal(before.match(/<form/gu)?.length, 2);
    strict_1.default.match(after, /aria-label="More for SO-1".*Cancel/su);
    strict_1.default.doesNotMatch(draw(buttons('button')), /<details/u);
    strict_1.default.match(draw(buttons('menu')), /^<details/u);
    // A long name waits in the menu, and a short one after it still shows.
    const long = draw(buttons().map((one, at) => at === 0 ? { ...one, label: 'Counter sale: take payment' } : one));
    strict_1.default.match(long.split('<details')[1], /Counter sale: take payment/u);
    strict_1.default.equal(long.split('<details')[0].match(/<form/gu)?.length, 2);
    strict_1.default.equal(draw(buttons(), true), '');
    strict_1.default.equal(draw(buttons().map((one) => ({ ...one, refusedBy: () => true }))), '');
});
(0, node_test_1.default)('a company’s button that starts an engine’s act shares the row with the page’s own, its look and its “…”', () => {
    const act = (label) => ({
        actionId: button(label),
        label,
        html: `<form method="post">${plain(label)}</form>`,
    });
    const page = shown({
        buttons: [{ button: button('Cancel'), purpose: 'danger' }],
    });
    const drawn = (0, page_look_js_1.rowButtonsHtml)(page, values({}), [
        {
            buttonId: pay,
            label: 'Bill lines',
            refusedBy: () => false,
        },
    ], '/r', null, 'SO-1', [act('Close'), act('Cancel')]);
    const [before, after] = drawn.split('<details');
    strict_1.default.match(before, /Bill lines[^]*Close/u);
    strict_1.default.match(after, /More for SO-1[^]*data-purpose="danger">Cancel/u);
    strict_1.default.equal(drawn.match(/<details/gu)?.length, 1);
});
(0, node_test_1.default)('a greyed-out button says why, a hidden one is not drawn, and a coloured one says its word', () => {
    const field = order.operands.find((one) => one.type.kind === 'text');
    const rule = (extra) => ({
        target: 'button',
        part: pay,
        when: empty(field.fieldId),
        ...extra,
    });
    const dressed = (input, held) => (0, page_look_js_1.pageLook)(shown(input), values(held)).dress(pay, plain('Bill lines'));
    const blank = { [field.fieldId]: null };
    const filled = { [field.fieldId]: 'x' };
    const off = { rules: [rule({ effect: 'disable', reason: 'Not yet' })] };
    strict_1.default.match(dressed(off, blank), /<button type="button" disabled>Bill lines<\/button><small class="button-off__why">Not yet/u);
    strict_1.default.equal(dressed(off, filled), plain('Bill lines'));
    const gone = { rules: [rule({ effect: 'hide', reason: 'Later' })] };
    strict_1.default.equal(dressed(gone, blank), '');
    strict_1.default.equal(dressed(gone, filled), plain('Bill lines'));
    const red = { tones: [rule({ tone: 'blocked', reason: 'Overdue' })] };
    strict_1.default.match(dressed(red, blank), /data-part-tone="blocked".*Overdue/su);
    strict_1.default.equal((0, page_look_js_1.dressButton)('no button here', undefined, undefined, 'why'), 'no button here');
});
(0, node_test_1.default)('what cannot stand is refused in plain words', () => {
    const refused = (input, words) => strict_1.default.throws(() => shown(input), words);
    refused({ buttons: [{ button: pay, at: 'menu', menu: 'Money' }] }, /no drop-down named Money/u);
    refused({ menus: [{ name: 'Money' }] }, /at least one button in Money/u);
    refused({
        buttons: [
            { button: pay, purpose: 'main' },
            { button: button('Close'), purpose: 'main' },
        ],
    }, /main/u);
    const beside = parts.fields[0].id;
    refused({ buttons: [{ button: 'edit', at: 'field', beside, opens: true }] }, /opens a pop-up/u);
    refused({
        buttons: [
            { button: pay, at: 'field', beside, opens: true },
            {
                button: button('Take order lines from stock'),
                at: 'field',
                beside,
                opens: true,
            },
        ],
    }, /One field opens one/u);
    const slips = parts.tables.find((one) => one.columns.some((c) => c.names));
    const naming = slips.columns.find((one) => one.names).id;
    refused({ lineTables: [{ table: slips.id, hidden: [naming] }] }, /./u);
});
(0, node_test_1.default)('a drop-down leaves with its last button, and the rules stay when only sizes are drafted', () => {
    const field = order.operands.find((one) => one.type.kind === 'text');
    const first = draft({
        menus: [{ name: 'Money' }],
        buttons: [{ button: pay, at: 'menu', menu: 'Money' }],
        rules: [
            {
                effect: 'hide',
                target: 'button',
                part: pay,
                when: empty(field.fieldId),
                reason: 'Later',
            },
        ],
    });
    const standing = targets.map((one) => one === order
        ? { ...one, current: bare(first), revisionId: first.revisionId }
        : one);
    const next = (0, presentation_revision_js_1.presentationMember)(standing, {
        kind: 'addPresentationRevision',
        surface: order.surfaceId,
        replaceSizing: true,
        buttons: [{ button: pay }],
    });
    strict_1.default.equal(next.menus, undefined);
    strict_1.default.equal(next.buttons, undefined);
    strict_1.default.equal(next.states?.length, 1);
    strict_1.default.equal(next.predecessor, first.revisionId);
});
(0, node_test_1.default)('a page puts its field names beside or above, whatever the application does', () => {
    strict_1.default.equal((0, page_look_js_1.labelsMark)(shown({ labels: 'beside' })), ' data-labels="beside"');
    strict_1.default.equal((0, page_look_js_1.labelsMark)(shown({ labels: 'above' })), ' data-labels="above"');
    strict_1.default.equal((0, page_look_js_1.labelsMark)(shown({ labels: 'standard' })), '');
    strict_1.default.equal((0, page_look_js_1.labelsMark)(undefined), '');
    // It stays when something else of the page changes, until it is taken away.
    const now = draft({ labels: 'beside' });
    const on = (input) => (0, presentation_revision_js_1.presentationMember)(targets.map((one) => one.surfaceId === order.surfaceId
        ? { ...one, current: bare(now), revisionId: now.revisionId }
        : one), { kind: 'addPresentationRevision', surface: order.surfaceId, ...input });
    const width = { fields: [{ fieldId: parts.fields[0].id, width: 'half' }] };
    strict_1.default.equal(on(width).labels, 'beside');
    strict_1.default.equal('labels' in on({ labels: 'standard' }), false);
    const list = targets.find((one) => !one.page);
    strict_1.default.throws(() => (0, presentation_revision_js_1.presentationMember)(targets, {
        kind: 'addPresentationRevision',
        surface: list.surfaceId,
        labels: 'beside',
    }), /of a record page/u);
    const html = (0, customize_page_look_js_1.lookEditor)(order);
    strict_1.default.match(html, /Where each field’s name stands/u);
    strict_1.default.match(html, /<option value="standard" selected>As the application/u);
});
// Both forms stand on one page of Customize: "Arrange a form or record page"
// has the button "Choose page", and two buttons of one name tell nobody apart.
(0, node_test_1.default)('SCREENS-JOIN-1: the choice of a page for its looks has a button of its own name', () => {
    const html = (0, customize_page_look_js_1.lookPicker)(targets);
    strict_1.default.match(html, /<button class="primary-action">Choose its looks</u);
    strict_1.default.doesNotMatch(html, /Choose page/u);
});
(0, node_test_1.default)('the Customize form drafts what the assistant would, and refuses a page that changed', () => {
    const at = (of, id) => String(of.findIndex((one) => one.id === id));
    const n = at(parts.buttons, pay);
    const form = {
        looks: order.surfaceId,
        look: 'page',
        source: (0, index_js_1.canonicalizeAndHash)(order).contentHash,
        field0: 'half',
        labels: 'beside',
        menu0: 'Money',
        menuicon0: 'invoice',
        [`place${n}`]: 'm0',
        [`form${n}`]: 'yes',
        hide0_0: 'yes',
    };
    const made = (0, customize_page_look_js_1.lookSubmission)(targets, form);
    const asked = draft({
        labels: 'beside',
        fields: [{ fieldId: parts.fields[0].id, width: 'half' }],
        menus: [{ name: 'Money', icon: 'invoice' }],
        buttons: [{ button: pay, at: 'menu', menu: 'Money', onForm: true }],
        lineTables: [{ table: lines.id, hidden: [lines.columns[0].id] }],
    });
    const same = (made) => bare(made, 'revisionId');
    strict_1.default.deepEqual(same(made), same(asked));
    strict_1.default.throws(() => (0, customize_page_look_js_1.lookSubmission)(targets, { ...form, source: 'old' }), /page changed/u);
    strict_1.default.throws(() => (0, customize_page_look_js_1.lookSubmission)(targets, { ...form, menu0: '' }), /Give drop-down 1 a name/u);
    const html = (0, customize_page_look_js_1.lookEditor)(order);
    strict_1.default.match(html, /On every row, in its “…” menu/u);
    strict_1.default.match(html, /Press [^<]+ to open it/u);
});
(0, node_test_1.default)('a rule is said in the rows every condition is said in, and never tells a value that is kept back', () => {
    const status = order.operands.find((one) => one.options?.length);
    const [first] = status.options;
    const n = String(parts.buttons.findIndex((one) => one.id === pay));
    const form = {
        looks: order.surfaceId,
        look: 'rule',
        of: '',
        source: (0, index_js_1.canonicalizeAndHash)(order).contentHash,
        part: `button:${n}`,
        effect: 'hide',
        reason: 'Later',
        view_values: JSON.stringify((0, surface_presentation_js_1.lookValues)(order.operands)),
        view_test_1_of: status.fieldId,
        view_test_1_is: 'isNot',
        view_test_1_a: first.label,
        view_match: 'all',
    };
    const made = (0, customize_page_look_js_1.lookSubmission)(targets, form);
    const literal = (word) => ({
        ...v6,
        kind: 'comparison',
        operator: 'notEqual',
        left: value(status.fieldId),
        right: { ...v6, kind: 'literal', scalar: { kind: 'text', value: word } },
    });
    strict_1.default.deepEqual(made.states[0].when, literal(first.id));
    const rule = {
        effect: 'hide',
        target: 'button',
        part: pay,
        when: literal(first.label),
        reason: 'Later',
    };
    strict_1.default.deepEqual(bare(made, 'revisionId'), bare(draft({ rules: [rule] }), 'revisionId'));
    strict_1.default.throws(() => (0, customize_page_look_js_1.lookSubmission)(targets, { ...form, view_test_1_a: 'Nowhere' }), /Choose one of/u);
    strict_1.default.throws(() => (0, customize_page_look_js_1.lookSubmission)(targets, { ...form, part: 'line:0' }), /this rule is about/u);
    const day = order.operands.find((one) => one.type.kind === 'date');
    strict_1.default.throws(() => draft({
        rules: [
            {
                ...rule,
                when: {
                    ...v6,
                    kind: 'comparison',
                    operator: 'lessThan',
                    left: value(day.fieldId),
                    right: { ...v6, kind: 'today', of: 'day', add: 0 },
                },
            },
        ],
    }), /cannot go by today/u);
    // “Is empty” on a value kept back from this person hides nothing and says
    // nothing: a button that is gone would tell that there is no value.
    const text = order.operands.find((one) => one.type.kind === 'text');
    const surface = shown({ rules: [{ ...rule, when: empty(text.fieldId) }] });
    const drawn = (held) => (0, page_look_js_1.pageLook)(surface, values(held)).dress(pay, plain('Bill lines'));
    strict_1.default.equal(drawn({ [text.fieldId]: null }), '');
    strict_1.default.equal(drawn({}), plain('Bill lines'));
});
