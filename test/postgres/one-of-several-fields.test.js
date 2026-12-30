"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-286 (estimate 371 s)
/**
 * SMALL-GAPS-271, REPAIR S3 on PostgreSQL: "at least one of these fields" over
 * five and over four texts goes live through Customize, in two trades. A
 * record with none of them is refused in the owner's words, one of them is
 * enough, and emptying the last one is refused.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const one_of_several_js_1 = require("../helpers/one-of-several.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
(0, node_test_1.default)('at least one of several texts', { timeout: 900_000 }, (t) => (0, proof_world_js_1.withProofWorld)('one-of-several', (0, one_of_several_js_1.severalSteps)([(0, one_of_several_js_1.equipmentRule)(5), (0, one_of_several_js_1.contactRule)(one_of_several_js_1.SITE)]), async (w) => {
    const refused = (run, message) => strict_1.default.rejects(run, { code: 'MODULE_VALIDATION_REFUSED', message });
    for (const { type, one, other, message } of [
        { type: one_of_several_js_1.MACHINE, one: 'plate', other: 'colour', message: one_of_several_js_1.RECOGNISED },
        { type: one_of_several_js_1.SITE, one: 'mail', other: 'phone', message: one_of_several_js_1.REACHED },
    ])
        await t.test(type, async () => {
            const add = (values) => w.create(type, { name: `${type} A`, ...values });
            await refused(add({}), message);
            const record = await add({ [one]: 'KX 204' });
            await refused(w.edit(type, record, { [one]: null }), message);
            // Another one in its place is as good.
            await w.edit(type, record, { [one]: null, [other]: 'Blue' });
            await refused(w.edit(type, record, { [other]: null }), message);
            strict_1.default.equal(await w.revision(type, record), 2);
            await w.press(`${type}_archive`, await w.onRecord(type, record));
        });
}));
