"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.setStaffPart = void 0;
/**
 * BATCH-267: a stock or money part of a ready form, opened or closed as the installer
 * does it: the command, on its own login, with a ruling by name.
 */
const staff_open_kinds_js_1 = require("../../apps/api/src/staff-open-kinds.js");
const setStaffPart = (f, mode, part) => (0, staff_open_kinds_js_1.runStaffKindsCommand)(mode, f.realm, ['--ruling', `test ruling: the owner on ${part}`, part], () => Promise.resolve(f.review.databaseUrl('postgres')), () => undefined);
exports.setStaffPart = setStaffPart;
