"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * APP-SIZE-1, cure 4: the counts of a design no longer end a company at 55
 * record types of its own. The byte limits are in `app-size-limits.test.ts`.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const own = (count) => (0, index_js_1.normalizeApplicationPackage)((0, three_in_one_setup_js_1.composeSteps)([
    {
        name: `${String(count)} record types`,
        draft: () => (0, three_in_one_setup_js_1.set)(Array.from({ length: count }, (_, n) => (0, three_in_one_setup_js_1.recordType)(`Type ${String(n)}`, [
            { label: 'Name', type: 'text', required: true },
        ]))),
    },
]).authored);
(0, node_test_1.default)('a company builds more than 55 record types of its own beside the shipped ones', () => {
    const design = own(100);
    strict_1.default.equal(design.entities.filter(({ entityId }) => entityId.includes(':entity.custom_')).length, 100);
});
(0, node_test_1.default)('the counts end where they are said to, each in words', () => {
    const shipped = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
    for (const [family, maximum] of [
        ['modules', 192],
        ['surfaces', 768],
        ['operations', 1_536],
    ]) {
        // The smallest one there is, so that the bytes do not end it first.
        const small = shipped[family].reduce((least, one) => JSON.stringify(one).length < JSON.stringify(least).length ? one : least);
        const rules = (count) => {
            try {
                (0, index_js_1.normalizeApplicationPackage)({
                    ...shipped,
                    [family]: Array.from({ length: count }, () => small),
                });
            }
            catch (error) {
                return error.diagnostics.map(({ rule }) => rule);
            }
            return [];
        };
        const said = `${family} count must not exceed ${String(maximum)}`;
        strict_1.default.ok(!rules(maximum).includes(said), family);
        strict_1.default.deepEqual(rules(maximum + 1), [said]);
    }
});
