"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const charge_page_js_1 = require("../../packages/postgres-provider/src/charge-page.js");
(0, node_test_1.default)('CHARGE-FAST-1: between two rows of a page that asked together, other requests are served', async () => {
    const order = [];
    let open = true;
    const others = () => {
        order.push('other');
        if (open)
            setImmediate(others);
    };
    setImmediate(others);
    const ids = ['1', '2', '3', '4', '5'];
    let asked = 0;
    const rows = await (0, charge_page_js_1.readPageRows)(ids, 2, async (id) => {
        const answer = await (0, charge_page_js_1.pageBatchedRead)('use', id, async (keys) => {
            asked += 1;
            return new Map(keys.map((key) => [key, `use of ${key}`]));
        }, () => Promise.reject(new Error('a page asks together')));
        order.push(id);
        return answer;
    });
    open = false;
    strict_1.default.equal(asked, 1);
    strict_1.default.deepEqual([...rows], ids.map((id) => [id, `use of ${id}`]));
    for (const [k, id] of ids.slice(1).entries())
        strict_1.default.ok(order.slice(order.indexOf(ids[k]), order.indexOf(id)).includes('other'), `row ${id} held up the other requests: ${order.join(' ')}`);
});
