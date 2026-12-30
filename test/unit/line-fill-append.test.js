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
 * BOM-2: "Fill lines from a linked record" adds after existing lines
 * (`mode: 'append'`) and rounds up to whole units (`round: 'up'`), design note
 * BOM-PLANNING §3.2-§3.3 and design read amendments 6-7. The runtime side
 * (same-source refusal, offset line numbers) is in
 * `test/postgres/line-fill-append.test.ts`.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const line_fill_js_1 = require("../../packages/canonical-model/src/line-fill.js");
const reader_rungs_js_1 = require("../../packages/canonical-model/src/reader-rungs.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const bom_fill_fixture_js_1 = require("../helpers/bom-fill-fixture.js");
const drafting_kind_choice_js_1 = require("../helpers/drafting-kind-choice.js");
const line_fill_fixture_js_1 = require("../helpers/line-fill-fixture.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const normalized = (authored) => (0, index_js_1.normalizeApplicationPackage)(authored);
const fillsOf = (authored) => normalized(authored).lineFills ?? [];
/** O3: the exact rational s × q ÷ b, rounded once at `places`. */
function oracle(s, q, b, places, round) {
    const frac = (text) => {
        const [whole, part = ''] = text.replace('-', '').split('.');
        const sign = text.startsWith('-') ? -1n : 1n;
        return {
            n: sign * BigInt(whole + part),
            d: 10n ** BigInt(part.length),
        };
    };
    const [x, y, z] = [frac(s), frac(q), frac(b)];
    const n = x.n * y.n * z.d * 10n ** BigInt(places);
    const d = x.d * y.d * z.n;
    const negative = n < 0n;
    const m = negative ? -n : n;
    const whole = m / d;
    const rest = m - whole * d;
    const r = round === 'up'
        ? whole + (rest > 0n ? 1n : 0n)
        : whole + (2n * rest >= d ? 1n : 0n);
    const digits = r.toString().padStart(places + 1, '0');
    const text = places
        ? `${digits.slice(0, -places)}.${digits.slice(-places)}`
        : digits;
    const trimmed = places ? text.replace(/0+$/u, '').replace(/\.$/u, '') : text;
    return r === 0n ? '0' : (negative ? '-' : '') + trimmed;
}
(0, node_test_1.default)('up rounds once after the exact product: 3 × (1 ÷ 3) is 1, not 3', () => {
    strict_1.default.equal((0, line_fill_js_1.scaledLineValue)('1', '3', '3', 2, 'up'), '1', 'up was rounded per step, not once after the exact product');
    strict_1.default.equal((0, line_fill_js_1.scaledLineValue)('2', '5', '1', 0, 'up'), '10');
    strict_1.default.equal((0, line_fill_js_1.scaledLineValue)('2.5', '2', '1', 2, 'up'), '5');
});
(0, node_test_1.default)('up rounds to whole units, not to the field’s decimal places', () => {
    // BOM-2 review 1: "Up, to whole units" — 1 bolt ÷ 3 is 1 bolt, not 0.34.
    strict_1.default.equal((0, line_fill_js_1.scaledLineValue)('1', '1', '3', 2, 'up'), '1', 'up rounded to the field’s decimal places, not to whole units');
    strict_1.default.equal((0, line_fill_js_1.scaledLineValue)('10', '1', '3', 2, 'up'), '4');
    strict_1.default.equal((0, line_fill_js_1.scaledLineValue)('1', '6', '9', 2, 'up'), '1');
    strict_1.default.equal((0, line_fill_js_1.scaledLineValue)('0.1', '1', '3', 2, 'up'), '1');
    strict_1.default.equal((0, line_fill_js_1.scaledLineValue)('0.1', '1', '3', 2), '0.03');
    strict_1.default.equal((0, line_fill_js_1.scaledLineValue)('10', '1', '3', 2), '3.33');
});
(0, node_test_1.default)('up rounds a negative line away from zero', () => {
    strict_1.default.equal((0, line_fill_js_1.scaledLineValue)('-1', '1', '3', 2, 'up'), '-1', 'up rounded a negative line toward zero');
    strict_1.default.equal((0, line_fill_js_1.scaledLineValue)('-1', '1', '3', 2), '-0.33');
    strict_1.default.equal((0, line_fill_js_1.scaledLineValue)('-0.5', '3', '3', 0, 'up'), '-1');
});
(0, node_test_1.default)('up never rounds a nonzero value to zero, and keeps the batch refusal', () => {
    strict_1.default.equal((0, line_fill_js_1.scaledLineValue)('0.001', '1', '1000', 2, 'up'), '1');
    strict_1.default.throws(() => (0, line_fill_js_1.scaledLineValue)('0.001', '1', '1000', 2), (e) => e.code === 'lineFill.roundsToZero');
    strict_1.default.throws(() => (0, line_fill_js_1.scaledLineValue)('1', '1', '0', 2, 'up'), (e) => e.code === 'lineFill.nonpositiveBatch');
    strict_1.default.equal((0, line_fill_js_1.scaledLineValue)('0', '7', '3', 2, 'up'), '0');
});
(0, node_test_1.default)('O3: every scaled value equals the exact oracle rounded once (seeded grid)', () => {
    let seed = 20261211;
    const next = () => {
        seed = (seed * 1103515245 + 12345) % 2147483648;
        return seed;
    };
    const decimal = (signed) => {
        const places = next() % 4;
        const coefficient = (next() % 20000) + 1;
        const text = (coefficient / 10 ** places).toFixed(places);
        return signed && next() % 3 === 0 ? '-' + text : text;
    };
    for (let i = 0; i < 2000; i += 1) {
        const s = decimal(true), q = decimal(false), b = decimal(false), places = next() % 4;
        for (const round of ['halfUp', 'up']) {
            // `up` is to whole units (BOM-2 review 1); half-up at the places.
            const expected = oracle(s, q, b, round === 'up' ? 0 : places, round);
            let actual;
            try {
                actual = (0, line_fill_js_1.scaledLineValue)(s, q, b, places, round);
            }
            catch (e) {
                strict_1.default.equal(e.code, 'lineFill.roundsToZero');
                strict_1.default.equal(round, 'halfUp');
                strict_1.default.equal(expected, '0');
                continue;
            }
            strict_1.default.equal(actual, expected, `${s} × ${q} ÷ ${b} at ${places} ${round}`);
        }
    }
});
(0, node_test_1.default)('append and up write binding keys and ask for rung 109; the defaults write none', () => {
    const plain = (0, bom_fill_fixture_js_1.memberFixture)((0, bom_fill_fixture_js_1.fillMember)({ mode: 'emptyOnly', round: 'halfUp' }));
    const [defaults] = fillsOf(plain.authored);
    strict_1.default.ok(defaults);
    for (const key of ['mode', 'round', 'offset'])
        strict_1.default.equal(key in defaults, false, `a default wrote ${key}`);
    strict_1.default.equal((0, line_fill_js_1.declaresLineFillOptions)(plain.authored), false);
    const both = (0, bom_fill_fixture_js_1.memberFixture)((0, bom_fill_fixture_js_1.fillMember)({ mode: 'append', round: 'up' }));
    const [written] = fillsOf(both.authored);
    strict_1.default.equal(written?.mode, 'append');
    strict_1.default.equal(written?.round, 'up');
    // The copied Customize line number continues after the record's last line.
    strict_1.default.equal(written?.offset, (0, line_fill_fixture_js_1.field)('sheet_lines_line_number'));
    strict_1.default.equal((0, line_fill_js_1.declaresLineFillOptions)(both.authored), true);
    strict_1.default.deepEqual((0, index_js_1.postingOperationReaderFloors)(both.authored), [
        line_fill_js_1.LINE_FILL_APPEND_OPERATION_READER,
    ]);
    strict_1.default.ok(line_fill_js_1.LINE_FILL_APPEND_OPERATION_READER > line_fill_js_1.LINE_FILL_OPERATION_READER);
    strict_1.default.ok(line_fill_js_1.LINE_FILL_APPEND_OPERATION_READER <= reader_rungs_js_1.OPERATION_READER_MAXIMUM);
    const [op] = (0, line_fill_js_1.lineFillOperations)(normalized(both.authored));
    strict_1.default.equal(op?.lineFill.mode, 'append');
    strict_1.default.equal(op?.lineFill.round, 'up');
    const release = (0, line_totals_fixture_js_1.compileRental)(both.authored, both.bindings);
    strict_1.default.ok(release.status === 'compiled', JSON.stringify(release.status === 'compiled' ? [] : release.diagnostics));
    const up = (0, bom_fill_fixture_js_1.memberFixture)((0, bom_fill_fixture_js_1.fillMember)({ round: 'up' }));
    const [onlyUp] = fillsOf(up.authored);
    strict_1.default.equal('mode' in onlyUp, false);
    strict_1.default.equal('offset' in onlyUp, false);
    strict_1.default.equal(onlyUp?.round, 'up');
});
(0, node_test_1.default)('append without a copied line number writes no offset; a multiplied one is refused', () => {
    const noNumber = (0, bom_fill_fixture_js_1.memberFixture)((0, bom_fill_fixture_js_1.fillMember)({
        mode: 'append',
        map: line_fill_fixture_js_1.fill.map.filter((p) => p.to !== (0, line_fill_fixture_js_1.field)('sheet_lines_line_number')),
    }));
    const [written] = fillsOf(noNumber.authored);
    strict_1.default.equal(written?.mode, 'append');
    strict_1.default.equal('offset' in written, false);
    const scaled = (0, bom_fill_fixture_js_1.applyWith)([
        (0, bom_fill_fixture_js_1.fillMember)({
            mode: 'append',
            map: line_fill_fixture_js_1.fill.map.map((p) => p.to === (0, line_fill_fixture_js_1.field)('sheet_lines_line_number') ? { ...p, scaled: true } : p),
        }),
    ]);
    strict_1.default.ok(scaled.status === 'refused', JSON.stringify(scaled));
    strict_1.default.equal(scaled.message, customization.LINE_FILL_SENTENCES.appendLineNumber);
});
(0, node_test_1.default)('the binder refuses an offset outside append, or on a field it does not copy', () => {
    const bind = (over) => {
        const hand = (0, line_fill_fixture_js_1.fillFixture)();
        hand.authored.lineFills = [{ ...structuredClone(line_fill_fixture_js_1.fill), ...over }];
        return () => (0, line_fill_js_1.lineFillOperations)(normalized(hand.authored));
    };
    const offset = (0, line_fill_fixture_js_1.field)('sheet_lines_line_number');
    strict_1.default.throws(bind({ offset }), { message: 'lineFill.invalidOffset' });
    strict_1.default.throws(bind({ mode: 'append', offset: (0, line_fill_fixture_js_1.field)('sheet_lines_amount') }), {
        message: 'lineFill.invalidOffset',
    });
    strict_1.default.throws(bind({
        mode: 'append',
        offset,
        map: line_fill_fixture_js_1.fill.map.filter((p) => p.to !== offset),
    }), { message: 'lineFill.invalidOffset' });
    strict_1.default.equal(bind({ mode: 'append', offset })().length, 1);
});
(0, node_test_1.default)('the preview, the screen and the drafter say and reach append and round up', async () => {
    const host = (0, bom_fill_fixture_js_1.applyWith)([]);
    strict_1.default.ok(host.status === 'applied');
    const text = customization.renderReleaseDiff({
        diff: { changes: [] },
        from: normalized(host.authored),
        to: normalized((0, bom_fill_fixture_js_1.memberFixture)((0, bom_fill_fixture_js_1.fillMember)({ mode: 'append', round: 'up' }))
            .authored),
        storage: [],
    }).text;
    strict_1.default.match(text, /A Sheet in “Draft” can add the lines of its Pattern after the lines it already has\. The same Pattern cannot be added twice until it changes\./u);
    strict_1.default.match(text, /exactly, rounded up once to whole units \(away from zero\)\./u);
    const targets = customization.customizationTargets(host.authored);
    const offer = targets.lineFills.find((o) => o.sourceLink === line_fill_fixture_js_1.fill.sourceLink);
    const html = (0, customize_screen_js_1.lineFillEditor)(offer);
    strict_1.default.match(html, /name="mode"/u);
    strict_1.default.match(html, /name="round"/u);
    const form = {
        offer: offer.key,
        quantity: line_fill_fixture_js_1.fill.scale.targetQuantityField,
        batch: line_fill_fixture_js_1.fill.scale.sourceBatchField,
        mode: 'append',
        round: 'up',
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
    const member = customization.CustomizationPatchSchema.parse((0, bom_fill_fixture_js_1.fillMember)({ mode: 'append', round: 'up' }));
    const screen = (0, customize_screen_js_1.lineFillSubmission)(offer, form);
    strict_1.default.ok(typeof screen !== 'string', String(screen));
    strict_1.default.equal((0, index_js_1.canonicalize)(screen.member), (0, index_js_1.canonicalize)(member));
    strict_1.default.match(screen.sentences.join(' '), /after the lines it already has/u);
    const drafted = await customization.draftPatchFromRequest({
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
                        input: {
                            kind: 'declareLineFill',
                            sourceLink: offer.sourceLink,
                            targetLines: offer.lines,
                            sourceLines: offer.sourceLines,
                            quantity: line_fill_fixture_js_1.fill.scale.targetQuantityField,
                            batch: line_fill_fixture_js_1.fill.scale.sourceBatchField,
                            copy: line_fill_fixture_js_1.fill.map.map((p) => ({ to: p.to, multiply: p.scaled })),
                            states: line_fill_fixture_js_1.fill.allowedStates,
                            append: true,
                            roundUp: true,
                        },
                    },
                ],
            };
        },
    }, 'Add the pattern lines after the sheet lines, rounded up', targets, { definition: host.authored, maximumRepairs: 0 });
    strict_1.default.ok(drafted.status === 'parsed', JSON.stringify(drafted));
    strict_1.default.deepEqual(drafted.patch, member);
});
(0, node_test_1.default)('"Test it yourself" step 3: the form’s defaults with "Add after its lines" apply', () => {
    // BOM-2 review 4: on the BOM-1 base the line number defaulted to Multiply,
    // and an append refused it. Read every default the editor renders.
    const host = (0, bom_fill_fixture_js_1.applyWith)([]);
    strict_1.default.ok(host.status === 'applied');
    const targets = customization.customizationTargets(host.authored);
    const offer = targets.lineFills.find((o) => o.sourceLink === line_fill_fixture_js_1.fill.sourceLink);
    const html = (0, customize_screen_js_1.lineFillEditor)(offer);
    const form = {};
    for (const [, name, body] of html.matchAll(/<select name="([^"]+)">(.*?)<\/select>/gsu)) {
        const options = [
            ...body.matchAll(/<option value="([^"]*)"( selected)?/gu),
        ];
        form[name] = (options.find((o) => o[2]) ?? options[0])[1];
    }
    for (const [, name, value] of html.matchAll(/<input type="checkbox" name="([^"]+)" value="([^"]*)" checked>/gu))
        form[name] = value;
    const number = offer.pairs.findIndex((p) => p.id === (0, line_fill_fixture_js_1.field)('sheet_lines_line_number'));
    strict_1.default.ok(number >= 0);
    form.mode = 'append';
    form.round = 'up';
    const screen = (0, customize_screen_js_1.lineFillSubmission)(offer, form);
    const applied = typeof screen === 'string'
        ? { status: 'refused', message: screen }
        : (0, bom_fill_fixture_js_1.applyWith)([screen.member]);
    strict_1.default.equal(applied.status, 'applied', 'the form’s defaults with append were refused: ' + JSON.stringify(applied));
    strict_1.default.equal(form['pair' + String(number)], 'copy');
    const [written] = fillsOf(applied.authored).filter((f) => f.mode === 'append');
    strict_1.default.equal(written?.offset, (0, line_fill_fixture_js_1.field)('sheet_lines_line_number'));
    strict_1.default.equal(written?.round, 'up');
});
