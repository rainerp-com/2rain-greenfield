"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * WRITTEN-AT-APPLY-1, test (c): IDs are frozen, words are free. For every kind
 * of change this pins the IDs it writes, the type of each field and the
 * binding versions; never a word. A field's column in the database comes from
 * its ID, so an ID that moves is a new, empty field at the next upgrade.
 *
 * Red because you reworded something? The word also made an ID. Keep the new
 * word and give the change that adds the field the OLD one as its `key`
 * (`addField`, FIELD-ID-CHOICE-1): the ID then stays.
 *
 * `change-kinds.json` also holds one recorded change of each kind as it is
 * stored: a change a company has live must always be read again (row 71 of
 * posting-kernel-guarantees.md). A new kind is added with
 * UPDATE_CHANGE_KINDS=1; that never touches a kind that is there. An entry
 * that has to move is taken out by hand, with the ruling in the record.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const change_kind_cases_js_1 = require("../helpers/change-kind-cases.js");
const stored_start_js_1 = require("../helpers/stored-start.js");
const PATH = 'test/fixtures/change-kinds.json';
/** A view, a report and a card get an ID of their own when they are drafted:
 * which one is no matter, that it stands there is. */
const plain = (id) => id.replace(/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/gu, '<own>');
const ID = /^[a-z][\w.]*:[\w./-]+$/u;
const VERSION = /^[\w.-]+(?:[:.][\w.-]+)*\/v\d+$/u;
/** Every identity a design declares, the field types and the versions. */
function identities(design) {
    const ids = new Set();
    const types = new Map();
    const versions = new Set();
    const read = (value) => {
        if (typeof value === 'string') {
            if (VERSION.test(value))
                versions.add(value);
            return;
        }
        if (typeof value !== 'object' || value === null)
            return;
        for (const [key, entry] of Object.entries(value)) {
            if (/(?:Id|^id|^columnId)$/u.test(key) && typeof entry === 'string')
                if (ID.test(entry))
                    ids.add(plain(entry));
            read(entry);
        }
        const { fieldId, fieldType } = value;
        if (typeof fieldId === 'string' && typeof fieldType?.kind === 'string')
            types.set(plain(fieldId), [
                fieldType.kind,
                ...Object.entries(fieldType)
                    .filter(([, limit]) => typeof limit === 'number')
                    .map(([name, limit]) => `${name} ${String(limit)}`)
                    .sort(),
            ].join(', '));
    };
    read(design);
    return { ids, types, versions };
}
function written({ source, prefix, change }) {
    const start = source ?? change_kind_cases_js_1.changeKindBase;
    const design = (chain) => {
        const result = (0, index_js_2.applyCustomizationPatches)(start, (0, stored_start_js_1.recordedChanges)(chain), undefined, true);
        strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
        return identities(result.authored);
    };
    const before = prefix?.length ? design(prefix) : identities(start);
    const after = design([...(prefix ?? []), change]);
    return {
        ids: [...after.ids].filter((id) => !before.ids.has(id)).sort(),
        types: Object.fromEntries([...after.types]
            .filter(([id, type]) => before.types.get(id) !== type)
            .sort(([left], [right]) => (left < right ? -1 : 1))),
        versions: [...after.versions]
            .filter((version) => !before.versions.has(version))
            .sort(),
    };
}
const kinds = Object.entries(change_kind_cases_js_1.changeKindCases);
const pinned = JSON.parse((0, node_fs_1.readFileSync)(PATH, 'utf8'));
if (process.env.UPDATE_CHANGE_KINDS === '1') {
    for (const [kind, example] of kinds)
        pinned[kind] ??= {
            change: (0, stored_start_js_1.recordedChanges)([example.change])[0],
            writes: written(example),
        };
    (0, node_fs_1.writeFileSync)(PATH, `${JSON.stringify(pinned, null, 1)}\n`);
}
(0, node_test_1.default)('every kind of change writes the IDs, field types and binding versions it always wrote', () => {
    strict_1.default.deepEqual(Object.keys(pinned).sort(), kinds.map(([kind]) => kind).sort(), 'a kind has no pin: UPDATE_CHANGE_KINDS=1');
    for (const [kind, example] of kinds)
        strict_1.default.deepEqual(written(example), pinned[kind].writes, `${kind} writes other IDs than it did`);
});
(0, node_test_1.default)('a recorded change of every kind is read as it is stored', () => {
    for (const [kind, { change }] of Object.entries(pinned)) {
        const read = (0, index_js_2.parseCustomizationPatch)(change);
        strict_1.default.ok(read.status === 'parsed', `a stored ${kind} is refused: ${JSON.stringify(read)}`);
        strict_1.default.equal((0, index_js_1.canonicalize)(read.patch), (0, index_js_1.canonicalize)(change), `a stored ${kind} is read as another change`);
    }
});
