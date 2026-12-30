"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.share = exports.FILES = exports.RATCHET = void 0;
exports.pairSays = pairSays;
exports.setSays = setSays;
exports.answeredOrders = answeredOrders;
/**
 * PAIRS-1: the ratchet. `part-pairs.json` holds what every pair of parts did,
 * in both orders: refused, with the sentence, or at work in one of the sets.
 * A set is a design of about thirty parts, added one after another as an owner
 * adds them and compiled once: every pair in it works, the first before the
 * second. When a set fails, the two that no longer go together are named.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const index_js_1 = require("../../packages/customization/src/index.js");
const part_pairs_run_js_1 = require("./part-pairs-run.js");
exports.RATCHET = JSON.parse((0, node_fs_1.readFileSync)('test/helpers/part-pairs.json', 'utf8'));
/** Two parts on their own: null when they work, else what is said. */
function pairSays(first, second) {
    const order = (0, part_pairs_run_js_1.orderOf)((0, part_pairs_run_js_1.partOf)(first), (0, part_pairs_run_js_1.partOf)(second));
    strict_1.default.ok(typeof order !== 'string', `${first} > ${second}: ${String(order)}`);
    const tried = (0, part_pairs_run_js_1.tryParts)(order);
    if (tried.stage !== 'worked')
        return { where: tried.stage, at: tried.at, says: tried.said };
    const refused = (0, part_pairs_run_js_1.compiles)(tried.chain);
    return refused
        ? {
            where: refused.crash ? 'crash' : 'compiler',
            at: second,
            says: refused.said,
        }
        : null;
}
/** Which earlier part the last of `ids` no longer goes with. */
function culprit(ids, said) {
    const last = ids.at(-1);
    for (const first of ids.slice(0, -1)) {
        if (typeof (0, part_pairs_run_js_1.orderOf)((0, part_pairs_run_js_1.partOf)(first), (0, part_pairs_run_js_1.partOf)(last)) === 'string')
            continue;
        const alone = pairSays(first, last);
        if (alone?.says === said)
            return `${first}, then ${last}: ${said}`;
    }
    return `${last} after ${ids.slice(0, -1).join(', ')}: ${said}`;
}
/** Null when every pair of the set still works, else the pair that does not. */
function setSays(ids) {
    const applier = (0, index_js_1.createChainApplier)();
    const steps = [];
    for (const [index, id] of ids.entries()) {
        const next = (0, part_pairs_run_js_1.tryParts)([(0, part_pairs_run_js_1.partOf)(id)], steps.at(-1), applier);
        if (next.stage !== 'worked')
            return culprit(ids.slice(0, index + 1), next.said);
        steps.push(next);
    }
    if (!(0, part_pairs_run_js_1.compiles)(steps.at(-1).chain))
        return null;
    let low = 0;
    let high = ids.length - 1;
    while (low < high) {
        const middle = (low + high) >> 1;
        if ((0, part_pairs_run_js_1.compiles)(steps[middle].chain))
            high = middle;
        else
            low = middle + 1;
    }
    return culprit(ids.slice(0, low + 1), (0, part_pairs_run_js_1.compiles)(steps[low].chain).said);
}
/** Every order that `part-pairs.json` answers. */
function answeredOrders(data) {
    const key = (first, second) => `${first} > ${second}`;
    const refused = new Set(data.refused.map(({ first, second }) => key(first, second)));
    const differs = new Set(data.differs.flatMap(([a, b]) => [key(a, b), key(b, a)]));
    const answered = new Set(refused);
    const works = (first, second) => {
        answered.add(key(first, second));
        if (!differs.has(key(first, second)))
            answered.add(key(second, first));
    };
    data.alone.forEach(([first, second]) => works(first, second));
    for (const ids of data.sets)
        ids.forEach((first, at) => ids.slice(at + 1).forEach((second) => {
            // In a design with more parts a refused order can have what it lacks.
            if (!refused.has(key(first, second)))
                works(first, second);
        }));
    return answered;
}
exports.FILES = 10;
/** What test file `file` (from 1) of the six tries. */
const share = (all, file) => all.filter((_, index) => index % exports.FILES === file - 1);
exports.share = share;
