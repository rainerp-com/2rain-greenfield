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
// postgres-suite: postgres-188 (estimate 436 s)
/**
 * GREEN-TAG-1 (review round 2) on the configured company, without a browser:
 * what happens at one moment. A part asked for while its repair is released,
 * and a record opened by a move, each also with one connection and nothing to
 * spare.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importStar(require("node:test"));
const pool_of_one_js_1 = require("../helpers/pool-of-one.js");
const returned_unit_world_js_1 = require("../helpers/returned-unit-world.js");
let opened;
const shared = () => (opened ??= (0, returned_unit_world_js_1.returnedUnitWorld)('returned-unit-moment'));
(0, node_test_1.after)(async () => {
    await (await opened)?.world.close().catch(() => undefined);
});
/** A unit of a kind with one question, out with a customer. */
async function out(code) {
    const w = await shared();
    const make = await w.setting(code);
    const kind = await w.kind(`Kind ${code}`, [['Brakes hold', true]]);
    const unit = (await make.unit(`Loader ${code}`, { kind })).recordId;
    const name = `Rental ${code}`;
    return { w, make, unit, name, ...(await w.rentOut(make, unit, name)) };
}
/** A repair whose own work is settled, reviewed for its release. */
async function repaired(code) {
    const one = await out(code);
    const { w, make, rental, booking } = one;
    const { TYPES, CHECK } = w;
    const check = (await w.press(rental, 'return', booking)).opened;
    await w.answer(w.LINES, check, ['fail']);
    const repair = (await w.move(CHECK, check, 'not_usable')).opened.recordId;
    await w.answer(w.FINDINGS, repair, ['pass']);
    const reviewed = await w.review(TYPES.job, repair, 'return_unit_to_service');
    return {
        ...one,
        repair,
        release: () => w.confirm(TYPES.job, 'return_unit_to_service', reviewed),
        ask: () => w.world.create(`${TYPES.job}_lines`, { line_number: '1', description: 'Seals', quantity: '2', charge: '0' }, { parent: repair, product: make.item }),
    };
}
(0, node_test_1.default)('a part asked for at the moment of the release is refused, or the release is', async () => {
    const together = (runs) => Promise.allSettled(runs());
    for (const [code, one, askFirst] of [
        ['G1', false, false],
        ['G2', false, true],
        ['G3', true, false],
        ['G4', true, true],
    ]) {
        const { w, unit, repair, release, ask } = await repaired(code);
        const { TYPES } = w;
        const both = () => together(() => askFirst ? [ask(), release()] : [release(), ask()]);
        const results = one
            ? await (0, pool_of_one_js_1.onPoolOfOne)('a release and a part asked for', both)
            : await both();
        const [asked, released] = askFirst ? results : [...results].reverse();
        const wins = results.filter((r) => r.status === 'fulfilled');
        strict_1.default.equal(wins.length, 1, `not exactly one of the release and the part won (${code}): ${JSON.stringify(results)}`);
        strict_1.default.deepEqual([
            await w.state(TYPES.job, repair),
            await w.state(TYPES.unit, unit),
            (await w.linesOf(`${TYPES.job}_lines`, repair)).length,
        ], released.status === 'fulfilled'
            ? ['closed', 'available', 0]
            : ['unit_in_repair', 'in_repair', 1], `${code}: ${asked.status}`);
    }
});
(0, node_test_1.default)('a record opened by a move asks for no second connection, alone or six at once', async () => {
    const checks = [];
    for (const code of ['H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'H7']) {
        const { w, name, unit, rental, booking } = await out(code);
        const check = (await w.press(rental, 'return', booking)).opened;
        await w.answer(w.LINES, check, ['fail']);
        checks.push({ w, name, unit, check });
    }
    const press = ({ w, check }) => w.move(w.CHECK, check, 'not_usable');
    const [alone, ...others] = checks;
    strict_1.default.ok((await (0, pool_of_one_js_1.onPoolOfOne)('Not usable', () => press(alone))).opened);
    const six = await (0, pool_of_one_js_1.pressedTogether)('six checks at one moment', () => others.map(press));
    strict_1.default.equal(new Set(six.map((one) => one.opened.recordId)).size, 6);
    for (const { w, name, unit } of checks) {
        const jobs = await w.named(w.TYPES.job, name);
        strict_1.default.equal(jobs.length, 1);
        strict_1.default.equal(await w.state(w.TYPES.job, jobs[0].recordId), 'unit_in_repair');
        strict_1.default.equal(await w.state(w.TYPES.unit, unit), 'in_repair');
    }
});
