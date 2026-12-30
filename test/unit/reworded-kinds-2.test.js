"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/** WRITTEN-AT-APPLY-1, test (a), part 2 of 4: `test/helpers/reworded.ts`. */
const node_test_1 = __importDefault(require("node:test"));
const reworded_js_1 = require("../helpers/reworded.js");
(0, node_test_1.default)('a company whose live design has other words of ours saves and upgrades: kinds, part 2', () => {
    (0, reworded_js_1.assertRewordedKindsGoOn)(2);
});
