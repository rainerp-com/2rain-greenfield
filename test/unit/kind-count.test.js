"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * KIND-COUNT-1: what the setting writes, what the compiler refuses, and that a
 * design without it stays as it was. The first case was red before the packet,
 * in the words of the refusal ("also reserved by quantity through a group").
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const booking_js_1 = require("../../packages/canonical-model/src/booking.js");
const booking_js_2 = require("../../packages/canonical-model/src/booking.js");
const reader_rungs_js_1 = require("../../packages/canonical-model/src/reader-rungs.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const booking_slot_kind_js_1 = require("../../packages/customization/src/booking-slot-kind.js");
const kind_count_steps_js_1 = require("../helpers/kind-count-steps.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const several_units_steps_js_1 = require("../helpers/several-units-steps.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const compose = (steps) => (0, three_in_one_setup_js_1.tryStepsOn)(JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8')), steps);
const accepted = (steps) => {
    const made = compose(steps);
    strict_1.default.deepEqual(made.failed, []);
    return made.authored;
};
const bookings = (authored, slot) => authored.operations.flatMap((o) => {
    const b = o.booking;
    return o.lifecycle !== 'retired' && b?.slotId === slot
        ? [String(b.operation)]
        : [];
});
(0, node_test_1.default)('a line asks for stock by kind and books it by name', () => {
    const authored = accepted((0, kind_count_steps_js_1.KIND_STEPS)('stop'));
    strict_1.default.deepEqual(bookings(authored, `${several_units_steps_js_1.SLOT}_kind`).sort(), [
        'cancel',
        'changeCount',
        'changeInterval',
        'chooseUnit',
        'confirm',
        'hold',
    ]);
    const start = authored.operations.find((o) => o.booking?.slotId === several_units_steps_js_1.SLOT &&
        o.booking.operation === 'start');
    strict_1.default.ok(start.booking.stock, 'the hand-over still moves stock');
    // How many are free is a right of its own, which nobody has by itself.
    strict_1.default.deepEqual(authored.permissions
        .filter((p) => p.permissionId === `${proof_names_js_1.N}permission.${several_units_steps_js_1.KIND}_availability`)
        .map((p) => [p.label, p.byNameOnly]), [['See Kinds availability', true]]);
});
(0, node_test_1.default)('the same for things that are no stock, in another trade', () => {
    const authored = accepted(kind_count_steps_js_1.JIG_STEPS);
    strict_1.default.ok(bookings(authored, `${kind_count_steps_js_1.JIG_SLOT}_kind`).includes('chooseUnit'));
});
(0, node_test_1.default)('a design that does not ask by kind keeps its bytes and its reader', () => {
    const needs = (steps) => JSON.stringify((0, three_in_one_setup_js_1.threeInOneInitial)(steps).compiled).includes(`"minimumVersion":${String(booking_js_1.BOOKING_KIND_OPERATION_READER)}`);
    strict_1.default.ok(!JSON.stringify(accepted(kind_count_steps_js_1.BEFORE_KINDS)).includes('chooseUnit'));
    strict_1.default.equal(needs(kind_count_steps_js_1.BEFORE_KINDS), false);
    strict_1.default.equal(needs((0, kind_count_steps_js_1.KIND_STEPS)('warn')), true);
    strict_1.default.ok(booking_js_1.BOOKING_KIND_OPERATION_READER <= reader_rungs_js_1.OPERATION_READER_MAXIMUM);
});
(0, node_test_1.default)('stop or warn is asked, never chosen for the company', () => {
    const [target] = (0, index_js_1.slotKindTargets)(accepted(kind_count_steps_js_1.BEFORE_KINDS));
    strict_1.default.throws(() => (0, index_js_1.draftSlotKind)([target], {
        action: 'askByKind',
        slotId: several_units_steps_js_1.SLOT,
        kind: (0, proof_names_js_1.entity)(several_units_steps_js_1.KIND),
    }));
    const stop = accepted((0, kind_count_steps_js_1.KIND_STEPS)('stop'));
    const [now] = (0, index_js_1.slotKindTargets)(stop);
    strict_1.default.deepEqual(now.byKind, {
        kind: (0, proof_names_js_1.entity)(several_units_steps_js_1.KIND),
        kindLabel: 'Kinds',
        short: 'stop',
        countsFrom: kind_count_steps_js_1.EXPECTED,
    });
    strict_1.default.match((0, index_js_1.slotKindSentence)(now), /no longer fits is refused/u);
    const warn = accepted([...(0, kind_count_steps_js_1.KIND_STEPS)('stop'), (0, kind_count_steps_js_1.askByKind)('warn')]);
    strict_1.default.match((0, booking_slot_kind_js_1.slotKindChangeSentences)(stop, warn).join(' '), /made all the same: the page says before the yes how many are free/u);
    strict_1.default.deepEqual((0, booking_slot_kind_js_1.slotKindChangeSentences)(warn, warn), []);
});
(0, node_test_1.default)('taken off again, nothing new is asked for and what was asked is still served', () => {
    const steps = (0, kind_count_steps_js_1.KIND_STEPS)('stop');
    const authored = accepted([...steps, kind_count_steps_js_1.NO_MORE_BY_KIND]);
    strict_1.default.deepEqual(bookings(authored, `${several_units_steps_js_1.SLOT}_kind`).sort(), [
        'cancel',
        'changeCount',
        'changeInterval',
        'chooseUnit',
        'confirm',
        'hold',
    ]);
    strict_1.default.equal((0, index_js_1.slotKindTargets)(authored)[0].byKind, undefined);
    accepted([...steps, kind_count_steps_js_1.NO_MORE_BY_KIND, (0, kind_count_steps_js_1.askByKind)('warn')]);
});
(0, node_test_1.default)('a kind that keeps its own picks still has no stock', () => {
    const stock = (0, kind_count_steps_js_1.KIND_STEPS)('stop').find((s) => !several_units_steps_js_1.NO_STOCK_STEPS.includes(s));
    const { failed } = compose([...several_units_steps_js_1.NO_STOCK_STEPS, ...several_units_steps_js_1.kinds, stock]);
    strict_1.default.deepEqual(failed.map(({ name }) => name), [stock.name]);
});
(0, node_test_1.default)('the compiler refuses a pick that names another role or another day', () => {
    const authored = accepted((0, kind_count_steps_js_1.KIND_STEPS)('stop'));
    const choose = (change) => {
        const copy = structuredClone(authored);
        const op = copy.operations.find((o) => o.booking?.operation === 'chooseUnit');
        change(op.booking);
        return (0, booking_js_2.bookingDeclarationProblem)((0, three_in_one_setup_js_1.normalized)(copy));
    };
    strict_1.default.equal(choose(() => undefined), undefined);
    for (const wrong of [
        (b) => {
            b.names = { ...b.names, slotId: `${several_units_steps_js_1.SLOT}_other` };
        },
        (b) => {
            b.memberEntity = (0, proof_names_js_1.entity)(several_units_steps_js_1.UNIT);
        },
        (b) => {
            b.countsFrom = `${several_units_steps_js_1.SLOT}`;
        },
    ])
        strict_1.default.match(String(choose(wrong)), /_kind_choose$/u);
    strict_1.default.throws(() => choose((b) => {
        delete b.names;
    }));
});
(0, node_test_1.default)('the asking follows its role, whatever changes there later', () => {
    const [ask] = (0, kind_count_steps_js_1.KIND_STEPS)('stop').slice(-1);
    // The stages are limited, and the dates may be changed, after the asking.
    const late = accepted([
        ...kind_count_steps_js_1.BEFORE_KINDS.filter((s) => s.name !== 'Only an agreed unit books'),
        ask,
        ...kind_count_steps_js_1.BEFORE_KINDS.filter((s) => s.name === 'Only an agreed unit books'),
        {
            name: 'The dates of a booking can be changed',
            draft: (authored) => (0, index_js_1.draftSlotDates)((0, index_js_1.slotDatesTargets)(authored), {
                action: 'allowDates',
                slotId: several_units_steps_js_1.SLOT,
            }),
        },
    ]);
    const op = (authored, verb, slot) => authored.operations.find((o) => o.booking?.operation === verb &&
        o.booking.slotId === slot);
    for (const verb of ['hold', 'confirm', 'changeInterval'])
        strict_1.default.deepEqual(op(late, verb, `${several_units_steps_js_1.SLOT}_kind`).precondition, op(late, verb, several_units_steps_js_1.SLOT).precondition, verb);
    strict_1.default.equal(op(late, 'hold', `${several_units_steps_js_1.SLOT}_kind`).booking.releaseOutsideStates, true);
    const page = late.surfaces.find((s) => s.surfaceId === `${proof_names_js_1.N}surface.${several_units_steps_js_1.UNIT}_detail`);
    const labels = page.composition.actions.map((a) => a.label);
    strict_1.default.equal(labels.filter((l) => / by kind$/u.test(l)).length, 5);
    // Written apart by hand, the release is refused.
    const apart = structuredClone(late);
    delete op(apart, 'hold', `${several_units_steps_js_1.SLOT}_kind`).booking
        .releaseOutsideStates;
    strict_1.default.match(String((0, booking_js_2.bookingDeclarationProblem)((0, three_in_one_setup_js_1.normalized)(apart))), /_kind/u);
});
