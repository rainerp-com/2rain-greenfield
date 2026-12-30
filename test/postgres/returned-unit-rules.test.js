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
// postgres-suite: postgres-547 (estimate 247 s)
/**
 * GREEN-TAG-1 on the configured company, without a browser: what a returned
 * unit's circle must never do. A unit bookable while its check is open, a
 * release past a failed question that must pass, two checks from one return,
 * a repair that lets go of what another record holds, and a step whose opened
 * record is refused.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importStar(require("node:test"));
const returned_unit_world_js_1 = require("../helpers/returned-unit-world.js");
let opened;
const shared = () => (opened ??= (0, returned_unit_world_js_1.returnedUnitWorld)('returned-unit-rules'));
(0, node_test_1.after)(async () => {
    await (await opened)?.world.close().catch(() => undefined);
});
const refusal = (run) => run.then(() => null, (error) => error);
const QUESTIONS = [
    ['Brakes hold', true],
    ['No oil leaks', true],
    ['Paint is clean', false],
];
/** A unit of a kind with three questions, out with a customer. */
async function out(code) {
    const w = await shared();
    const make = await w.setting(code);
    const kind = await w.kind(`Kind ${code}`, QUESTIONS);
    const unit = (await make.unit(`Loader ${code}`, { kind })).recordId;
    const name = `Rental ${code}`;
    const { rental, booking } = await w.rentOut(make, unit, name);
    /** A move with a linked step, reviewed and confirmed as a person does. */
    const press = async (type, record, action) => w.confirm(type, action, await w.review(type, record, action));
    return { w, make, unit, name, rental, booking, press };
}
(0, node_test_1.default)('a return opens one check with the questions of the kind and puts the unit out of booking, once', async () => {
    const { w, unit, name, rental, booking } = await out('A');
    const { world, TYPES, CHECK } = w;
    const revision = (await world.read(TYPES.rental, rental)).revision;
    const key = (0, node_crypto_1.randomUUID)();
    const first = await w.press(rental, 'return', booking, key, revision);
    strict_1.default.ok(first.opened, 'the return opened nothing');
    strict_1.default.equal(await w.state(TYPES.unit, unit), 'in_repair');
    strict_1.default.equal(await w.state(CHECK, first.opened), 'being_checked');
    strict_1.default.deepEqual((await w.linesOf(w.LINES, first.opened)).map((row) => Object.entries(row.values)
        .filter(([id]) => /_(question|must_pass)$/u.test(id))
        .sort(([a], [b]) => b.localeCompare(a))
        .map(([, value]) => value)), QUESTIONS.map((question) => [...question]));
    // The same request again answers the same; a second press is refused.
    const again = await w.press(rental, 'return', booking, key, revision);
    strict_1.default.equal(again.opened, first.opened);
    strict_1.default.ok(await refusal(w.press(rental, 'return', booking)));
    strict_1.default.equal((await w.named(CHECK, name)).length, 1, 'one return opened two checks');
});
(0, node_test_1.default)('two presses of one return at the same moment open one check', async () => {
    const { w, name, rental, booking } = await out('B');
    const revision = (await w.world.read(w.TYPES.rental, rental)).revision;
    const results = await Promise.allSettled([
        w.press(rental, 'return', booking, (0, node_crypto_1.randomUUID)(), revision),
        w.press(rental, 'return', booking, (0, node_crypto_1.randomUUID)(), revision),
    ]);
    strict_1.default.equal(results.filter((one) => one.status === 'fulfilled').length, 1);
    strict_1.default.equal((await w.named(w.CHECK, name)).length, 1);
});
(0, node_test_1.default)('a return whose check cannot be opened is refused in words and changes nothing', async () => {
    const { w, unit, name, rental, booking } = await out('C');
    const { TYPES, CHECK } = w;
    for (const [permission, part] of [
        [`${CHECK}_create`, 'add one'],
        [`${CHECK}_action_start_check`, 'make its first move, “Start check”'],
    ]) {
        const refused = await w.without(permission, () => refusal(w.press(rental, 'return', booking)));
        strict_1.default.equal(refused?.message, `Return Fleet unit was not recorded, because it also opens a Unit checks record and that was refused. You need permission to ${part}. Nothing was changed.`);
        // Still out, and no check.
        strict_1.default.equal(await w.state(TYPES.unit, unit), 'available');
        strict_1.default.equal((await w.named(CHECK, name)).length, 0);
    }
    strict_1.default.ok((await w.press(rental, 'return', booking)).opened);
});
(0, node_test_1.default)('a check releases the unit only when every question that must pass has a good answer', async () => {
    const { w, unit, name, rental, booking, press } = await out('D');
    const { TYPES, CHECK } = w;
    const check = (await w.press(rental, 'return', booking)).opened;
    strict_1.default.equal((await refusal(press(CHECK, check, 'ready')))?.message, 'Ready is not possible now. line 1 (Brakes hold) is Open, line 2 (No oil leaks) is Open. Stage must be Pass or Not applicable. Nothing was changed.');
    await w.answer(w.LINES, check, ['pass', 'fail']);
    for (const [action, label] of [
        ['ready', 'Ready'],
        ['usable_with_a_note', 'Usable with a note'],
    ])
        strict_1.default.equal((await refusal(press(CHECK, check, action)))?.message, `${label} is not possible now. line 2 (No oil leaks) is Fail. Stage must be Pass or Not applicable. Nothing was changed.`);
    strict_1.default.equal(await w.state(TYPES.unit, unit), 'in_repair', 'the unit was released past a failed question');
    strict_1.default.equal(await w.state(CHECK, check), 'being_checked');
    // By hand the unit does not come back either: the check holds it.
    strict_1.default.equal((await refusal(w.move(TYPES.unit, unit, 'back_in_service')))?.message, `Loader D stays as it is: Unit checks ${name} still holds it. Finish that first, or archive it if nothing on it is left to do. Nothing was changed.`);
    await w.answer(w.LINES, check, [undefined, 'not_applicable_after_fail']);
    await press(CHECK, check, 'ready');
    strict_1.default.equal(await w.state(TYPES.unit, unit), 'available');
});
(0, node_test_1.default)('not usable opens one repair with what failed; the repair waits for its own work and lets go of its own hold only', async () => {
    const { w, make, unit, name, rental, booking, press } = await out('E');
    const { TYPES, CHECK } = w;
    const check = (await w.press(rental, 'return', booking)).opened;
    await w.answer(w.LINES, check, ['fail', 'pass', 'fail']);
    // One stage only stops bookings, and “Not usable” has no step of its own:
    // the repair it opens takes the unit over, which is said before the yes.
    strict_1.default.deepEqual(await w.warnings(CHECK, check, 'not_usable'), [
        'The Jobs record it opens then has Fleet units Loader E, and this record no longer has it.',
    ]);
    const repair = (await w.move(CHECK, check, 'not_usable')).opened.recordId;
    strict_1.default.match((await refusal(w.move(TYPES.unit, unit, 'back_in_service')))?.message ?? '', /^Loader E stays as it is: Jobs Rental E still holds it\./u, 'the check keeps the unit, or the repair does not have it');
    strict_1.default.equal(await w.state(CHECK, check), 'not_usable');
    strict_1.default.equal(await w.state(TYPES.job, repair), 'unit_in_repair');
    strict_1.default.equal(await w.state(TYPES.unit, unit), 'in_repair');
    strict_1.default.ok(await refusal(w.move(CHECK, check, 'not_usable')));
    strict_1.default.equal((await w.named(TYPES.job, name)).length, 1);
    strict_1.default.deepEqual((await w.linesOf(w.FINDINGS, repair)).map((row) => Object.entries(row.values).find(([id]) => id.endsWith('_finding'))?.[1]), ['Brakes hold', 'Paint is clean']);
    // A second record takes hold of the same unit.
    const other = (await make.job('Job E2', unit)).recordId;
    await w.move(TYPES.job, other, 'open');
    await press(TYPES.job, other, 'take_unit_in');
    const finish = () => press(TYPES.job, repair, 'return_unit_to_service');
    // Work is planned while the unit is in; what is asked for has to be taken.
    const line = await w.world.create(`${TYPES.job}_lines`, { line_number: '1', description: 'Seals', quantity: '2', charge: '0' }, { parent: repair, product: make.item });
    strict_1.default.equal((await refusal(finish()))?.message, `Return unit to service is not possible now. ${name} waits for its lines: line 1 (SKU-E) has 2 not taken from stock. Nothing was changed.`);
    await w.world.invoke(`${TYPES.job}_lines_archive`, {
        recordId: line.recordId,
        expectedRevision: line.revision,
    });
    strict_1.default.equal((await refusal(finish()))?.message, 'Return unit to service is not possible now. line 1 (Brakes hold) is Open, line 2 (Paint is clean) is Open. Stage must be Pass. Nothing was changed.');
    await w.answer(w.FINDINGS, repair, ['pass', 'pass']);
    await finish();
    strict_1.default.equal(await w.state(TYPES.job, repair), 'closed');
    strict_1.default.equal(await w.state(TYPES.unit, unit), 'in_repair', 'the repair let go of what another record holds');
    // Finished work takes no more lines.
    strict_1.default.equal((await refusal(w.world.create(`${TYPES.job}_lines`, { line_number: '2', description: 'Late', quantity: '1', charge: '0' }, { parent: repair, product: make.item })))?.code, 'MODULE_OPERATION_PRECONDITION_REFUSED');
    await press(TYPES.job, other, 'return_unit_to_service');
    strict_1.default.equal(await w.state(TYPES.unit, unit), 'available');
});
(0, node_test_1.default)('usable with a note opens a repair that holds nothing, and the noted unit is checked again when it comes back', async () => {
    const { w, make, unit, name, rental, booking, press } = await out('F');
    const { TYPES, CHECK } = w;
    const check = (await w.press(rental, 'return', booking)).opened;
    await w.answer(w.LINES, check, ['pass', 'pass', 'fail']);
    await press(CHECK, check, 'usable_with_a_note');
    const [repair, ...more] = await w.named(TYPES.job, name);
    strict_1.default.equal(more.length, 0);
    strict_1.default.equal(await w.state(TYPES.job, repair.recordId), 'open');
    strict_1.default.equal(await w.state(TYPES.unit, unit), 'usable_with_a_note');
    const second = await w.rentOut(make, unit, 'Rental F2', 10);
    const again = (await w.atClock(30, () => w.press(second.rental, 'return', second.booking))).opened;
    strict_1.default.equal(await w.state(CHECK, again), 'being_checked');
    strict_1.default.equal(await w.state(TYPES.unit, unit), 'in_repair');
});
