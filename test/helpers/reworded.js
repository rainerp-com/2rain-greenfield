"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.asOlderVersionWrote = asOlderVersionWrote;
exports.assertRewordedKindGoesOn = assertRewordedKindGoesOn;
exports.assertRewordedKindsGoOn = assertRewordedKindsGoOn;
/**
 * WRITTEN-AT-APPLY-1, test (a): "an older version wrote this". For every kind
 * of change: the design it makes, with every word and starting page size in it
 * that is OURS (not in the change, not in the design before it) changed, is
 * what a company has live after we reword something. The next change must be
 * saved on it, bring only itself, and the company must still be able to take
 * a platform upgrade. No list of places: a new writer is covered by itself.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const index_js_3 = require("../../packages/customization/src/index.js");
const upgrade_replay_js_1 = require("../../packages/customization/src/upgrade-replay.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const change_kind_cases_js_1 = require("./change-kind-cases.js");
const stored_start_js_1 = require("./stored-start.js");
const acknowledgement = (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)('apps/web/release/app.authored.json', 'northstar.app:package.application');
const tip = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled')).application;
const sandbox = {
    kind: 'processIsolatedCompile',
    heapLimitBytes: 1024 * 1024 * 1024,
    wallClockLimitMilliseconds: 90_000,
};
const next = index_js_3.CustomizationPatchSchema.parse({
    kind: 'addField',
    entity: 'northstar.app:entity.location',
    field: { type: 'text', label: 'Said afterwards' },
    screens: 'record',
});
/** The names the company's own parts have: copied by a change, never ours. */
function namesOf(design) {
    const names = new Set();
    const add = (rows) => {
        for (const row of (rows ?? [])) {
            names.add(String(row.label));
            add(row.states);
            add(row.transitions);
            add(row.fieldType?.options);
        }
    };
    for (const table of [
        'entities',
        'fields',
        'relations',
        'stateMachines',
        'operations',
    ])
        add(design[table]);
    return names;
}
/** Words are what people read: a capital first, or more than one word. */
const isWords = (value) => /^[A-Z]|\s/u.test(value) && !/^[\w.]+:[\w.-]+$/u.test(value);
/** The part of `rows` that is the same one: by its own ID, else its place. */
function sameOne(rows, entry, index) {
    if (!Array.isArray(rows))
        return undefined;
    const key = Object.keys(entry ?? {}).find((name) => /Id$|^id$/u.test(name));
    return key
        ? rows.find((row) => row?.[key] === entry[key])
        : rows[index];
}
/** The design as an older version of ours had written it, and how many of its
 * words and page sizes that changed. */
function asOlderVersionWrote(before, changes, design) {
    const names = namesOf(before);
    const said = JSON.stringify(changes);
    let reworded = 0;
    const rewrite = (value, was, key = '') => {
        if (typeof value === 'string') {
            if (value === was ||
                names.has(value) ||
                !isWords(value) ||
                said.includes(JSON.stringify(value).slice(1, -1)))
                return value;
            reworded += 1;
            return `Old ${value}`;
        }
        if (key === 'pageSize' && was === undefined) {
            reworded += 1;
            return 10;
        }
        if (Array.isArray(value))
            return value.map((entry, index) => rewrite(entry, sameOne(was, entry, index)));
        if (typeof value !== 'object' || value === null)
            return value;
        // A saved arrangement carries the digest of its own words: the older
        // version had written both, so neither is touched here.
        if (Object.keys(value).some((name) => /Digest$/u.test(name)))
            return value;
        return Object.fromEntries(Object.entries(value).map(([name, entry]) => [
            name,
            rewrite(entry, was?.[name], name),
        ]));
    };
    return { design: rewrite(design, before), reworded };
}
function assertRewordedKindGoesOn(kind, { source = change_kind_cases_js_1.changeKindBase, prefix = [], change }) {
    const chain = (0, stored_start_js_1.recordedChanges)([...prefix, change]);
    const made = (0, index_js_3.applyCustomizationPatches)(source, chain, undefined, true);
    strict_1.default.ok(made.status === 'applied', `${kind}: ${JSON.stringify(made)}`);
    const older = asOlderVersionWrote(source, chain, made.authored);
    // It writes nothing of ours: there is nothing we could reword.
    if (older.reworded === 0)
        return 0;
    const definition = (0, index_js_1.normalizeApplicationPackage)(older.design);
    const live = (0, index_js_2.compileApplicationRelease)({
        dependencies: [],
        expectedActiveRelease: (0, index_js_2.expectedActiveReleaseFrom)(tip.compiled),
        kind: 'compilerInput',
        limits: { ...index_js_2.DEFAULT_COMPILER_LIMITS },
        normalizedDefinitionBytes: (0, stored_start_js_1.storedBytes)(definition),
        profile: {
            ...index_js_2.MODULE_COMPILER_PROFILE,
            languageVersion: definition.languageVersion,
            normalizationProfileVersion: definition.normalizationProfileVersion,
        },
    }, {
        ...acknowledgement,
        evaluatorBindings: [
            ...(acknowledgement.evaluatorBindings ?? []),
            ...(0, index_js_3.customPermissionBindings)(older.design),
        ],
    }, { untrustedDefinitionSandbox: sandbox });
    strict_1.default.ok(live.status === 'compiled', `${kind}, worded otherwise, is no design: ${JSON.stringify(live).slice(0, 600)}`);
    const saved = (0, index_js_3.compileCustomizationCandidate)({
        acknowledgement,
        base: 'tip',
        chain: [...chain, next],
        parent: {
            compiled: live,
            normalizedDefinitionBytes: (0, stored_start_js_1.storedBytes)(definition),
        },
        sandbox,
    });
    strict_1.default.ok(saved.status === 'compiled', `${kind}, worded otherwise, locks the next save: ${JSON.stringify(saved).slice(0, 600)}`);
    // Only what the next change says is new; no word of ours came with it.
    const touched = saved.diff.changes
        .filter(({ constructKind }) => constructKind !== 'projection')
        .map(({ subjectId }) => subjectId)
        .filter((id) => !/location|said_afterwards/u.test(id))
        .filter((id) => !/package\.application$/u.test(id));
    strict_1.default.deepEqual(touched, [], `${kind}: the next change moved more`);
    // The platform upgrade: the changes on a base that moved, beside the live
    // design as the older version left it.
    const target = structuredClone(source);
    target.fields.find(({ fieldId }) => fieldId === 'northstar.app:field.item_sku').label = 'Stock identifier';
    const upgraded = (0, upgrade_replay_js_1.replayCustomizationPatches)(target, chain, chain.map((_, index) => ({
        patchId: String(index),
        differentBase: true,
        ...(index === 0 && { parent: source }),
    })));
    strict_1.default.ok(upgraded.status === 'applied', `${kind}, worded otherwise, cannot be upgraded: ${JSON.stringify(upgraded).slice(0, 600)}`);
    strict_1.default.equal((0, upgrade_replay_js_1.finalFormulaConflict)(definition, (0, index_js_1.normalizeApplicationPackage)(upgraded.authored), undefined, chain, chain.map((_, index) => ({ patchId: String(index) }))), undefined, `${kind}, worded otherwise, meets a conflict that is none`);
    return older.reworded;
}
/**
 * The kinds of one of the four test files (`reworded-kinds-<n>.test.ts`): two
 * designs are compiled for each. Some of them write words of ours, or the
 * test would prove nothing.
 */
function assertRewordedKindsGoOn(part) {
    const kinds = Object.entries(change_kind_cases_js_1.changeKindCases).filter((_, index) => index % 4 === part - 1);
    const reworded = kinds.map(([kind, example]) => assertRewordedKindGoesOn(kind, example));
    strict_1.default.ok(reworded.some((count) => count > 0), 'no kind of this part writes a word of ours: this proves nothing');
}
