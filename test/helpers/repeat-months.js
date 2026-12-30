"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.repeatMonthsOf = exports.repeatsWithList = void 0;
/**
 * SMART-LIST-1: “Journals that repeat” as a company makes it, with one press on
 * its ready-made design, and as a person who may see the journals reads it.
 */
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const monthly_books_designs_js_1 = require("./monthly-books-designs.js");
const source_lists_js_1 = require("./source-lists.js");
/** The part, and the list over its months. */
const repeatsWithList = () => [
    (0, monthly_books_designs_js_1.repeats)(),
    (0, source_lists_js_1.readyList)(index_js_1.REPEATS_SOURCE)((0, monthly_books_designs_js_1.booksAuthored)([(0, monthly_books_designs_js_1.repeats)()])),
];
exports.repeatsWithList = repeatsWithList;
const repeatMonthsOf = (w) => async (label = 'Every month') => {
    const { rows } = await w.app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => (0, source_lists_js_1.readSourceView)(w.app.runtime.queryGateway, view, `${agent_world_js_1.NS}:surface.custom_journals_that_repeat_list`, label, agent_world_js_1.COMPANY));
    return rows.map(({ recordId, text }) => ({
        recordId,
        name: text[index_js_1.REPEATS.name],
        month: text[index_js_1.REPEATS.month],
        amount: text[index_js_1.REPEATS.amount],
        state: text[index_js_1.REPEATS.state],
        note: text[index_js_1.REPEATS.note],
    }));
};
exports.repeatMonthsOf = repeatMonthsOf;
