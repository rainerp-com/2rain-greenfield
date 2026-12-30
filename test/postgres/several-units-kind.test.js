"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-459 (estimate 191 s)
/**
 * SEVERAL-UNITS-1, S17 on PostgreSQL: three pumps of a kind, one booked by
 * name, so two are free for whoever asks for the kind. Works today for units
 * that are not stock; `test/unit/several-units.test.ts` holds the refusal for
 * units that are.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const proof_world_js_1 = require("../helpers/proof-world.js");
const several_units_js_1 = require("../helpers/several-units.js");
(0, node_test_1.default)('a kind and its named units share one count', { timeout: 900_000 }, async () => {
    await (0, proof_world_js_1.withProofWorld)('several-units-kind', [...several_units_js_1.NO_STOCK_STEPS, ...several_units_js_1.kinds], async (w) => {
        const s = await (0, several_units_js_1.severalUnits)(w);
        const own = w.authored().operations.flatMap((o) => {
            const b = o.booking;
            return b?.resourceEntity === `northstar.app:entity.${several_units_js_1.KIND}`
                ? [[String(b.operation), String(o.operationId).split('.').at(-1)]]
                : [];
        });
        const op = Object.fromEntries(own);
        const kind = await w.create(several_units_js_1.KIND, { name: 'Small' });
        for (const [k, pump] of s.pumps.entries())
            await w.press(op.addMember, {
                ...(await w.onRecord(several_units_js_1.KIND, kind)),
                arguments: {
                    resourceId: pump,
                    membershipRevision: k,
                    reason: 'Small',
                },
            });
        const from = '2027-06-10T09:00', to = '2027-06-12T09:00';
        await w.clock('2027-06-01T09:00');
        const alder = await (await s.order(await w.party('Alder'))).unit(from, to);
        const birkOrder = await s.order(await w.party('Birk'));
        const ask = async (quantity, unit) => w.tried(op.hold, {
            ...(await w.onRecord(several_units_js_1.UNIT, unit)),
            arguments: {
                resourceId: kind,
                quantity,
                interval: { kind: 'time', start: from, end: to },
            },
        });
        await alder.move('agree');
        await alder.hold(s.pumps[0]);
        await alder.confirm();
        const birk = await birkOrder.unit(from, to);
        await birk.move('agree');
        const three = await ask('3', birk.line);
        strict_1.default.match(three, /booking\.classCapacityTaken/u);
        strict_1.default.equal(await ask('2', birk.line), 'succeeded');
        // None is left, by kind or by name.
        const cedar = await birkOrder.unit(from, to);
        await cedar.move('agree');
        strict_1.default.match(await ask('1', cedar.line), /booking\./u);
        await strict_1.default.rejects(cedar.hold(s.pumps[1]), /booking\./u);
    });
});
