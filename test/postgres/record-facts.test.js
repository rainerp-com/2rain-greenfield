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
// postgres-suite: postgres-315 (estimate 357 s)
/**
 * FACTS-1 on the configured company, without a browser: what an action waits
 * for is decided for everybody, and told in figures, counts and names only to
 * a person who may read them.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importStar(require("node:test"));
const returned_unit_world_js_1 = require("../helpers/returned-unit-world.js");
const time_clock_world_js_1 = require("../helpers/time-clock-world.js");
let opened;
const shared = () => (opened ??= (0, returned_unit_world_js_1.returnedUnitWorld)('record-facts'));
(0, node_test_1.after)(async () => {
    await (await opened)?.world.close().catch(() => undefined);
});
const refusal = (run) => run.then(() => null, (error) => error.message);
(0, node_test_1.default)('what a repair still waits for is told in figures and names only to who may read them', async () => {
    const w = await shared();
    const { job, unit } = w.TYPES;
    const make = await w.setting('L1');
    const loader = (await make.unit('Loader L1')).recordId;
    const repair = (await make.job('Job L1', loader)).recordId;
    await w.move(job, repair, 'open');
    await w.confirm(job, 'take_unit_in', await w.review(job, repair, 'take_unit_in'));
    strict_1.default.equal(await w.state(unit, loader), 'in_repair');
    const line = await w.world.create(`${job}_lines`, { line_number: '1', description: 'Seals', quantity: '2', charge: '0' }, { parent: repair, product: make.item });
    const press = async () => refusal(w.confirm(job, 'return_unit_to_service', await w.review(job, repair, 'return_unit_to_service')));
    const refused = (fact) => `Return unit to service is not possible now. ${fact} Nothing was changed.`;
    strict_1.default.equal(await press(), refused('Job L1 waits for its lines: line 1 (SKU-L1) has 2 not taken from stock.'));
    // The item alone is hidden: the figure stays, without a name.
    strict_1.default.equal(await w.without('item_read', press), refused('Job L1 waits for its lines: line 1 has 2 not taken from stock.'), 'an item was named to a person who may not read items');
    for (const permission of [
        `${job}_lines_read`,
        `${job}_lines_stock_slip_read`,
    ])
        strict_1.default.equal(await w.without(permission, press), refused('Job L1 waits for its lines: something is still to be taken from stock or put back. You cannot see which.'), `a figure was told without ${permission}`);
    strict_1.default.equal(await w.state(job, repair), 'unit_in_repair');
    await w.world.invoke(`${job}_lines_archive`, {
        recordId: line.recordId,
        expectedRevision: line.revision,
    });
    // A re-check that is open: which one, only to who may read them.
    await w.world.create(`${job}_findings`, { line_number: '1', finding: 'Brakes hold' }, { parent: repair });
    strict_1.default.equal(await press(), refused('line 1 (Brakes hold) is Open. Stage must be Pass.'));
    strict_1.default.equal(await w.without(`${job}_findings_read`, press), refused('Job L1 waits for its lines, which you cannot see. Stage must be Pass.'), 'a line’s answer was told to a person who may not read the lines');
    await w.answer(w.FINDINGS, repair, ['pass']);
    strict_1.default.equal(await press(), null);
    strict_1.default.equal(await w.state(job, repair), 'closed');
});
(0, node_test_1.default)('how many people are clocked in is told only to who may read the time', async () => {
    const w = await shared();
    const { job } = w.TYPES;
    const make = await w.setting('L2');
    const loader = (await make.unit('Loader L2')).recordId;
    const repair = (await make.job('Job L2', loader)).recordId;
    await w.move(job, repair, 'open');
    await w.confirm(job, 'take_unit_in', await w.review(job, repair, 'take_unit_in'));
    const t = await (0, time_clock_world_js_1.timeWorld)('record-facts-clocks', undefined, w.world);
    for (const who of [t.ana, t.ben]) {
        await t.link(who);
        await t.clockIn(who, job, repair);
    }
    const press = async () => refusal(w.confirm(job, 'return_unit_to_service', await w.review(job, repair, 'return_unit_to_service')));
    strict_1.default.match(String(await press()), /2 people are still clocked in on Job L2\./u);
    const hidden = String(await w.without((0, time_clock_world_js_1.ENTRIES_PERMISSION)(job).split(':permission.')[1], press));
    strict_1.default.match(hidden, /Someone is still clocked in on Job L2\./u, 'how many people work on a job was told to a person who may not read its time');
    strict_1.default.doesNotMatch(hidden, /2 people/u);
    // The last test: it closes the world with its own connections.
    await t.close();
});
