"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BLOCK-GAPS-1: a new block is finished only when it says how it goes with
 * every other block. The matrix is data (`test/helpers/block-pairs.ts`):
 * - a change kind of Customize, or an engine of the engines manifest, that no
 *   block names fails here;
 * - a block without an answer for every other block fails here;
 * - an answer whose code or test is gone fails here, so it is answered again;
 * - a new choice inside a kind that connects blocks (what an action waits for,
 *   what a step does, what starts an automation, what a button makes, what a
 *   total reads) fails here until it names the pairs it answers.
 *
 * To add a kind to an existing block, name it there and read that block's
 * answers again. To add a block, add it and answer it for every other one.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const linked_step_js_1 = require("../../packages/canonical-model/src/linked-step.js");
const schemas_js_1 = require("../../packages/canonical-model/src/schemas.js");
const add_meter_reading_js_1 = require("../../packages/customization/src/change-kinds/add-meter-reading.js");
const declare_due_js_1 = require("../../packages/customization/src/change-kinds/declare-due.js");
const derived_value_js_1 = require("../../packages/customization/src/derived-value.js");
const document_generation_js_1 = require("../../packages/customization/src/document-generation.js");
const guard_move_js_1 = require("../../packages/customization/src/guard-move.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const block_pairs_js_1 = require("../helpers/block-pairs.js");
const ANSWERS = ['together', 'refused', 'silent', 'breaks'];
/** Names in `have` that are missing from, or twice in, `named`. */
function unclaimed(what, have, named) {
    return [
        ...have
            .filter((name) => !named.includes(name))
            .map((name) => `${what} ${name} belongs to no block`),
        ...[...new Set(named)]
            .filter((name) => !have.includes(name))
            .map((name) => `${what} ${name} is named by a block and does not exist`),
        ...[...new Set(named.filter((name, i) => named.indexOf(name) !== i))].map((name) => `${what} ${name} belongs to two blocks`),
    ];
}
function problems(kinds, engines, { blocks, carriers, pairs }) {
    const ids = Object.keys(blocks);
    const answered = pairs.map(({ a, b }) => [a, b].sort().join(' + '));
    const wanted = ids.flatMap((a, i) => ids.slice(i + 1).map((b) => [a, b].sort().join(' + ')));
    return [
        ...unclaimed('change kind', kinds, [
            ...carriers,
            ...Object.values(blocks).flatMap((block) => block.kinds),
        ]),
        ...unclaimed('engine', engines, Object.values(blocks).flatMap((block) => block.engines)),
        ...wanted
            .filter((pair) => !answered.includes(pair))
            .map((pair) => `${pair} has no answer`),
        ...answered
            .filter((pair, i) => answered.indexOf(pair) !== i)
            .map((pair) => `${pair} is answered twice`),
        ...answered
            .filter((pair) => !wanted.includes(pair))
            .map((pair) => `${pair} is no pair of two blocks`),
        ...pairs
            .filter(({ answer, says }) => !ANSWERS.includes(answer) || !says.trim())
            .map(({ a, b }) => `${a} + ${b} has no answer in words`),
    ];
}
const engines = JSON.parse((0, node_fs_1.readFileSync)('test/architecture/engines.manifest.json', 'utf8')).engines.map(({ id }) => id);
const matrix = {
    blocks: block_pairs_js_1.BLOCKS,
    carriers: block_pairs_js_1.CARRIER_KINDS,
    pairs: block_pairs_js_1.PAIRS,
};
(0, node_test_1.default)('every change kind and engine belongs to one block, and every pair of blocks has an answer', () => {
    strict_1.default.deepEqual(problems(index_js_1.CUSTOMIZATION_PATCH_KINDS, engines, matrix), []);
});
(0, node_test_1.default)('the code or test each answer names still says it', () => {
    // A word that stands in any file proves nothing.
    strict_1.default.deepEqual(block_pairs_js_1.PAIRS.filter(({ text }) => text.length < 14).map(({ a, b, text }) => `${a} + ${b}: “${text}” is too short to prove it`), []);
    const files = new Map();
    const stale = block_pairs_js_1.PAIRS.filter(({ file, text }) => {
        if (!files.has(file))
            files.set(file, (0, node_fs_1.existsSync)(file) ? (0, node_fs_1.readFileSync)(file, 'utf8') : '');
        return !files.get(file).includes(text);
    });
    strict_1.default.deepEqual(stale.map(({ a, b, file, text }) => `${a} + ${b}: ${file} no longer holds “${text}”; answer this pair again`), []);
});
(0, node_test_1.default)('every pair that is not together names one cause', () => {
    strict_1.default.deepEqual(Object.values(block_pairs_js_1.CAUSES)
        .flatMap(({ pairs }) => pairs)
        .sort(), block_pairs_js_1.PAIRS.filter(({ answer }) => answer !== 'together')
        .map(({ a, b }) => `${a}+${b}`)
        .sort());
});
(0, node_test_1.default)('a new kind, a new engine and a new block without answers each fail', () => {
    strict_1.default.deepEqual(problems([...index_js_1.CUSTOMIZATION_PATCH_KINDS, 'addTolls'], engines, matrix), ['change kind addTolls belongs to no block']);
    strict_1.default.deepEqual(problems(index_js_1.CUSTOMIZATION_PATCH_KINDS, [...engines, 'tolls'], matrix), ['engine tolls belongs to no block']);
    const tolls = {
        ...matrix,
        blocks: {
            ...block_pairs_js_1.BLOCKS,
            tolls: { label: 'Tolls', kinds: ['addTolls'], engines: [] },
        },
    };
    const missing = problems([...index_js_1.CUSTOMIZATION_PATCH_KINDS, 'addTolls'], engines, tolls);
    strict_1.default.equal(missing.length, Object.keys(block_pairs_js_1.BLOCKS).length);
    strict_1.default.ok(missing.every((line) => /tolls.* has no answer$/u.test(line)));
    strict_1.default.deepEqual(problems(index_js_1.CUSTOMIZATION_PATCH_KINDS, engines, {
        ...matrix,
        pairs: block_pairs_js_1.PAIRS.slice(1),
    }), ['link + record has no answer']);
});
function kindsOf(schema) {
    if (!schema)
        return [];
    if (schema.element)
        return kindsOf(schema.element);
    if (schema.shape)
        return [...(schema.shape.kind?.values ?? [])].map((kind) => String(kind));
    if (schema.options)
        return schema.options.flatMap((option) => typeof option === 'string' ? [option] : kindsOf(option));
    return schema.unwrap ? kindsOf(schema.unwrap()) : [];
}
const of = (schema) => schema;
/** An action of a lifecycle, as the newest compiled language holds it. */
const action = of(schemas_js_1.VersionedNormalizedApplicationPackageSchema)
    .options.map((version) => of(version).shape.stateMachines)
    .at(-1).element.shape.transitions.element.shape;
/** What every action has: its name, its two stages and its permission. */
const ACTION_ITSELF = [
    'fromState',
    'kind',
    'label',
    'orderKey',
    'permission',
    'schemaVersion',
    'toState',
    'transitionId',
];
const total = of(derived_value_js_1.AddDerivedValueSchema)
    .shape.value.options.map(of)
    .find((form) => kindsOf(form).includes('total')).shape;
const MODEL = 'packages/canonical-model/src/';
/** What a change names, beside its own kind. */
const named = (patch) => Object.keys(of(patch).shape).filter((member) => member !== 'kind');
const FOUND = {
    'guardMove.requires': kindsOf(of(guard_move_js_1.GuardMovePatch).shape.requires),
    'action carries': Object.keys(action).filter(
    // `conditions` is read choice by choice, below.
    (member) => !ACTION_ITSELF.includes(member) && member !== 'conditions'),
    'action checks': kindsOf(action.conditions),
    'linked step does': [
        linked_step_js_1.ReviewedLinkedStep,
        linked_step_js_1.ReviewedLinkedMove,
        linked_step_js_1.ReviewedLinkedAction,
    ].flatMap((step) => {
        const expect = of(step).shape.expect;
        return expect?.values
            ? [...expect.values].map((outcome) => String(outcome))
            : kindsOf(expect);
    }),
    'automation starts on': Object.keys(schemas_js_1.WORKFLOW_TRIGGER_MEMBERS),
    'engine says': (0, node_fs_1.readdirSync)(MODEL)
        .filter((file) => file.endsWith('.ts'))
        .map((file) => MODEL + file)
        .filter((file) => /^registerEngineFactProvider\(/mu.test((0, node_fs_1.readFileSync)(file, 'utf8'))),
    'button makes': kindsOf(of(document_generation_js_1.DeclareDocumentGenerationSchema).shape.target),
    'total reads': [
        ...('relationId' in total ? ['relationId'] : []),
        ...kindsOf(total.source),
    ],
    // SERVICE-DUE-1: both kinds name fields, links and stages, no kinds.
    'a reading names': named(add_meter_reading_js_1.MeterReadingPatch),
    'due again says': named(declare_due_js_1.DuePatch),
};
/** Choices nobody named, choices that are gone, and pairs that are not so. */
function choiceProblems(found, named, pairs) {
    const answers = new Map(pairs.map(({ a, b, answer }) => [`${a}+${b}`, answer]));
    return [...new Set([...Object.keys(found), ...Object.keys(named)])].flatMap((place) => {
        const has = found[place] ?? [];
        const says = named[place] ?? {};
        return [
            ...has
                .filter((choice) => !(choice in says))
                .map((choice) => `${place}: ${choice} names no pair; read the answers it changes again`),
            ...Object.keys(says)
                .filter((choice) => !has.includes(choice))
                .map((choice) => `${place}: ${choice} is named and does not exist`),
            ...Object.entries(says).flatMap(([choice, ids]) => [
                ...(ids.length ? [] : [`${place}: ${choice} names no pair`]),
                ...ids
                    .filter((id) => !answers.has(id))
                    .map((id) => `${place}: ${choice} names ${id}, which is no pair`),
                ...ids
                    .filter((id) => answers.get(id) === 'silent')
                    .map((id) => `${place}: ${choice} connects ${id}, called silent`),
            ]),
        ];
    });
}
(0, node_test_1.default)('every choice inside a connecting kind names the pairs it answers', () => {
    strict_1.default.deepEqual(choiceProblems(FOUND, block_pairs_js_1.CHOICES, block_pairs_js_1.PAIRS), []);
});
(0, node_test_1.default)('a widened kind asks for its answers again', () => {
    // What GREEN-TAG-1 did: one more thing an action can wait for.
    const requires = [...FOUND['guardMove.requires'], 'costBelow'];
    const widened = { ...FOUND, 'guardMove.requires': requires };
    strict_1.default.deepEqual(choiceProblems(widened, block_pairs_js_1.CHOICES, block_pairs_js_1.PAIRS), [
        'guardMove.requires: costBelow names no pair; read the answers it changes again',
    ]);
    // Naming it is not enough while the pair is still called silent.
    const named = (choice) => ({
        ...block_pairs_js_1.CHOICES,
        'guardMove.requires': {
            ...block_pairs_js_1.CHOICES['guardMove.requires'],
            costBelow: choice,
        },
    });
    strict_1.default.deepEqual(choiceProblems(widened, named(['rule+cost']), block_pairs_js_1.PAIRS), [
        'guardMove.requires: costBelow connects rule+cost, called silent',
    ]);
    strict_1.default.deepEqual(choiceProblems(widened, named([]), block_pairs_js_1.PAIRS), [
        'guardMove.requires: costBelow names no pair',
    ]);
    strict_1.default.deepEqual(choiceProblems(FOUND, named(['rule+tolls']), block_pairs_js_1.PAIRS), [
        'guardMove.requires: costBelow is named and does not exist',
        'guardMove.requires: costBelow names rule+tolls, which is no pair',
    ]);
    // What an action checks by itself is watched too.
    strict_1.default.deepEqual(choiceProblems({
        ...FOUND,
        'action checks': [...FOUND['action checks'], 'costBelow'],
    }, block_pairs_js_1.CHOICES, block_pairs_js_1.PAIRS), [
        'action checks: costBelow names no pair; read the answers it changes again',
    ]);
});
