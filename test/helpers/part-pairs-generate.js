"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * PAIRS-1: answers what `part-pairs.json` does not answer yet, after a part was
 * added or a refusal went away. Run it, then read what it adds:
 *
 *   node --import tsx test/helpers/part-pairs-generate.ts
 *
 * It tries each open order in a design of up to thirty-two parts, compiled
 * once, so one new part takes minutes. When a design fails, the two that do
 * not go together are tried on their own and kept with the sentence. It never
 * takes an answer away: an order that worked and is refused now is a failed
 * test, and only a person may say that it is right.
 */
const node_fs_1 = require("node:fs");
const index_js_1 = require("../../packages/customization/src/index.js");
const part_pairs_parts_js_1 = require("./part-pairs-parts.js");
const part_pairs_run_js_1 = require("./part-pairs-run.js");
const part_pairs_sets_js_1 = require("./part-pairs-sets.js");
const FILE = 'test/helpers/part-pairs.json';
const LARGEST = 32;
const data = JSON.parse((0, node_fs_1.readFileSync)(FILE, 'utf8'));
const key = (first, second) => `${first} > ${second}`;
const open = new Set(part_pairs_parts_js_1.PARTS.flatMap((a) => part_pairs_parts_js_1.PARTS.filter((b) => b !== a && typeof (0, part_pairs_run_js_1.orderOf)(a, b) !== 'string').map((b) => key(a.id, b.id))));
const refused = new Set(data.refused.map(({ first, second }) => key(first, second)));
/** Pairs whose two orders were compared; the kept ones all were. */
const before = (0, part_pairs_sets_js_1.answeredOrders)(data);
const compared = new Set([...open].filter((pair) => before.has(pair)));
/** Closes what is answered now; a new pair is compared before one order
 * stands for both. */
const answer = () => {
    const now = (0, part_pairs_sets_js_1.answeredOrders)(data);
    for (const pair of open)
        if (!compared.has(pair) && now.has(pair))
            compare(...pair.split(' > '));
    const answered = (0, part_pairs_sets_js_1.answeredOrders)(data);
    for (const pair of [...open])
        if (answered.has(pair))
            open.delete(pair);
};
const compare = (a, b) => {
    compared.add(key(a, b)).add(key(b, a));
    const known = data.differs.some(([one, other]) => key(one, other) === key(a, b) || key(other, one) === key(a, b));
    if (known)
        return;
    const made = [
        [a, b],
        [b, a],
    ].map(([one, other]) => {
        const order = (0, part_pairs_run_js_1.orderOf)((0, part_pairs_run_js_1.partOf)(one), (0, part_pairs_run_js_1.partOf)(other));
        return typeof order === 'string' ? undefined : (0, part_pairs_run_js_1.tryParts)(order).authored;
    });
    if (made[0] && made[1] && (0, part_pairs_run_js_1.differences)(made[0], made[1]).length)
        data.differs.push([a, b]);
};
answer();
const save = () => {
    const lines = (all) => all.map((one) => `    ${JSON.stringify(one)}`).join(',\n');
    (0, node_fs_1.writeFileSync)(FILE, `{\n  "sets": [\n${lines(data.sets)}\n  ],\n  "alone": [\n${lines(data.alone)}\n  ],\n  "differs": [\n${lines(data.differs)}\n  ],\n  "refused": [\n${lines(data.refused)}\n  ]\n}\n`);
};
/** One order on its own, kept as it is. */
const single = (first, second) => {
    const says = (0, part_pairs_sets_js_1.pairSays)(first, second);
    if (says) {
        refused.add(key(first, second));
        data.refused.push({ first, second, ...says });
    }
    else
        data.alone.push([first, second]);
    answer();
};
const next = (0, part_pairs_run_js_1.seededNumbers)(264);
while (open.size) {
    const ids = [];
    const skipped = new Set();
    const applier = (0, index_js_1.createChainApplier)();
    let at;
    const add = (part) => {
        const tried = (0, part_pairs_run_js_1.tryParts)([part], at, applier);
        if (tried.stage !== 'worked') {
            skipped.add(part.id);
            return false;
        }
        at = tried;
        ids.push(part.id);
        return true;
    };
    const fits = (part) => !ids.includes(part.id) &&
        !skipped.has(part.id) &&
        !(part.slot && ids.some((id) => (0, part_pairs_run_js_1.partOf)(id).slot === part.slot)) &&
        !ids.some((id) => refused.has(key(id, part.id))) &&
        (part.needs ?? []).every((need) => ids.some((id) => id === need || (0, part_pairs_run_js_1.partOf)(id).slot === need));
    const [pair] = [...open].slice(Math.floor(next() * open.size));
    const [first, second] = pair.split(' > ');
    const start = (0, part_pairs_run_js_1.orderOf)((0, part_pairs_run_js_1.partOf)(first), (0, part_pairs_run_js_1.partOf)(second));
    if (start.every(add))
        while (ids.length < LARGEST) {
            const best = part_pairs_parts_js_1.PARTS.filter(fits)
                .map((part) => ({
                part,
                gain: ids.filter((id) => open.has(key(id, part.id))).length,
            }))
                .sort((a, b) => b.gain - a.gain)[0];
            if (!best?.gain)
                break;
            add(best.part);
        }
    if (ids.length > start.length && !(0, part_pairs_run_js_1.compiles)(at.chain)) {
        data.sets.push(ids);
        answer();
    }
    else
        single(first, second);
    save();
    console.log(`${String(open.size)} orders open`);
}
save();
