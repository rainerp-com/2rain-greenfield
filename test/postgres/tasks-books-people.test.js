"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-827 (estimate 300 s)
/**
 * TASKS-BOOKS, task 3 of the forty everyday tasks, by clicking in the real
 * sign-in: Nora gives four people their work. The one that may clock and take
 * parts opens no invoice, by its list or by its address, and reads the names of
 * items and customers. A role that is taken away ends at the next page.
 */
const node_test_1 = __importDefault(require("node:test"));
const tasks_books_company_js_1 = require("../helpers/tasks-books-company.js");
const tasks_books_people_js_1 = require("../helpers/tasks-books-people.js");
const three_in_one_js_1 = require("../helpers/three-in-one.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
(0, node_test_1.default)('task 3: four people get their work', (t) => (0, three_in_one_js_1.withThreeInOne)(t, tasks_books_people_js_1.fourPeople, {
    // A role is given by the worker, after its decision is signed.
    worker: true,
    initial: () => (0, three_in_one_setup_js_1.threeInOneInitial)([...(0, tasks_books_company_js_1.readyMade)(), ...tasks_books_company_js_1.OFFICE_STEPS, ...tasks_books_company_js_1.ROLE_STEPS]),
}));
