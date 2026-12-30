"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.withTimeLists = void 0;
/**
 * SOURCES-MORE-1: the lists of clocked time as part of a design. It opens no
 * database, so a unit test may use a fixture that has them.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const source_lists_js_1 = require("./source-lists.js");
/** A design with the ready lists of clocked time, as one press adds each. */
const withTimeLists = (authored, sources = ['entries', 'shifts']) => {
    let design = authored;
    for (const source of sources) {
        const made = (0, index_js_2.applyCustomizationPatches)(design, [
            (0, source_lists_js_1.readyList)(index_js_1.TIME_SOURCES[source])(design),
        ]);
        strict_1.default.ok(made.status === 'applied', JSON.stringify(made));
        design = made.authored;
    }
    return { ...design, package: authored.package };
};
exports.withTimeLists = withTimeLists;
