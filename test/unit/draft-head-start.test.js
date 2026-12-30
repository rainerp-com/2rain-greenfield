"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_async_hooks_1 = require("node:async_hooks");
const node_test_1 = __importDefault(require("node:test"));
const draft_head_start_js_1 = require("../../apps/api/src/draft-head-start.js");
// CUSTOMIZE-OPEN-1: what a save does first is done while the author fills in
// the form: once per live release, never in the way of a draft or a page.
const settled = () => new Promise((resolve) => setTimeout(resolve, 5));
(0, node_test_1.default)('CUSTOMIZE-OPEN-1: one head start per live release, outside the request that asked', async () => {
    const request = new node_async_hooks_1.AsyncLocalStorage();
    const ran = [];
    const headStart = (0, draft_head_start_js_1.draftHeadStart)({
        run: (task) => task(),
        idle: () => true,
        delayMilliseconds: 0,
    });
    const open = (release) => request.run('a request', () => headStart.start(release, () => {
        ran.push([release, request.getStore()]);
        return Promise.resolve();
    }));
    open('one');
    strict_1.default.deepEqual(ran, [], 'the page waited for the head start');
    open('one');
    open('two');
    await settled();
    open('one');
    await settled();
    strict_1.default.deepEqual(ran, [
        ['one', undefined],
        ['two', undefined],
    ]);
});
(0, node_test_1.default)('CUSTOMIZE-OPEN-1: a head start that met a draft is tried at the next opening', async () => {
    let idle = false;
    let ran = 0;
    const headStart = (0, draft_head_start_js_1.draftHeadStart)({
        run: (task) => task(),
        idle: () => idle,
        delayMilliseconds: 0,
    });
    const open = async () => {
        headStart.start('one', () => {
            ran++;
            return Promise.resolve();
        });
        await settled();
    };
    await open();
    strict_1.default.equal(ran, 0, 'a head start ran beside a draft');
    idle = true;
    await open();
    strict_1.default.equal(ran, 1);
    await open();
    strict_1.default.equal(ran, 1);
});
(0, node_test_1.default)('BATCH-257: a head start that failed is not tried again for that release, and is logged once', async (t) => {
    const log = t.mock.method(console, 'error', () => undefined);
    const ran = [];
    const headStart = (0, draft_head_start_js_1.draftHeadStart)({
        run: (task) => task(),
        idle: () => true,
        delayMilliseconds: 0,
    });
    const open = async (release) => {
        headStart.start(release, () => {
            ran.push(release);
            return release === 'broken'
                ? Promise.reject(new Error('Customer A, 12 High Street'))
                : Promise.resolve();
        });
        await settled();
    };
    await open('broken');
    await open('broken');
    // More releases than are remembered as started, and the failed one again.
    const later = Array.from({ length: 9 }, (_, index) => `later ${index}`);
    for (const release of later)
        await open(release);
    await open('broken');
    strict_1.default.deepEqual(ran, ['broken', ...later], 'a head start that failed was tried again');
    strict_1.default.deepEqual(log.mock.calls.map((call) => call.arguments), [['CUSTOMIZE_HEAD_START_FAILED']]);
});
(0, node_test_1.default)('CUSTOMIZE-OPEN-1: closing the drafting service drops a head start that has not begun', async () => {
    let ran = 0;
    const headStart = (0, draft_head_start_js_1.draftHeadStart)({
        run: (task) => task(),
        idle: () => true,
        delayMilliseconds: 0,
    });
    headStart.start('one', () => {
        ran++;
        return Promise.resolve();
    });
    headStart.stop();
    await settled();
    strict_1.default.equal(ran, 0);
});
