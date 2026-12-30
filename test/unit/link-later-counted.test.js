"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * LINK-SET-LATER S3, C2: what other documents count of a record's lines, net of
 * what came back: 12 delivered and 5 back leaves 7, 12 and 12 nothing. What a
 * document gives back is stored below zero (0149, `progress_allocations_sign`).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const link_rests_js_1 = require("../../packages/postgres-provider/src/link-rests.js");
const N = 'northstar.app:';
const link = (id, more = {}) => ({
    link: {
        id: `${N}link.${id}`,
        measureId: `${N}measure.delivered`,
        targetHeaderType: `${N}entity.${id}`,
        ...more,
    },
});
const catalog = [
    { progress: { action: 'apply', links: [link('delivery')] } },
    { progress: { action: 'undo', links: [link('delivery')] } },
    { progress: { action: 'apply', links: [link('back', { kind: 'reduce' })] } },
    { progress: { action: 'floor', measures: [] } },
    {},
];
const row = (id, line, on, amount) => ({
    link: `${N}link.${id}`,
    measure: `${N}measure.delivered`,
    line,
    on,
    amount: `${amount}.000000000000000000`,
});
const named = (...rows) => (0, link_rests_js_1.countedFor)(catalog, rows).map(({ how, entityId, recordId }) => [
    how,
    entityId,
    recordId,
]);
const delivery = ['counted', `${N}entity.delivery`, 'D-1'];
(0, node_test_1.default)('12 delivered and 5 back leaves 7; 12 and 12 nothing', () => {
    const out = row('delivery', 'line-1', 'D-1', '12');
    strict_1.default.deepEqual(named(out), [delivery]);
    strict_1.default.deepEqual(named(out, row('back', 'line-1', 'B-1', '-5')), [delivery]);
    strict_1.default.deepEqual(named(out, row('back', 'line-1', 'B-1', '-12')), []);
    // 10 is ten, not one.
    strict_1.default.deepEqual(named(row('delivery', 'line-1', 'D-1', '10'), row('back', 'line-1', 'B-1', '-1')), [delivery]);
});
(0, node_test_1.default)('what came back of one line gives nothing back of another', () => {
    strict_1.default.deepEqual(named(row('delivery', 'line-1', 'D-1', '12'), row('back', 'line-2', 'B-1', '-12')), [delivery]);
});
(0, node_test_1.default)('a way of counting that is gone from the design still counts', () => {
    strict_1.default.deepEqual(named(row('older', 'line-1', 'D-9', '2')), [
        ['counted', undefined, undefined],
    ]);
});
