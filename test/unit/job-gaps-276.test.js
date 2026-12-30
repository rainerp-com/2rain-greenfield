"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * JOB-GAPS-276, without a database: a ready-made list brings its prices where
 * the currency is the same, and an action asks for a line in a named list, for
 * a number and for a photo. Form, assistant and approver say the same.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const line_fill_js_1 = require("../../packages/canonical-model/src/line-fill.js");
const move_condition_js_1 = require("../../packages/canonical-model/src/move-condition.js");
const agreed_prices_js_1 = require("../../packages/runtime/src/agreed-prices.js");
const record_fact_js_1 = require("../../packages/canonical-model/src/record-fact.js");
const role_reads_js_1 = require("../../packages/canonical-model/src/role-reads.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const guard_move_js_1 = require("../../packages/customization/src/guard-move.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const bom_fill_fixture_js_1 = require("../helpers/bom-fill-fixture.js");
const job_gaps_276_setup_js_1 = require("../helpers/job-gaps-276-setup.js");
const line_fill_fixture_js_1 = require("../helpers/line-fill-fixture.js");
const applied = (outcome) => {
    strict_1.default.ok(outcome.status === 'applied', JSON.stringify(outcome));
    return outcome.authored;
};
const refused = (outcome) => {
    strict_1.default.notEqual(outcome.status, 'applied', 'it was accepted');
    return outcome.message;
};
const normalized = (authored) => (0, index_js_1.normalizeApplicationPackage)(authored);
// ---- (1) a ready-made list brings its prices
(0, node_test_1.default)('a fill keeps its amounts apart, asks for a newer reader, and one without them keeps its bytes', () => {
    const priced = normalized(applied((0, bom_fill_fixture_js_1.applyWith)([(0, job_gaps_276_setup_js_1.pricedFill)()], job_gaps_276_setup_js_1.prices)));
    const plain = normalized(applied((0, bom_fill_fixture_js_1.applyWith)([(0, bom_fill_fixture_js_1.fillMember)()], job_gaps_276_setup_js_1.prices)));
    const fillOf = (pkg) => pkg.lineFills[0];
    const { amounts, ...rest } = fillOf(priced);
    strict_1.default.deepEqual(amounts, [job_gaps_276_setup_js_1.PRICE]);
    strict_1.default.equal((0, index_js_1.canonicalize)(rest), (0, index_js_1.canonicalize)(fillOf(plain)));
    strict_1.default.deepEqual((0, line_fill_js_1.lineFillOperations)(priced)[0].lineFill.amounts, [job_gaps_276_setup_js_1.compiledPrice], 'the price is not read in the currency of its own record');
    strict_1.default.ok((0, document_posting_engines_js_1.postingOperationReaderFloors)(priced).includes(line_fill_js_1.LINE_FILL_AMOUNT_OPERATION_READER), 'an older runtime would fill without looking at the currency');
    strict_1.default.ok(!(0, document_posting_engines_js_1.postingOperationReaderFloors)(plain).includes(line_fill_js_1.LINE_FILL_AMOUNT_OPERATION_READER));
});
(0, node_test_1.default)('18.50 CAD goes to a CAD record as 18.50; to a USD record, or without a currency, it stays empty', () => {
    const at = (from, to, price = '18.50', hidden = []) => (0, line_fill_js_1.filledAmount)(job_gaps_276_setup_js_1.compiledPrice, new Set(hidden), {
        record: { [(0, line_fill_fixture_js_1.field)('pattern_currency')]: from },
        line: { [job_gaps_276_setup_js_1.PRICE_FROM]: price },
    }, { record: { [(0, line_fill_fixture_js_1.field)('sheet_currency')]: to }, line: {} });
    const same = at('CAD', 'CAD');
    strict_1.default.equal(Number(same.value), 18.5);
    strict_1.default.equal(same.empty, undefined);
    strict_1.default.equal(at('CAD', 'USD').value, null, 'another currency was copied');
    strict_1.default.deepEqual(at('CAD', 'USD').empty, { from: 'CAD', to: 'USD' });
    // Two records without a currency do not have the same one.
    strict_1.default.equal(at(null, null).value, null, 'no currency was read as the same');
    strict_1.default.deepEqual(at('CAD', 'CAD', null), { value: null });
    for (const hidden of [job_gaps_276_setup_js_1.PRICE_FROM, job_gaps_276_setup_js_1.PRICE_TO])
        strict_1.default.deepEqual(at('CAD', 'CAD', '18.50', [hidden]), { value: null, empty: 'hidden' }, 'an amount was copied for somebody who may not see it');
    strict_1.default.deepEqual((0, line_fill_js_1.emptyAmountNotes)([
        { label: 'Price', why: { from: 'CAD', to: 'USD' } },
        { label: 'Price', why: { from: 'CAD', to: 'USD' } },
        { label: 'Price', why: { from: 'CAD', to: null } },
        { label: 'Cost', why: 'hidden' },
        { label: 'Cost', why: 'hidden' },
    ]), [
        '“Price” is left empty on 2 lines: it is in CAD there and in USD here. Nothing is converted.',
        '“Price” is left empty on 1 line: no currency is chosen here.',
        '“Cost” is left empty: you may not see it, so it is not copied.',
    ]);
});
(0, node_test_1.default)('the form offers the price beside the other fields, and the approver reads what happens to it', () => {
    const host = applied((0, bom_fill_fixture_js_1.applyWith)([], job_gaps_276_setup_js_1.prices));
    const offer = (0, index_js_2.customizationTargets)(host).lineFills[0];
    const at = offer.pairs.findIndex((p) => p.id === job_gaps_276_setup_js_1.PRICE_TO);
    strict_1.default.deepEqual(offer.pairs[at], {
        id: job_gaps_276_setup_js_1.PRICE_TO,
        label: 'Price',
        from: job_gaps_276_setup_js_1.PRICE_FROM,
        number: false,
        amount: true,
    });
    const select = new RegExp(`<select name="pair${String(at)}">.*?</select>`, 'u').exec((0, customize_screen_js_1.lineFillEditor)(offer))[0];
    strict_1.default.match(select, /Copy where the currency is the same/u);
    strict_1.default.doesNotMatch(select, /Multiply/u);
    const form = {
        quantity: offer.quantities[0].id,
        state0: offer.states[0].id,
        ...Object.fromEntries(offer.pairs.map((_, i) => ['pair' + String(i), 'copy'])),
    };
    const drafted = (0, customize_screen_js_1.lineFillSubmission)(offer, form);
    strict_1.default.ok(typeof drafted !== 'string', String(drafted));
    strict_1.default.deepEqual(drafted.member.amounts, [job_gaps_276_setup_js_1.PRICE]);
    const said = drafted.sentences.find((s) => s.includes('“Price”'));
    strict_1.default.match(said, /only where both sides have the same currency/u);
    const after = applied((0, bom_fill_fixture_js_1.applyWith)([drafted.member], job_gaps_276_setup_js_1.prices));
    strict_1.default.ok((0, index_js_2.renderReleaseDiff)({
        diff: { changes: [] },
        from: normalized(host),
        to: normalized(after),
        storage: [],
    }).text.includes(said), 'the approver reads other words than the author');
    strict_1.default.equal((0, customize_screen_js_1.lineFillSubmission)(offer, {
        quantity: form.quantity,
        state0: form.state0,
        ['pair' + String(at)]: 'copy',
    }), 'Choose at least one field to copy beside the amounts.');
});
(0, node_test_1.default)('an amount that cannot be copied truthfully is refused in words', () => {
    const S = index_js_2.LINE_FILL_SENTENCES;
    const lines = (from, to) => [
        ...job_gaps_276_setup_js_1.currencies,
        ...[
            ['pattern_lines', from],
            ['sheet_lines', to],
        ].map(([entity, one]) => ({
            kind: 'addField',
            entity: (0, line_fill_fixture_js_1.id)('entity', String(entity)),
            field: one,
        })),
    ];
    const plain = { label: 'Price', type: 'decimal', scale: 2 };
    strict_1.default.equal(refused((0, bom_fill_fixture_js_1.applyWith)([(0, job_gaps_276_setup_js_1.pricedFill)()], lines((0, job_gaps_276_setup_js_1.money)('Price'), plain))), S.amountIntoNumber);
    strict_1.default.equal(refused((0, bom_fill_fixture_js_1.applyWith)([(0, job_gaps_276_setup_js_1.pricedFill)()], lines(plain, (0, job_gaps_276_setup_js_1.money)('Price')))), S.amountIntoNumber);
    const bent = (fieldId, change) => {
        const design = structuredClone(normalized(applied((0, bom_fill_fixture_js_1.applyWith)([(0, job_gaps_276_setup_js_1.pricedFill)()], job_gaps_276_setup_js_1.prices))));
        change(design.fields.find((one) => one.fieldId === fieldId));
        return () => (0, line_fill_js_1.lineFillOperations)(design);
    };
    // The compiler says the same of a design Customize would not have written.
    strict_1.default.throws(bent(job_gaps_276_setup_js_1.PRICE_TO, (one) => (one.fieldType.scale = 1)), { code: 'lineFill.amountDecimals' }, 'a price was copied into fewer decimals');
    strict_1.default.throws(bent(job_gaps_276_setup_js_1.PRICE_TO, (one) => (one.presence = 'required')), { code: 'lineFill.amountRequired' });
    strict_1.default.equal(refused((0, bom_fill_fixture_js_1.applyWith)([(0, job_gaps_276_setup_js_1.pricedFill)({ amounts: [job_gaps_276_setup_js_1.PRICE, job_gaps_276_setup_js_1.PRICE] })], job_gaps_276_setup_js_1.prices)), S.mapTwice);
    // Among the other fields an amount is refused as before.
    strict_1.default.equal(refused((0, bom_fill_fixture_js_1.applyWith)([(0, bom_fill_fixture_js_1.fillMember)({ map: [{ ...job_gaps_276_setup_js_1.PRICE, scaled: false }] })], job_gaps_276_setup_js_1.prices)), S.unwritable);
});
(0, node_test_1.default)('a price may be hidden from a role once the price it is copied into is hidden too', () => {
    const design = applied((0, bom_fill_fixture_js_1.applyWith)([(0, job_gaps_276_setup_js_1.pricedFill)()], job_gaps_276_setup_js_1.prices));
    const kept = (...hidden) => (0, role_reads_js_1.roleReadsProblem)({
        ...design,
        staffRoles: [
            { roleKey: 'fitter', label: 'Fitter', applicationPermissions: [] },
        ],
        roleReads: hidden.map(([entity, fieldId]) => ({
            roleKey: 'fitter',
            entityId: (0, line_fill_fixture_js_1.id)('entity', entity),
            hiddenFieldIds: [fieldId],
        })),
    })?.rule;
    const from = ['pattern_lines', job_gaps_276_setup_js_1.PRICE_FROM];
    const to = ['sheet_lines', job_gaps_276_setup_js_1.PRICE_TO];
    strict_1.default.match(kept(from) ?? 'it was allowed', /copy it into “Price” of .+, which this role would still see\. Hide that from the role first/u);
    strict_1.default.equal(kept(to), undefined);
    strict_1.default.equal(kept(from, to), undefined);
});
(0, node_test_1.default)('a price made of an item’s cost stays with who may see costs, also on the lines it is copied into', () => {
    const priced = normalized(applied((0, bom_fill_fixture_js_1.applyWith)([(0, job_gaps_276_setup_js_1.pricedFill)()], job_gaps_276_setup_js_1.prices)));
    const cost = 'northstar.app:field.item_standard_cost_cad';
    // Read as a running release has it: the list's price starts from the cost.
    const view = (fills) => ({
        projections: {
            query: {
                payload: {
                    queries: [{ sourceEntityId: 'northstar.app:entity.item' }],
                },
            },
            operation: {
                payload: {
                    operations: [
                        {
                            inputContract: {
                                resolvedValues: [
                                    {
                                        kind: 'start',
                                        fieldId: job_gaps_276_setup_js_1.PRICE_FROM,
                                        sourceFieldId: cost,
                                        basisFieldId: `${job_gaps_276_setup_js_1.PRICE_FROM}_comes_from`,
                                        referenceValueFieldId: `${job_gaps_276_setup_js_1.PRICE_FROM}_looked_up`,
                                    },
                                ],
                            },
                        },
                        ...fills,
                    ],
                },
            },
            surface: { payload: {} },
        },
    });
    strict_1.default.ok((0, agreed_prices_js_1.guardedFieldIds)(view([])).has(job_gaps_276_setup_js_1.PRICE_FROM));
    strict_1.default.ok(!(0, agreed_prices_js_1.guardedFieldIds)(view([])).has(job_gaps_276_setup_js_1.PRICE_TO));
    strict_1.default.ok((0, agreed_prices_js_1.guardedFieldIds)(view((0, line_fill_js_1.lineFillOperations)(priced))).has(job_gaps_276_setup_js_1.PRICE_TO), 'the copy tells the cost to somebody who may not see it');
});
(0, node_test_1.default)('the form and the approver say that a price made of a cost is then hidden from who may not see costs', () => {
    const starts = [
        ...job_gaps_276_setup_js_1.prices,
        {
            kind: 'addLink',
            entity: (0, line_fill_fixture_js_1.id)('entity', 'pattern_lines'),
            target: 'northstar.app:entity.item',
            label: 'Item',
            required: false,
        },
        ...['pattern_lines', 'sheet_lines'].map((entity) => ({
            kind: 'addField',
            entity: (0, line_fill_fixture_js_1.id)('entity', entity),
            field: {
                label: 'Sells at',
                type: 'money',
                currency: { kind: 'fixed', code: 'CAD' },
            },
        })),
        {
            kind: 'declareStartingValue',
            entity: (0, line_fill_fixture_js_1.id)('entity', 'pattern_lines'),
            fieldId: (0, line_fill_fixture_js_1.field)('pattern_lines_sells_at'),
            from: `${(0, line_fill_fixture_js_1.id)('relation', 'pattern_lines_item')} northstar.app:field.item_standard_cost_cad`,
        },
    ];
    const host = applied((0, bom_fill_fixture_js_1.applyWith)([], starts));
    const offer = (0, index_js_2.customizationTargets)(host).lineFills[0];
    const said = '“Sells at” is made of what an item costs. Once this is live, “Sells at” on every line of a Sheet, also where a person typed it, is hidden from people who may not see costs.';
    strict_1.default.ok((0, customize_screen_js_1.lineFillEditor)(offer).includes(said), 'the form does not say it');
    strict_1.default.ok(!(0, customize_screen_js_1.lineFillEditor)(offer).includes('“Price” is made of'));
    const amounts = [
        {
            from: (0, line_fill_fixture_js_1.field)('pattern_lines_sells_at'),
            to: (0, line_fill_fixture_js_1.field)('sheet_lines_sells_at'),
        },
    ];
    strict_1.default.ok((0, index_js_2.renderReleaseDiff)({
        diff: { changes: [] },
        from: normalized(host),
        to: normalized(applied((0, bom_fill_fixture_js_1.applyWith)([(0, job_gaps_276_setup_js_1.pricedFill)({ amounts })], starts))),
        storage: [],
    }).text.includes(said), 'the approver does not read it');
    // What was looked up is written by the server: no action can ask for it.
    strict_1.default.deepEqual((0, record_fact_js_1.givenNumbersOf)({
        ...host,
        fields: host.fields.map((one) => ({
            ...one,
            lifecycle: 'active',
        })),
    }, (0, line_fill_fixture_js_1.id)('entity', 'pattern_lines'))
        .map((one) => one.label)
        .filter((label) => /looked up/iu.test(label)), []);
});
// ---- (2) and (9) what an action needs on the record
const base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
const member = (change) => {
    const result = (0, index_js_2.parseCustomizationPatch)(change);
    strict_1.default.ok(result.status === 'parsed', JSON.stringify(result));
    return result.patch;
};
const extras = (...changes) => (0, apply_js_1.applyCustomizationPatches)(base, [job_gaps_276_setup_js_1.extraTypes, ...changes].map(member));
const before = normalized(applied(extras()));
const targets = (0, index_js_2.customizationTargets)(before);
const target = targets.guardMoves.find((t) => t.entityId === job_gaps_276_setup_js_1.EXTRAS);
const conditions = (design) => design.stateMachines.find((m) => m.entity.targetId === job_gaps_276_setup_js_1.EXTRAS).transitions;
(0, node_test_1.default)('Ask needs a line under Tasks, also by the other way into its stage; the price belongs to Ask alone', () => {
    const asked = applied(extras(job_gaps_276_setup_js_1.needsTask, job_gaps_276_setup_js_1.needsPrice));
    const line = {
        kind: 'hasLine',
        relationId: job_gaps_276_setup_js_1.EXTRA_TASKS,
        otherwise: 'refuse',
    };
    strict_1.default.deepEqual(conditions(asked).map((move) => [move.label, move.conditions]), [
        [
            'Ask',
            [
                line,
                { kind: 'textGiven', fieldId: job_gaps_276_setup_js_1.EXTRA_PRICE, otherwise: 'refuse' },
            ],
        ],
        ['Ask again', [line]],
        ['In order', undefined],
    ]);
    const floors = (design) => (0, document_posting_engines_js_1.postingOperationReaderFloors)(design);
    strict_1.default.ok(floors(normalized(asked)).includes(move_condition_js_1.HAS_LINE_OPERATION_READER), 'an older runtime would let an extra without a task go');
    strict_1.default.ok(!floors(before).includes(move_condition_js_1.HAS_LINE_OPERATION_READER));
    const [task, price] = (0, guard_move_js_1.moveConditionLines)(before, normalized(asked)).sort((a, b) => Number(a.includes('Price')) - Number(b.includes('Price')));
    strict_1.default.match(task, /^Ask and Ask again on Extras is refused while it has no line under “.*Tasks.*”\. An archived line does not count\./u);
    strict_1.default.match(price, /^Ask on Extras is refused while “Price” on the record is empty\. .*0 counts as filled in\./u);
    strict_1.default.equal(move_condition_js_1.MOVE_CONDITION_SENTENCES.noLine('E-1', 'Tasks', true), 'E-1 has no line under “Tasks” yet. Add one first.');
    strict_1.default.equal(move_condition_js_1.MOVE_CONDITION_SENTENCES.noLine('E-1', 'Tasks', false), 'E-1 waits for something you cannot see.');
});
(0, node_test_1.default)('the form and the assistant draft the same three rules', async () => {
    const offered = (0, customize_screen_js_1.ownWorkForms)(target);
    for (const [rule, form, drafter] of [
        [
            job_gaps_276_setup_js_1.needsTask,
            { requires: 'hasLine', list: job_gaps_276_setup_js_1.EXTRA_TASKS },
            { hasLine: job_gaps_276_setup_js_1.EXTRA_TASKS },
        ],
        [
            job_gaps_276_setup_js_1.needsPrice,
            { requires: 'numberGiven', number: job_gaps_276_setup_js_1.EXTRA_PRICE },
            { numberGiven: job_gaps_276_setup_js_1.EXTRA_PRICE },
        ],
        [
            job_gaps_276_setup_js_1.needsPhoto,
            { requires: 'filesGiven', files: job_gaps_276_setup_js_1.EXTRA_PHOTOS },
            { filesGiven: job_gaps_276_setup_js_1.EXTRA_PHOTOS },
        ],
    ]) {
        const kind = form.requires;
        const html = offered.find((one) => one.includes(`value="${kind}"`));
        strict_1.default.ok(html, `no form offers ${kind}`);
        strict_1.default.equal(html.includes('name="otherwise"'), kind === 'hasLine', 'a warning is offered where none is possible');
        strict_1.default.deepEqual((0, customize_screen_js_1.ownWorkSubmission)(target, form), rule.requires);
        const answers = [
            {
                name: index_js_2.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
                input: { kinds: ['guardMove'] },
            },
            {
                name: index_js_2.DRAFT_CUSTOMIZATION_TOOL,
                input: {
                    kind: 'guardMove',
                    entity: job_gaps_276_setup_js_1.EXTRAS,
                    action: target.moves.find((m) => m.label === rule.action)
                        .operationId,
                    ...drafter,
                },
            },
        ];
        const drafted = await (0, index_js_2.draftPatchFromRequest)({
            modelId: 'job-gaps-scripted',
            next() {
                const answer = answers.shift();
                return Promise.resolve({
                    text: '',
                    toolCalls: answer ? [{ id: 'c' + answer.name, ...answer }] : [],
                });
            },
        }, 'The action needs something on the record first', targets);
        strict_1.default.ok('status' in drafted && drafted.status === 'parsed', JSON.stringify(drafted).slice(0, 600));
        strict_1.default.deepEqual(drafted.patch, member(rule));
    }
    strict_1.default.ok(offered.some((one) => one.includes('needs a file under “Photos”')));
});
(0, node_test_1.default)('a photo is asked for by the rule the service already checks, and the approver reads it', () => {
    const asked = normalized(applied(extras(job_gaps_276_setup_js_1.needsPhoto)));
    const { formulaRules: rules } = asked;
    const rule = rules.find((one) => one.targetId === job_gaps_276_setup_js_1.EXTRAS);
    strict_1.default.deepEqual(rule.fieldAnchors, [job_gaps_276_setup_js_1.EXTRA_PHOTOS]);
    strict_1.default.deepEqual(rule.boundOperationIds, [
        (0, line_fill_fixture_js_1.id)('operation', 'extras_action_in_order'),
    ]);
    strict_1.default.equal(rule.message, '“Photos” is empty. Add a file there first, then press “In order”.');
    strict_1.default.match((0, guard_move_js_1.guardMoveRuleSentence)(asked, rule), /^In order on Extras is refused while “Photos” on the record holds no file\./u);
});
(0, node_test_1.default)('what cannot be asked is refused in words', () => {
    strict_1.default.match(refused(extras({ ...job_gaps_276_setup_js_1.needsPhoto, otherwise: 'warn' })), /A warning cannot ask for it\.$/u);
    strict_1.default.match(refused(extras({ ...job_gaps_276_setup_js_1.needsPrice, otherwise: 'warn' })), /A warning cannot ask for it\.$/u);
    strict_1.default.equal(refused(extras({
        ...job_gaps_276_setup_js_1.needsTask,
        requires: { kind: 'hasLine', lines: (0, line_fill_fixture_js_1.id)('relation', 'extras_other') },
    })), 'Extras has no such list of lines.');
    strict_1.default.match(refused(extras({
        ...job_gaps_276_setup_js_1.needsPhoto,
        requires: { kind: 'filesGiven', field: job_gaps_276_setup_js_1.EXTRA_PRICE },
    })), /no such place for files/u);
    strict_1.default.match(refused(extras(job_gaps_276_setup_js_1.needsTask, job_gaps_276_setup_js_1.needsTask)), /already looks at this/u);
    strict_1.default.match(refused(extras(job_gaps_276_setup_js_1.needsPhoto, job_gaps_276_setup_js_1.needsPhoto)), /already needs/u);
    strict_1.default.equal(target.moves[0].operationId, job_gaps_276_setup_js_1.ASK);
});
