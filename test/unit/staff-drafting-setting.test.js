"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// STORAGE-ON-1: what STAFF_ERP_DRAFTING means when it is unset, and that a
// misspelled value stops the process instead of being read as one of them.
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const staff_drafting_js_1 = require("../../apps/api/src/staff-drafting.js");
(0, node_test_1.default)('unset, the ERP sends every change for review; no-storage and off hold back; anything else is refused', () => {
    strict_1.default.equal((0, staff_drafting_js_1.staffDraftingSetting)(undefined), 'on');
    for (const value of ['on', 'no-storage', 'off'])
        strict_1.default.equal((0, staff_drafting_js_1.staffDraftingSetting)(value), value);
    for (const value of ['', 'ON', 'nostorage', 'true'])
        strict_1.default.throws(() => (0, staff_drafting_js_1.staffDraftingSetting)(value));
});
