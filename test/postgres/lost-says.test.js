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
// postgres-suite: postgres-735 (estimate 680 s)
/**
 * LOST-SAYS-1: a list of steps says what really happened: its reasons, a press
 * sent twice, who comes second, a draft that exists, and a lost one's place.
 */
require("../helpers/use-orders-design.js");
const node_test_1 = __importStar(require("node:test"));
const lost_unit_world_js_1 = require("../helpers/lost-unit-world.js");
const says_cases_js_1 = require("../helpers/says-cases.js");
let opened;
const world = () => (opened ??= (0, lost_unit_world_js_1.lostWorld)('lost-says', { says: true }).then(async (w) => {
    await w.receive(Array.from({ length: 16 }, () => '9400'));
    return w;
}));
// The worlds themselves are closed by the helper that opened them.
(0, node_test_1.after)(async () => {
    await (await opened)?.admin.end();
});
for (const { name, run } of [
    ...says_cases_js_1.REASON_CASES,
    ...says_cases_js_1.REPEAT_CASES,
    ...says_cases_js_1.SECOND_CASES,
    ...says_cases_js_1.DRAFT_CASES,
    ...says_cases_js_1.UNDO_CASES,
    ...says_cases_js_1.PLACE_CASES,
])
    (0, node_test_1.default)(name, async () => run(await world()));
