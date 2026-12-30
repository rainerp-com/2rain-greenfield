"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-828 (estimate 480 s)
/**
 * TASKS-BOOKS: the shared tasks of the forty, in one company on one database
 * that starts blank and is set up by the drafts of Customize's own forms. The
 * days of one month, one after the other: open the books, the ready-made
 * company, the customers, rent and insurance, a bill higher than the order, the
 * count, the bank, the budget and the close. “TODAY WRONG” and “TODAY MISSING”
 * assert what the program does today; the cure turns such a test over. The
 * record is `docs/execution/packets/TASKS-BOOKS.md`.
 */
const node_test_1 = __importDefault(require("node:test"));
const tasks_books_company_js_1 = require("../helpers/tasks-books-company.js");
const tasks_books_days_js_1 = require("../helpers/tasks-books-days.js");
const tasks_books_world_js_1 = require("../helpers/tasks-books-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
(0, node_test_1.default)('one month of the shared tasks', { timeout: 1_500_000 }, (t) => (0, postgres_js_1.withEphemeralPostgres)('tasks-books', async (database) => {
    const six = (0, tasks_books_company_js_1.readyMade)();
    const { sent } = (0, tasks_books_world_js_1.asDrafted)([...six, ...tasks_books_company_js_1.OFFICE_STEPS]);
    const w = await (0, tasks_books_world_js_1.openTasksWorld)(database, 'tasks-books');
    try {
        // Two approvals: the ready-made company, and what the office adds.
        await w.live(sent.slice(0, six.length).map(({ change }) => change));
        await w.live(sent.slice(six.length).map(({ change }) => change));
        await w.startClock();
        await (0, tasks_books_world_js_1.programClock)(async () => {
            const shop = await (0, tasks_books_days_js_1.books)(t, w);
            await (0, tasks_books_days_js_1.monthEnd)(t, w, shop);
        });
    }
    finally {
        await w.close();
    }
}, { dataSizeMegabytes: 2048 }));
