"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.MAKING_STEPS = exports.SHOP_FLOOR = exports.REPAIR_STEPS = exports.REPAIR_OFFICE = exports.TEN_STEPS = exports.EARNED = exports.OMAR = exports.ILSE = exports.HIRE = exports.OFFICE = exports.DESK = void 0;
/**
 * FORTY-AGAIN-1: the company of the first ten of the forty everyday tasks: the
 * ready-made company, the office's bills and its customers from a file, hires
 * with their prices and a contract to sign, repair jobs, and the roles of four
 * people. Every part is the draft of a form of Customize, none is written by
 * hand. Names and amounts are test cases only (rule 17).
 */
const tasks_books_company_js_1 = require("./tasks-books-company.js");
Object.defineProperty(exports, "ILSE", { enumerable: true, get: function () { return tasks_books_company_js_1.ILSE; } });
Object.defineProperty(exports, "OMAR", { enumerable: true, get: function () { return tasks_books_company_js_1.OMAR; } });
const tasks_rental_design_js_1 = require("./tasks-rental-design.js");
Object.defineProperty(exports, "HIRE", { enumerable: true, get: function () { return tasks_rental_design_js_1.HIRE; } });
const making = __importStar(require("./tasks-making-people.js"));
const tasks_making_shop_js_1 = require("./tasks-making-shop.js");
const repair = __importStar(require("./tasks-repair-steps.js"));
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
const HIRES = new Set([
    'Machines and hires',
    tasks_rental_design_js_1.RENT,
    tasks_rental_design_js_1.FEE,
    // The deposit: money of a customer held against a hire.
    'Deposits held',
    // Task 37: what each machine earned.
    'An invoice says which machine it is for',
]);
/** What the hire desk may do for tasks 9 and 10, beside its work on bills. */
const HIRE_WORK = tasks_rental_design_js_1.DESK.permissions.filter((one) => /permission\.custom_(?:hires|machines|hire_invoice|deposits_held|deposit_uses)/u.test(one));
exports.DESK = {
    ...tasks_books_company_js_1.THEO,
    ticks: ['customers', 'items', 'makePapers', 'sendPapers'],
    permissions: [
        ...new Set([
            ...tasks_books_company_js_1.THEO.permissions,
            ...HIRE_WORK,
            // The undo of a deposit: the receipt is voided.
            `northstar.app:permission.${tasks_books_company_js_1.RECEIPT}_action_void`,
        ]),
    ],
};
/** The office books the month's due costs too (task 8), by its box. */
exports.OFFICE = {
    ...tasks_books_company_js_1.PRIYA,
    ticks: [...tasks_books_company_js_1.PRIYA.ticks, 'prepareMonth'],
};
/** Task 37 on invoices typed by hand: by the machine the desk wrote on them. */
exports.EARNED = 'Hire income by machine';
const TEN_STEPS = () => [
    ...(0, tasks_books_company_js_1.readyMade)(),
    ...tasks_books_company_js_1.OFFICE_STEPS,
    ...tasks_rental_design_js_1.RENTAL_STEPS.filter(({ name }) => HIRES.has(name)),
    (0, tasks_rental_design_js_1.billedBy)(exports.EARNED, 'Machine'),
    ...tasks_books_company_js_1.ROLE_STEPS.filter(({ name }) => !name.includes(tasks_books_company_js_1.THEO.name) && !name.includes(tasks_books_company_js_1.PRIYA.name)),
    (0, three_in_one_setup_js_1.role)(exports.DESK),
    (0, three_in_one_setup_js_1.role)(exports.OFFICE),
];
exports.TEN_STEPS = TEN_STEPS;
/** The repair shop of tasks 15 and 17. Its office also reads what went back to
 * the supplier and the machines: without the first the page of a job says "not
 * shown to you" where it says what is still to order, and offers no order. */
const read = (...types) => types.map((type) => `northstar.app:permission.${type}_read`);
exports.REPAIR_OFFICE = {
    ...repair.OFFICE,
    permissions: [
        ...repair.OFFICE.permissions,
        ...read('custom_return_taken_back', 'custom_return_taken_back_lines', repair.MACHINE),
    ],
};
const REPAIR_STEPS = () => [
    ...repair.READY_MADE,
    ...repair.SHOP_STEPS,
    (0, three_in_one_setup_js_1.role)(repair.TECHNICIAN),
    (0, three_in_one_setup_js_1.role)(exports.REPAIR_OFFICE),
];
exports.REPAIR_STEPS = REPAIR_STEPS;
/** The fabrication shop of tasks 12, 16, 33 and 34. Omar's role has the boxes
 * for places and suppliers beside the one for items: without them the forms of
 * a work order, an order and an arrival offer him no place and no supplier. */
exports.SHOP_FLOOR = {
    ...making.FLOOR,
    ticks: ['items', 'locations', 'customers'],
    permissions: [
        ...making.FLOOR.permissions,
        // The button "Send goods back" on an arrival.
        'northstar.app:permission.custom_goods_receipts_returned_to_supplier_generate',
        // An arrival typed at a wrong moment is put right only once reopened.
        'northstar.app:permission.custom_goods_receipts_action_reopen',
    ],
};
const MAKING_STEPS = () => [
    ...(0, tasks_making_shop_js_1.shopSteps)(),
    (0, three_in_one_setup_js_1.role)(exports.SHOP_FLOOR),
];
exports.MAKING_STEPS = MAKING_STEPS;
