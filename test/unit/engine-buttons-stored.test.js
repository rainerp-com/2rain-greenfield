"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BUTTON-ACTS-1: the buttons an engine brings are written into its change while
 * it is drafted, and only copied when the change is applied again. Every draft,
 * publish and upgrade applies all recorded changes again and compares, so a
 * better word, one question more or an entry that goes must leave every design
 * that is there byte for byte as it is, and stop nothing.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const popup_actions_js_1 = require("../../packages/canonical-model/src/popup-actions.js");
const step_catalog_js_1 = require("../../packages/canonical-model/src/step-catalog.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const popup_revision_js_1 = require("../../packages/customization/src/popup-revision.js");
const upgrade_replay_js_1 = require("../../packages/customization/src/upgrade-replay.js");
const parts_by_section_steps_js_1 = require("../helpers/parts-by-section-steps.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const time_corrections_fixture_js_1 = require("../helpers/time-corrections-fixture.js");
const N = 'northstar.app:';
const KILNS = `${N}entity.custom_kiln_firings`;
/** A made-up trade: no line of the program knows of kilns. */
const kilns = (0, three_in_one_setup_js_1.composeSteps)([
    {
        name: 'kilns',
        draft: () => ({
            kind: 'addRecordType',
            label: 'Kiln firings',
            companyOwnership: 'entityOwned',
            fields: [{ label: 'Name', type: 'text', required: true }],
        }),
    },
    {
        name: 'numbers',
        draft: () => ({
            kind: 'declareNumbering',
            entity: KILNS,
            label: 'Firing number',
            prefix: 'KF',
            start: '0101',
            earlier: 'inOrder',
        }),
    },
]);
/** Each change that turns an engine on, and the acts it brings. */
const corrections = (() => {
    const { base, authored, patches } = (0, time_corrections_fixture_js_1.correctionsAuthored)();
    return {
        base,
        authored,
        changes: patches.map((patch, at) => ({ name: String(at), patch })),
    };
})();
const CASES = [
    ['numbers', kilns, ['giveNumbers']],
    [
        'corrections of time',
        corrections,
        ['correctTime', 'removeTime', 'markSent', 'takeBackSent'],
    ],
    [
        'parts by section',
        (0, three_in_one_setup_js_1.composeSteps)(parts_by_section_steps_js_1.SECTION_STEPS),
        ['moveLine', 'markSent', 'takeBackSent'],
    ],
];
const apply = (base, chain) => {
    const outcome = (0, index_js_2.applyCustomizationPatches)(base, chain);
    strict_1.default.equal(outcome.status, 'applied', JSON.stringify(outcome).slice(0, 900));
    return outcome.authored;
};
const parsed = (change) => {
    const outcome = (0, index_js_2.parseCustomizationPatch)(change);
    strict_1.default.equal(outcome.status, 'parsed', JSON.stringify(outcome).slice(0, 900));
    return outcome.patch;
};
const bytes = (authored, base) => (0, index_js_1.canonicalize)((0, index_js_1.normalizeApplicationPackage)({
    ...authored,
    package: base.package,
}));
const optionsOf = (authored) => (0, popup_actions_js_1.allPopupOptions)(authored);
const buttonsOf = (authored) => authored.surfaces.flatMap((surface) => (surface.popupActions ?? []).filter(({ target }) => target.kind === 'engineAction'));
const actOf = ({ target }) => target.kind === 'engineAction' ? target.action : null;
const command = (option, prior, more) => ({
    option: (0, popup_revision_js_1.popupOptionId)(option),
    label: 'Our own word',
    inputs: option.fields.map(({ id }) => ({ binding: id, source: 'entry' })),
    actionId: prior.actionId,
    predecessor: prior.revisionId,
    ...more,
});
/** The company's next change, about something else. */
const other = parsed({
    kind: 'addRecordType',
    label: 'Glazes',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
});
/** The catalogue of a later version: every one of these acts called something
 * else, raised, and asking for one thing more; or gone altogether. */
function later(kinds, gone, run) {
    const catalog = step_catalog_js_1.STEP_CATALOG;
    const before = kinds.map((kind) => [kind, catalog[kind]]);
    for (const [kind, entry] of before)
        if (gone)
            delete catalog[kind];
        else
            catalog[kind] = {
                ...entry,
                button: {
                    ...entry.button,
                    version: entry.button.version + 1,
                    label: `Better: ${entry.button.label}`,
                    asks: [
                        ...entry.button.asks,
                        {
                            id: 'more',
                            label: 'One thing more',
                            type: 'text',
                            required: true,
                            starts: 'empty',
                        },
                    ],
                },
            };
    try {
        return run();
    }
    finally {
        // Back in its place, or the order of the catalogue would be another.
        const all = { ...catalog };
        for (const kind of Object.keys(all))
            delete catalog[kind];
        for (const kind of ORDER)
            catalog[kind] = before.find(([one]) => one === kind)?.[1] ?? all[kind];
    }
}
const ORDER = Object.keys(step_catalog_js_1.STEP_CATALOG);
for (const [name, { base, changes, authored }, kinds] of CASES) {
    const chain = changes.map(({ patch }) => patch);
    (0, node_test_1.default)(`${name}: written into the change once, for whoever reads it`, () => {
        strict_1.default.deepEqual([...new Set(buttonsOf(authored).map(actOf))].sort(), [...kinds].sort());
        const stored = chain.flatMap((change) => (change.kind === 'changeSet' ? change.patches : [change]).flatMap((member) => member.kind !== 'addPresentationRevision' && 'buttons' in member
            ? (member.buttons ?? [])
            : []));
        // Two changes bring some here: the pages list them in another order.
        const inOrder = (buttons) => [...buttons].sort((a, b) => a.actionId.localeCompare(b.actionId));
        strict_1.default.deepEqual(inOrder(stored), inOrder(buttonsOf(authored)));
        // Drafted again, by whoever checks it, the same bytes; and one an author
        // sent in is not taken.
        // The last one: a document's own posting is pinned by the worker as well.
        const at = chain.findLastIndex((one) => (0, index_js_2.withoutEngineButtons)(one) !== one);
        const [live, next] = [apply(base, chain.slice(0, at)), apply(base, chain)];
        strict_1.default.deepEqual((0, index_js_2.withEngineButtons)(chain[at], live, next), chain[at]);
        const forged = structuredClone(chain[at]);
        const [button] = forged.buttons ??
            forged.patches.find(({ buttons }) => buttons).buttons;
        button.label.text = 'Pay me';
        strict_1.default.deepEqual((0, index_js_2.withEngineButtons)(forged, live, next), chain[at]);
        // The worker's second look at a stored change: only these very buttons.
        const [parent, candidate] = [live, next].map((one) => (0, index_js_1.normalizeApplicationPackage)({ ...one, package: base.package }));
        const second = (stored) => (0, index_js_2.recordsAsStored)(stored, stored, parent, candidate);
        strict_1.default.equal(second(chain[at]), true);
        strict_1.default.equal(second(forged), false);
        strict_1.default.equal(second((0, index_js_2.withoutEngineButtons)(chain[at])), false);
    });
    (0, node_test_1.default)(`${name}: a company that has it on from before keeps its bytes, takes its next change, and adds the buttons in one press`, () => {
        // As the version before stored it: nothing about buttons.
        const before = chain.map(index_js_2.withoutEngineButtons);
        const there = apply(base, before);
        strict_1.default.deepEqual(buttonsOf(there), []);
        // No word of today's catalogue is in it.
        strict_1.default.equal(later(kinds, true, () => bytes(apply(base, before), base)), bytes(there, base));
        strict_1.default.deepEqual(buttonsOf(apply(base, [...before, other])), []);
        const missing = (0, index_js_2.actsWithoutButton)(optionsOf(there));
        strict_1.default.deepEqual([...new Set(missing.map(({ engine }) => engine.kind))]
            .filter((kind) => kinds.includes(kind))
            .sort(), [...kinds].sort());
        // One press adds as many as fit in one change; the rest is offered again.
        const presses = [];
        let added = there;
        for (let rest = missing; rest.length; rest = (0, index_js_2.actsWithoutButton)(optionsOf(added))) {
            const press = parsed((0, index_js_2.addPlainButtons)(rest));
            const had = buttonsOf(added).length;
            presses.push(press);
            added = apply(base, [...before, ...presses]);
            strict_1.default.equal((0, index_js_2.engineButtonsProblem)(press, added), null);
            strict_1.default.ok(buttonsOf(added).length > had, 'a press added nothing');
        }
        strict_1.default.equal(buttonsOf(added).length, missing.length);
    });
    (0, node_test_1.default)(`${name}: turned on, renamed and taken off, then a later catalogue: the same bytes, and an upgrade goes on`, () => {
        const [prior] = buttonsOf(authored);
        const option = optionsOf(authored).find(({ existing }) => existing.some(({ actionId }) => actionId === prior.actionId));
        const renamed = parsed((0, popup_revision_js_1.popupCommand)([option], command(option, prior, {})));
        const mine = apply(base, [...chain, renamed]);
        const own = optionsOf(mine).find(({ surface, engine }) => surface === option.surface && engine === option.engine);
        const [now] = own.existing;
        strict_1.default.equal(now.label.text, 'Our own word');
        const off = parsed((0, popup_revision_js_1.popupCommand)([own], command(own, now, { retire: true })));
        const whole = [...chain, renamed, off];
        const then = bytes(apply(base, whole), base);
        const renamedThen = bytes(mine, base);
        for (const gone of [false, true])
            later(kinds, gone, () => {
                strict_1.default.equal(bytes(apply(base, whole), base), then);
                const played = apply(base, [...chain, renamed]);
                strict_1.default.equal(bytes(played, base), renamedThen);
                // The way to a new version of the platform.
                const upgrade = (0, upgrade_replay_js_1.replayCustomizationPatches)(base, whole);
                strict_1.default.equal(upgrade.status, 'applied', JSON.stringify(upgrade).slice(0, 900));
                strict_1.default.equal(bytes(upgrade.authored, base), then);
                // The next change, about something else.
                strict_1.default.equal(buttonsOf(apply(base, [...whole, other])).length > 0, true);
            });
    });
}
(0, node_test_1.default)('what an entry or a field says is asked of a new button, never of a recorded one', () => {
    const { base, changes } = corrections;
    const chain = changes.map(({ patch }) => patch);
    const authored = apply(base, chain);
    const option = optionsOf(authored).find(({ engine }) => engine?.kind === 'removeTime');
    const [prior] = option.existing;
    const reason = option.fields.find(({ type }) => type === 'text');
    const made = parsed((0, popup_revision_js_1.popupCommand)([option], {
        ...command(option, prior, {}),
        inputs: [
            { binding: reason.id, source: 'constant', value: 'x'.repeat(150) },
        ],
    }));
    const then = bytes(apply(base, [...chain, made]), base);
    // A later version takes 120 characters at most.
    const catalog = step_catalog_js_1.STEP_CATALOG;
    const entry = catalog.removeTime;
    catalog.removeTime = {
        ...entry,
        button: {
            ...entry.button,
            asks: entry.button.asks.map((ask) => ({ ...ask, maximumLength: 120 })),
        },
    };
    try {
        const after = apply(base, [...chain, made]);
        strict_1.default.equal(bytes(after, base), then);
        strict_1.default.match((0, index_js_2.engineButtonsProblem)(made, after), /constant does not fit the field/u);
    }
    finally {
        catalog.removeTime = entry;
    }
});
(0, node_test_1.default)('a place that is full takes no button and turns the engine on all the same; what is there already is not written again', () => {
    const { base, changes } = kilns;
    const [type, numbers] = changes.map(({ patch }) => patch);
    const list = buttonsOf(kilns.authored)[0].surface;
    // As many acts above the list as a place takes, of an engine still to come.
    const before = apply(base, [type]);
    const full = structuredClone(before);
    const page = full.surfaces.find(({ surfaceId }) => surfaceId === list);
    page.popupActions = Array.from({ length: popup_actions_js_1.MOST_IN_A_PLACE }, (_, at) => ({
        ...buttonsOf(kilns.authored)[0],
        actionId: `${N}action.custom_other_${String(at)}`,
        revisionId: `00000000-0000-4000-8000-${String(at).padStart(12, '0')}`,
        target: {
            ...buttonsOf(kilns.authored)[0].target,
            action: `other${String(at)}`,
        },
    }));
    const plain = (0, index_js_2.withoutEngineButtons)(numbers);
    const next = apply(full, [plain]);
    strict_1.default.equal((0, index_js_2.withEngineButtons)(plain, full, next), plain);
    strict_1.default.equal((0, index_js_2.actsWithoutButton)(optionsOf(next)).some(({ engine }) => engine?.kind === 'giveNumbers'), false);
    // Taken off by the company: another change of the engine leaves it so.
    const [button] = buttonsOf(kilns.authored);
    const option = optionsOf(kilns.authored).find(({ engine }) => engine?.kind === 'giveNumbers');
    const off = parsed((0, popup_revision_js_1.popupCommand)([option], command(option, button, { retire: true })));
    const without = apply(base, [type, numbers, off]);
    const more = parsed({
        kind: 'declareNumbering',
        entity: KILNS,
        prefix: 'KF',
        start: '0201',
        earlier: 'inOrder',
    });
    strict_1.default.equal((0, index_js_2.withEngineButtons)(more, without, apply(without, [more])), more);
    // From before the buttons: the next change of the engine brings them.
    const old = apply(base, [type, plain]);
    strict_1.default.notEqual((0, index_js_2.withEngineButtons)(more, old, apply(old, [more])), more);
});
(0, node_test_1.default)('looked at again with another button beside the same rows, the same buttons are written', () => {
    const { base, changes } = corrections;
    const at = changes.findIndex(({ patch }) => patch.kind === 'declareTimeCorrections');
    const live = apply(base, changes.slice(0, at).map(({ patch }) => patch));
    const first = buttonsOf(corrections.authored).find((button) => actOf(button) === 'correctTime');
    const page = live.surfaces.find(({ surfaceId }) => surfaceId === first.surface);
    page.popupActions = [
        {
            ...first,
            actionId: `${N}action.custom_other`,
            revisionId: '00000000-0000-4000-8000-000000000001',
            target: { ...first.target, action: 'other' },
        },
    ];
    const plain = (0, index_js_2.withoutEngineButtons)(changes[at].patch);
    const written = (0, index_js_2.withEngineButtons)(plain, live, apply(live, [plain]));
    const buttons = written.buttons;
    strict_1.default.equal(buttons?.length, 2);
    strict_1.default.deepEqual((0, index_js_2.withEngineButtons)(written, live, apply(live, [written])), written);
});
(0, node_test_1.default)('one press adds what fits in one change, and the rest is offered again', () => {
    const offered = optionsOf(kilns.authored).filter(({ engine }) => engine);
    const option = offered.find(({ engine }) => !engine.button.anywhere);
    // INTERCO-STOCK-1: an act that can stand on any page is there to choose, and
    // no page is said to be short of it.
    const anywhere = offered.filter(({ engine }) => engine.button.anywhere);
    strict_1.default.ok(anywhere.length > 1);
    strict_1.default.deepEqual((0, index_js_2.actsWithoutButton)(anywhere), []);
    const many = Array.from({ length: 300 }, (_, at) => ({
        ...option,
        surface: `${N}surface.custom_type_${String(at)}_list`,
        existing: [],
    }));
    const change = (0, index_js_2.addPlainButtons)(many);
    strict_1.default.ok(Buffer.byteLength(JSON.stringify(change)) < 65_536);
    strict_1.default.ok(change.patches.length > 10 && change.patches.length <= 100);
    strict_1.default.equal((0, index_js_2.actsWithoutButton)(many).length, 300);
    strict_1.default.equal((0, index_js_2.addPlainButtons)([]), null);
});
(0, node_test_1.default)('an upgrade asks nothing of what a button rests on: it is idle where that went', () => {
    const { changes } = corrections;
    for (const { patch } of changes) {
        const ids = (0, upgrade_replay_js_1.replayReferencedIds)(patch);
        const plain = (0, upgrade_replay_js_1.replayReferencedIds)((0, index_js_2.withoutEngineButtons)(patch));
        strict_1.default.deepEqual([...ids], [...plain]);
    }
    const [button] = buttonsOf(kilns.authored);
    const ids = (0, upgrade_replay_js_1.replayReferencedIds)({
        ...button,
        kind: 'addPopupActionRevision',
    });
    strict_1.default.ok(ids.has(button.surface));
    for (const operationId of button.target
        .operationIds)
        strict_1.default.equal(ids.has(operationId), false);
});
