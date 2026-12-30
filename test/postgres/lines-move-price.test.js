"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-760 (estimate 120 s)
/**
 * LINES-MOVE-1 on PostgreSQL: a repair with a price agreed for all of it. The
 * price covers its other lines, so none of them goes, the price neither, and
 * none comes in, while the price stands. 150.00 agreed for costs of 134.00
 * and 80.00.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const billed_stands_fixture_js_1 = require("../helpers/billed-stands-fixture.js");
const billed_stands_world_js_1 = require("../helpers/billed-stands-world.js");
const lines_move_change_js_1 = require("../helpers/lines-move-change.js");
const lines_mover_js_1 = require("../helpers/lines-mover.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const proof2_make_open_js_1 = require("../helpers/proof2-make-open.js");
(0, node_test_1.default)('an agreed price keeps the lines it covers', { timeout: 900_000 }, (t) => (0, proof2_make_open_js_1.withMakeWorld)('lines-move-price', [
    ...billed_stands_fixture_js_1.FREE_STEPS,
    ...[billed_stands_fixture_js_1.COSTS, billed_stands_fixture_js_1.AGREED].map((lines) => ({
        name: `Lines of ${lines} go to another repair`,
        draft: (authored) => (0, lines_move_change_js_1.moveChange)(authored, (0, proof_names_js_1.entity)(billed_stands_fixture_js_1.REPAIR), (0, proof_names_js_1.relation)(`${lines}_parent`)),
    })),
], async (company) => {
    const o = await (0, billed_stands_world_js_1.standsWorld)(company);
    const mover = (lines) => (0, lines_mover_js_1.linesMover)(o.app.runtime, `${proof_names_js_1.N}operation.${billed_stands_fixture_js_1.REPAIR}_move_${lines.replace('custom_', '')}_generate`, (id) => o.revision(billed_stands_fixture_js_1.REPAIR, id));
    const costs = mover(billed_stands_fixture_js_1.COSTS);
    const lines = async (type, parent) => (await o.world.list(`${proof_names_js_1.N}query.${type}_list`, {
        parentScope: {
            recordId: parent,
            relationId: (0, proof_names_js_1.relation)(`${type}_parent`),
        },
    })).map(({ recordId }) => recordId);
    const agreed = await o.repair('R-1', ['134', '80'], '150');
    const open = await o.repair('R-2', ['10', '20']);
    const covered = (await lines(billed_stands_fixture_js_1.COSTS, agreed.id))[0];
    const STAYS = /the lines of R-1 stay as they are: the agreed price “Agreed price” stands for all of it\. Nothing was moved\./u;
    await t.test('a line it covers does not go', async () => {
        for (const into of [open.id, 'new'])
            strict_1.default.match(await costs.move(agreed.id, {
                lines: [covered],
                into,
                ...(into === 'new' && { name: 'R-3' }),
            }), STAYS, 'a line under an agreed price went where it is billed beside it');
        const offer = await costs.review(agreed.id);
        strict_1.default.match(JSON.stringify(offer), /stands for all of it/u);
    });
    await t.test('nor does the line that carries the price', async () => {
        strict_1.default.match(await mover(billed_stands_fixture_js_1.AGREED).move(agreed.id, {
            lines: [agreed.line],
            into: open.id,
        }), STAYS, 'an agreed price left the lines it covers');
    });
    await t.test('nor does one come in, to be covered', async () => {
        const [one] = await lines(billed_stands_fixture_js_1.COSTS, open.id);
        strict_1.default.match(await costs.move(open.id, { lines: [one], into: agreed.id }), STAYS, 'a line came in under an agreed price, to be billed never');
    });
    await t.test('the price taken off, it goes', async () => {
        await o.press(`${billed_stands_fixture_js_1.AGREED}_archive`, await o.onRecord(billed_stands_fixture_js_1.AGREED, agreed.line));
        strict_1.default.equal(await costs.move(agreed.id, { lines: [covered], into: open.id }), 'Moved: 1 line to R-2.');
        strict_1.default.equal((await lines(billed_stands_fixture_js_1.COSTS, open.id)).length, 3);
    });
}));
