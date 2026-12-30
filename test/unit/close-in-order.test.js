"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_test_1 = __importDefault(require("node:test"));
const strict_1 = __importDefault(require("node:assert/strict"));
const close_in_order_js_1 = require("../helpers/close-in-order.js");
// OWNER-JOURNEYS-4 (ruling 6): a close step that throws at once (as a
// directory removal or a close that fails before returning a promise can)
// is collected like a rejected one; every later step still runs.
(0, node_test_1.default)('closeInOrder collects a step that throws at once and runs the rest', async () => {
    const ran = [];
    const failures = await (0, close_in_order_js_1.closeInOrder)([
        () => {
            ran.push('throws at once');
            throw new Error('closed badly at once');
        },
        async () => {
            ran.push('rejects');
            throw new Error('closed badly later');
        },
        () => {
            ran.push('closes');
        },
    ]);
    strict_1.default.deepEqual(ran, ['throws at once', 'rejects', 'closes']);
    strict_1.default.deepEqual(failures.map((failure) => failure.message), ['closed badly at once', 'closed badly later']);
});
// BOOKED-STAGES-1 (review round 2): a control once stood still for half an
// hour, most likely in a close. A step that never ends is named and left.
(0, node_test_1.default)('closeInOrder names a step that never ends and runs the rest', async () => {
    const ran = [];
    const failures = await (0, close_in_order_js_1.closeInOrder)([
        { closing: 'the database pool', close: () => new Promise(() => { }) },
        () => new Promise(() => { }),
        () => {
            ran.push('closes');
        },
    ], 20);
    strict_1.default.deepEqual(ran, ['closes']);
    strict_1.default.deepEqual(failures.map((failure) => failure.message), [
        'The fixture waited 0.02 s to close the database pool and went on.',
        'The fixture waited 0.02 s to close step 2 and went on.',
    ]);
});
