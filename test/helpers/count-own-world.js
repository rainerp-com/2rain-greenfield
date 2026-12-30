"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.countOwn = countOwn;
const count_books_world_js_1 = require("./count-books-world.js");
const count_order_world_js_1 = require("./count-order-world.js");
const part_for_record_designs_js_1 = require("./part-for-record-designs.js");
async function countOwn(w, pool) {
    const c = await (0, count_books_world_js_1.countBooks)({ ...w, pool, ns: part_for_record_designs_js_1.ns, location: w.main }, {
        scoped: w.scoped,
        agrees: w.nothingApart,
        account: (_, _id, code, role) => w.account(code, role, 'Stock differences'),
    });
    await c.account();
    return { c, o: (0, count_order_world_js_1.countOrder)(pool, w.storage, c, w.main) };
}
