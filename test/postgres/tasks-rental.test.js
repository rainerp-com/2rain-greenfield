"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-825 (estimate 400 s)
/**
 * TASKS-RENTAL: ten of the forty everyday tasks (FORTY-TASKS.md: 5, 6, 9, 10,
 * 14, 18, 23, 28, 31 and 37), one company, one database, from blank, one month.
 * “TODAY WRONG” and “TODAY MISSING” assert what the program does today; the
 * cure turns such a test over. The record is
 * `docs/execution/packets/TASKS-RENTAL.md`.
 */
const node_test_1 = __importDefault(require("node:test"));
const tasks_rental_days_js_1 = require("../helpers/tasks-rental-days.js");
const tasks_rental_world_js_1 = require("../helpers/tasks-rental-world.js");
(0, node_test_1.default)('the month of a rental company', { timeout: 1_700_000 }, (t) => (0, tasks_rental_world_js_1.withRental)('tasks-rental', (rental) => (0, tasks_rental_days_js_1.rentalDays)(t, rental)));
