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
/**
 * BOM-1: "Fill lines from a linked record" (`declareLineFill`), the Customize
 * member over the X29 line fill (design note BOM-PLANNING §3; design read
 * amendment 4).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const line_fill_js_1 = require("../../packages/canonical-model/src/line-fill.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const bom_fill_fixture_js_1 = require("../helpers/bom-fill-fixture.js");
const drafting_kind_choice_js_1 = require("../helpers/drafting-kind-choice.js");
const line_fill_fixture_js_1 = require("../helpers/line-fill-fixture.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const normalized = (authored) => (0, index_js_1.normalizeApplicationPackage)(authored);
(0, node_test_1.default)('a member-built fill is byte-identical to the same fill written by hand', () => {
    const member = (0, bom_fill_fixture_js_1.memberFixture)();
    const hand = (0, line_fill_fixture_js_1.fillFixture)();
    hand.authored.lineFills = [structuredClone(bom_fill_fixture_js_1.handWrittenFill)];
    const a = normalized(member.authored), b = normalized(hand.authored);
    strict_1.default.equal((0, index_js_1.canonicalize)(a.lineFills), (0, index_js_1.canonicalize)(b.lineFills), 'a member-built fill differs from the same fill written by hand');
    strict_1.default.equal((0, index_js_1.canonicalize)(a), (0, index_js_1.canonicalize)(b));
    strict_1.default.equal((0, index_js_1.canonicalize)((0, line_fill_js_1.lineFillOperations)(a)), (0, index_js_1.canonicalize)((0, line_fill_js_1.lineFillOperations)(b)));
    const release = (0, line_totals_fixture_js_1.compileRental)(member.authored, member.bindings);
    strict_1.default.ok(release.status === 'compiled', JSON.stringify(release.status === 'compiled' ? [] : release.diagnostics));
});
(0, node_test_1.default)('the fill ID is recorded once from the link and never authored', () => {
    const patch = (0, bom_fill_fixture_js_1.recorded)((0, bom_fill_fixture_js_1.fillMember)());
    strict_1.default.ok(patch.kind === 'declareLineFill');
    strict_1.default.deepEqual(patch.ids, { fillId: bom_fill_fixture_js_1.memberFillId });
    strict_1.default.deepEqual((0, bom_fill_fixture_js_1.recorded)(patch), patch, 'recording is idempotent');
    strict_1.default.equal(customization.authoredLineFillIdsProblem(patch), customization.LINE_FILL_IDS_ASSIGNED);
    strict_1.default.equal(customization.authoredLineFillIdsProblem(customization.CustomizationPatchSchema.parse((0, bom_fill_fixture_js_1.fillMember)())), null);
    const wrong = (0, bom_fill_fixture_js_1.applyWith)([
        (0, bom_fill_fixture_js_1.fillMember)({ ids: { fillId: (0, line_fill_fixture_js_1.id)('operation', 'sheet_fill_other') } }),
    ]);
    strict_1.default.ok(wrong.status === 'refused');
    strict_1.default.equal(wrong.message, customization.LINE_FILL_SENTENCES.catalog);
});
(0, node_test_1.default)('a chain without the member keeps no lineFills key', () => {
    const result = (0, bom_fill_fixture_js_1.applyWith)([]);
    strict_1.default.ok(result.status === 'applied');
    strict_1.default.equal('lineFills' in result.authored, false);
    strict_1.default.equal('lineFills' in normalized(result.authored), false);
});
(0, node_test_1.default)('apply refuses each wrong choice in a sentence', () => {
    const S = customization.LINE_FILL_SENTENCES;
    const cases = [
        [
            'first-party target',
            { recordType: 'northstar.app:entity.item' },
            S.recordType,
        ],
        [
            'lines as the target',
            { recordType: (0, line_fill_fixture_js_1.id)('entity', 'sheet_lines') },
            S.isLineTable,
        ],
        ['lines of another type', { lines: line_fill_fixture_js_1.fill.sourceLines }, S.lines],
        [
            'a line table as the link',
            { sourceLink: line_fill_fixture_js_1.fill.targetLines },
            S.sourceLink,
        ],
        [
            'source lines of the target',
            { sourceLines: line_fill_fixture_js_1.fill.targetLines },
            S.sourceLines,
        ],
        ['a text quantity', { quantity: (0, line_fill_fixture_js_1.field)('sheet_name') }, S.quantity],
        ['a text batch', { batch: (0, line_fill_fixture_js_1.field)('pattern_name') }, S.batch],
        [
            'a text field multiplied',
            {
                map: [
                    {
                        from: (0, line_fill_fixture_js_1.field)('pattern_lines_note'),
                        to: (0, line_fill_fixture_js_1.field)('sheet_lines_note'),
                        scaled: true,
                    },
                ],
            },
            S.map,
        ],
        [
            'a number copied into text',
            {
                map: [
                    {
                        from: (0, line_fill_fixture_js_1.field)('pattern_lines_amount'),
                        to: (0, line_fill_fixture_js_1.field)('sheet_lines_note'),
                        scaled: false,
                    },
                ],
            },
            S.map,
        ],
        [
            'one target field twice',
            {
                map: [
                    {
                        from: (0, line_fill_fixture_js_1.field)('pattern_lines_note'),
                        to: (0, line_fill_fixture_js_1.field)('sheet_lines_note'),
                        scaled: false,
                    },
                    {
                        from: (0, line_fill_fixture_js_1.field)('pattern_lines_note'),
                        to: (0, line_fill_fixture_js_1.field)('sheet_lines_note'),
                        scaled: false,
                    },
                ],
            },
            S.mapTwice,
        ],
        [
            'a state of another type',
            { states: [(0, line_fill_fixture_js_1.id)('state', 'pattern_draft')] },
            S.states,
        ],
    ];
    for (const [name, over, sentence] of cases) {
        const result = (0, bom_fill_fixture_js_1.applyWith)([(0, bom_fill_fixture_js_1.fillMember)(over)]);
        strict_1.default.ok(result.status === 'refused', name);
        strict_1.default.equal(result.code, 'CUSTOMIZE_LINE_FILL_INVALID', name);
        strict_1.default.equal(result.message, sentence, name);
    }
    const twice = (0, bom_fill_fixture_js_1.applyWith)([(0, bom_fill_fixture_js_1.fillMember)(), (0, bom_fill_fixture_js_1.fillMember)()]);
    strict_1.default.ok(twice.status === 'refused');
    strict_1.default.equal(twice.message, S.duplicate);
});
(0, node_test_1.default)('apply refuses a batch in another unit than the quantity', () => {
    const result = customization.applyCustomizationPatches(fillFixtureBase({ target: 'each', batch: 'dozen' }), [(0, bom_fill_fixture_js_1.recorded)((0, bom_fill_fixture_js_1.fillMember)())]);
    strict_1.default.ok(result.status === 'refused');
    strict_1.default.equal(result.message, customization.LINE_FILL_SENTENCES.unit);
});
function fillFixtureBase(units) {
    const { authored } = (0, line_fill_fixture_js_1.fillFixture)(false, units);
    delete authored.lineFills;
    return authored;
}
(0, node_test_1.default)('the preview says what the fill does in plain words', () => {
    const host = (0, bom_fill_fixture_js_1.applyWith)([]);
    strict_1.default.ok(host.status === 'applied');
    const from = normalized(host.authored);
    const to = normalized((0, bom_fill_fixture_js_1.memberFixture)().authored);
    const text = customization.renderReleaseDiff({
        diff: { changes: [] },
        from: from,
        to: to,
        storage: [],
    }).text;
    strict_1.default.match(text, /A Sheet in “Draft” with no filled lines can fill its lines from the lines of its Pattern\./u);
    strict_1.default.match(text, /“Amount” is multiplied by “Ordered” ÷ the Pattern’s “Batch”, exactly, rounded once\./u);
    strict_1.default.match(text, /changing the Pattern later does not change them\./u);
});
(0, node_test_1.default)('Customize offers the fill and the drafter turns a listed choice into the member', async () => {
    const host = (0, bom_fill_fixture_js_1.applyWith)([]);
    strict_1.default.ok(host.status === 'applied');
    const targets = customization.customizationTargets(host.authored);
    const offer = targets.lineFills?.find((o) => o.sourceLink === line_fill_fixture_js_1.fill.sourceLink);
    strict_1.default.ok(offer, JSON.stringify(targets.lineFills));
    strict_1.default.deepEqual(offer.pairs.map((p) => [p.from, p.id, p.number]), [
        [
            (0, line_fill_fixture_js_1.field)('pattern_lines_line_number'),
            (0, line_fill_fixture_js_1.field)('sheet_lines_line_number'),
            false,
        ],
        [(0, line_fill_fixture_js_1.field)('pattern_lines_note'), (0, line_fill_fixture_js_1.field)('sheet_lines_note'), false],
        [(0, line_fill_fixture_js_1.field)('pattern_lines_amount'), (0, line_fill_fixture_js_1.field)('sheet_lines_amount'), true],
    ].filter(([from]) => offer.pairs.some((p) => p.from === from)));
    strict_1.default.match(customization.draftingSystemPrompt(targets), /Line fill offers/u);
    const choice = {
        kind: 'declareLineFill',
        sourceLink: offer.sourceLink,
        targetLines: offer.lines,
        sourceLines: offer.sourceLines,
        quantity: line_fill_fixture_js_1.fill.scale.targetQuantityField,
        batch: line_fill_fixture_js_1.fill.scale.sourceBatchField,
        copy: line_fill_fixture_js_1.fill.map.map((p) => ({ to: p.to, multiply: p.scaled })),
        states: line_fill_fixture_js_1.fill.allowedStates,
    };
    const draft = (input) => customization.draftPatchFromRequest({
        modelId: 'scripted',
        next: async (request) => {
            if ((0, drafting_kind_choice_js_1.choosesKinds)(request))
                return (0, drafting_kind_choice_js_1.kindChoice)([{ kind: 'declareLineFill' }]);
            return {
                text: '',
                toolCalls: [
                    {
                        id: 'fill',
                        name: customization.DRAFT_CUSTOMIZATION_TOOL,
                        input,
                    },
                ],
            };
        },
    }, 'Fill the sheet lines from its pattern, multiplied by Ordered', targets, { definition: host.authored, maximumRepairs: 0 });
    const drafted = await draft(choice);
    strict_1.default.ok(drafted.status === 'parsed', JSON.stringify(drafted));
    strict_1.default.deepEqual(drafted.patch, customization.CustomizationPatchSchema.parse((0, bom_fill_fixture_js_1.fillMember)()));
    const scaledText = await draft({
        ...choice,
        copy: [{ to: (0, line_fill_fixture_js_1.field)('sheet_lines_note'), multiply: true }],
    });
    strict_1.default.notEqual(scaledText.status, 'parsed', 'a text field was multiplied');
});
(0, node_test_1.default)('the Customize screen asks for the fill and drafts the member with its preview', () => {
    const host = (0, bom_fill_fixture_js_1.applyWith)([]);
    strict_1.default.ok(host.status === 'applied');
    const offer = customization
        .customizationTargets(host.authored)
        .lineFills.find((o) => o.sourceLink === line_fill_fixture_js_1.fill.sourceLink);
    const html = (0, customize_screen_js_1.lineFillEditor)(offer);
    strict_1.default.match(html, /name="kind" value="declareLineFill"/u);
    strict_1.default.match(html, /How many to make/u);
    const form = {
        offer: offer.key,
        quantity: line_fill_fixture_js_1.fill.scale.targetQuantityField,
        batch: line_fill_fixture_js_1.fill.scale.sourceBatchField,
    };
    offer.pairs.forEach((p, i) => {
        const mapped = line_fill_fixture_js_1.fill.map.find((m) => m.to === p.id);
        form['pair' + String(i)] = !mapped
            ? 'skip'
            : mapped.scaled
                ? 'multiply'
                : 'copy';
    });
    offer.states.forEach((s, i) => {
        if (line_fill_fixture_js_1.fill.allowedStates.includes(s.id))
            form['state' + String(i)] = s.id;
    });
    const drafted = (0, customize_screen_js_1.lineFillSubmission)(offer, form);
    strict_1.default.ok(typeof drafted !== 'string', String(drafted));
    strict_1.default.equal((0, index_js_1.canonicalize)(drafted.member), (0, index_js_1.canonicalize)(customization.CustomizationPatchSchema.parse((0, bom_fill_fixture_js_1.fillMember)())));
    strict_1.default.match(drafted.sentences.join(' '), /fill its lines from the lines of its Pattern/u);
    strict_1.default.equal((0, customize_screen_js_1.lineFillSubmission)(offer, { ...form, quantity: (0, line_fill_fixture_js_1.field)('sheet_name') }), 'Choose a listed quantity and batch.');
});
/** The Customize screen's own defaults: first quantity, batch "One", Copy or Multiply as pre-selected, first state. */
function defaultForm(offer) {
    const html = (0, customize_screen_js_1.lineFillEditor)(offer);
    const form = {
        offer: offer.key,
        quantity: offer.quantities[0].id,
        batch: '',
        state0: offer.states[0].id,
    };
    offer.pairs.forEach((p, i) => {
        const select = new RegExp(`<select name="pair${String(i)}">(.*?)</select>`, 'u').exec(html)[1];
        form['pair' + String(i)] = /value="(\w+)" selected/u.exec(select)[1];
    });
    return form;
}
(0, node_test_1.default)('review 1: the line number is copied, never multiplied, and the form defaults say so', () => {
    const host = (0, bom_fill_fixture_js_1.applyWith)([]);
    strict_1.default.ok(host.status === 'applied');
    const offer = customization
        .customizationTargets(host.authored)
        .lineFills.find((o) => o.sourceLink === line_fill_fixture_js_1.fill.sourceLink);
    const lineNumber = offer.pairs.find((p) => p.id === (0, line_fill_fixture_js_1.field)('sheet_lines_line_number'));
    strict_1.default.equal(lineNumber?.number, false, 'a line number is offered as a number');
    strict_1.default.doesNotMatch(customization.draftingSystemPrompt(customization.customizationTargets(host.authored)), /sheet_lines_line_number "Line number" \(number\)/u);
    const drafted = (0, customize_screen_js_1.lineFillSubmission)(offer, defaultForm(offer));
    strict_1.default.ok(typeof drafted !== 'string', String(drafted));
    strict_1.default.ok(drafted.member.kind === 'declareLineFill');
    strict_1.default.deepEqual(drafted.member.map.map((p) => [p.to, p.scaled]), [
        [(0, line_fill_fixture_js_1.field)('sheet_lines_line_number'), false],
        [(0, line_fill_fixture_js_1.field)('sheet_lines_note'), false],
        [(0, line_fill_fixture_js_1.field)('sheet_lines_amount'), true],
    ], 'the default form multiplied the line number');
    const applied = (0, bom_fill_fixture_js_1.applyWith)([drafted.member]);
    strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied));
    const scaled = (0, bom_fill_fixture_js_1.applyWith)([
        (0, bom_fill_fixture_js_1.fillMember)({
            map: [
                {
                    from: (0, line_fill_fixture_js_1.field)('pattern_lines_line_number'),
                    to: (0, line_fill_fixture_js_1.field)('sheet_lines_line_number'),
                    scaled: true,
                },
            ],
        }),
    ]);
    strict_1.default.ok(scaled.status === 'refused');
    strict_1.default.equal(scaled.message, customization.LINE_FILL_SENTENCES.lineNumber);
});
const part = {
    kind: 'addRecordType',
    label: 'Part',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
};
const lineLinks = (labels) => Object.entries(labels).flatMap(([lines, names]) => names.map((label) => ({
    kind: 'addLink',
    entity: (0, line_fill_fixture_js_1.id)('entity', lines),
    label,
    target: (0, line_fill_fixture_js_1.id)('entity', 'part'),
})));
(0, node_test_1.default)('review 2: links pair by their own name, not by the record type they link', () => {
    const host = (0, bom_fill_fixture_js_1.applyWith)([], [
        part,
        ...lineLinks({
            pattern_lines: ['Item', 'Alternate'],
            sheet_lines: ['Item', 'Alternate', 'Substitute'],
        }),
    ]);
    strict_1.default.ok(host.status === 'applied', JSON.stringify(host));
    const offer = customization
        .customizationTargets(host.authored)
        .lineFills.find((o) => o.sourceLink === line_fill_fixture_js_1.fill.sourceLink);
    const links = offer.pairs
        .filter((p) => p.id.includes(':relation.'))
        .map((p) => [p.label, p.from, p.id]);
    strict_1.default.deepEqual(links, [
        ['Item', (0, line_fill_fixture_js_1.relation)('pattern_lines_item'), (0, line_fill_fixture_js_1.relation)('sheet_lines_item')],
        [
            'Alternate',
            (0, line_fill_fixture_js_1.relation)('pattern_lines_alternate'),
            (0, line_fill_fixture_js_1.relation)('sheet_lines_alternate'),
        ],
    ], 'a link was filled from another link to the same record type');
});
(0, node_test_1.default)('review 5: the screen offers no target the binder refuses, and apply refuses one in a sentence', () => {
    const lineTotal = (lines) => ({
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: (0, line_fill_fixture_js_1.id)('entity', lines),
        value: {
            kind: 'derivedTotal',
            label: 'Line total',
            expression: {
                kind: 'arithmetic',
                operator: 'multiply',
                left: { kind: 'field', fieldId: (0, line_fill_fixture_js_1.field)(lines + '_amount') },
                right: { kind: 'field', fieldId: (0, line_fill_fixture_js_1.field)(lines + '_amount') },
            },
            scale: 2,
        },
    });
    const totals = [lineTotal('pattern_lines'), lineTotal('sheet_lines')];
    const host = (0, bom_fill_fixture_js_1.applyWith)([], totals);
    strict_1.default.ok(host.status === 'applied', JSON.stringify(host));
    const offer = customization
        .customizationTargets(host.authored)
        .lineFills.find((o) => o.sourceLink === line_fill_fixture_js_1.fill.sourceLink);
    strict_1.default.ok(!offer.pairs.some((p) => p.id === (0, line_fill_fixture_js_1.field)('sheet_lines_line_total')), 'a calculated line total was offered');
    const drafted = (0, customize_screen_js_1.lineFillSubmission)(offer, defaultForm(offer));
    strict_1.default.ok(typeof drafted !== 'string', String(drafted));
    strict_1.default.equal((0, bom_fill_fixture_js_1.applyWith)([drafted.member], totals).status, 'applied');
    const refused = (0, bom_fill_fixture_js_1.applyWith)([
        (0, bom_fill_fixture_js_1.fillMember)({
            map: [
                {
                    from: (0, line_fill_fixture_js_1.field)('pattern_lines_line_total'),
                    to: (0, line_fill_fixture_js_1.field)('sheet_lines_line_total'),
                    scaled: true,
                },
            ],
        }),
    ], totals);
    strict_1.default.ok(refused.status === 'refused');
    strict_1.default.equal(refused.code, 'CUSTOMIZE_LINE_FILL_INVALID');
    strict_1.default.equal(refused.message, customization.LINE_FILL_SENTENCES.unwritable);
});
(0, node_test_1.default)('review 6: a source shared by every company is refused and not offered', () => {
    const shared = customization.applyCustomizationPatches((0, bom_fill_fixture_js_1.firstParty)(), (0, line_fill_fixture_js_1.fillHostPatches)(true).map((p) => customization.CustomizationPatchSchema.parse(p)));
    strict_1.default.ok(shared.status === 'applied');
    strict_1.default.equal((customization.customizationTargets(shared.authored).lineFills ??
        []).some((o) => o.sourceLink === line_fill_fixture_js_1.fill.sourceLink), false, 'a shared source was offered');
    const refused = customization.applyCustomizationPatches(shared.authored, [
        (0, bom_fill_fixture_js_1.recorded)((0, bom_fill_fixture_js_1.fillMember)()),
    ]);
    strict_1.default.ok(refused.status === 'refused');
    strict_1.default.equal(refused.code, 'CUSTOMIZE_LINE_FILL_INVALID');
    strict_1.default.equal(refused.message, customization.LINE_FILL_SENTENCES.sourceShared);
});
