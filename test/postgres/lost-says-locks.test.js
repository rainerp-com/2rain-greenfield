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
// postgres-suite: postgres-733 (estimate 460 s)
/**
 * LOST-SAYS-1, part 7: one order of locks for a hire (ADR-0094, point 9):
 * crossings, and the first pairs of presses on one hire.
 */
const node_test_1 = __importStar(require("node:test"));
const lost_of_several_locks_js_1 = require("../helpers/lost-of-several-locks.js");
const says_locks_js_1 = require("../helpers/says-locks.js");
const says_locks_steps_js_1 = require("../helpers/says-locks-steps.js");
const two_connections_js_1 = require("../helpers/two-connections.js");
const world = (0, lost_of_several_locks_js_1.locksWorldOf)('lost-says-locks', says_locks_steps_js_1.LOCK_STEPS, '80');
(0, node_test_1.after)(world.close);
for (const { name, run } of [
    ...says_locks_js_1.CROSSING_CASES,
    ...says_locks_js_1.FOLLOWED_CASES,
    ...says_locks_js_1.PAIR_CASES.slice(0, 7),
])
    (0, node_test_1.default)(name, async () => {
        try {
            await run(await world.open());
        }
        finally {
            await (0, two_connections_js_1.endWriters)();
        }
    });
