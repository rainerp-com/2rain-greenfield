"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// STORAGE-RETIRE-2 (review F4): the retired-plan cache evicts the least
// recently used entry, never more than its bound after a check, and never
// while one check walks the plans (so more plans than the bound do not turn
// every lookup into a miss).
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const module_storage_materializer_js_1 = require("../../packages/postgres-provider/src/module-storage-materializer.js");
(0, node_test_1.default)('the retired-plan cache evicts the least recently used entry, down to its bound', () => {
    const cache = new module_storage_materializer_js_1.RetiredPlanCache(2);
    cache.set('a', 'A');
    cache.set('b', 'B');
    strict_1.default.equal(cache.get('a'), 'A'); // a is now the most recent
    cache.set('c', 'C');
    strict_1.default.equal(cache.size, 3, 'an entry was evicted in the middle of a check');
    cache.trim();
    strict_1.default.equal(cache.size, 2);
    strict_1.default.equal(cache.get('b'), undefined, 'the least recently used entry was kept');
    strict_1.default.equal(cache.get('a'), 'A', 'a recently used entry was evicted');
    strict_1.default.equal(cache.get('c'), 'C');
});
(0, node_test_1.default)('walking more plans than the bound in one order misses only the excess', () => {
    const cache = new module_storage_materializer_js_1.RetiredPlanCache(4);
    const plans = [0, 1, 2, 3, 4, 5].map(String);
    const walk = () => {
        let misses = 0;
        for (const plan of plans) {
            if (cache.get(plan) === undefined) {
                misses += 1;
                cache.set(plan, Number(plan));
            }
        }
        cache.trim();
        return misses;
    };
    strict_1.default.equal(walk(), 6);
    for (let check = 0; check < 3; check += 1)
        strict_1.default.ok(walk() <= 2, 'a walk past the bound missed on every lookup');
    strict_1.default.equal(cache.size, 4);
});
