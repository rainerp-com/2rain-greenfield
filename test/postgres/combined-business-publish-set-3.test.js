"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-340 (estimate 339 s)
/**
 * PUBLISH-SET-1, set 3 of 3: the combined rental, repair and distribution
 * application packed under the shared member cap (100) is three reviewed
 * sets instead of fifteen changes. Set 3 (index 2) goes through the Customize service
 * a person uses (draft with the isolated compile, approve, activate) on top
 * of the earlier sets; its draft carries one section per member and every
 * member's posting and stock effects; every record type it adds is live.
 * After the last set every record type of the whole chain is live.
 */
require("../helpers/use-orders-design.js");
const node_test_1 = __importDefault(require("node:test"));
const combined_business_sets_js_1 = require("../helpers/combined-business-sets.js");
const combined_business_world_js_1 = require("../helpers/combined-business-world.js");
(0, node_test_1.default)('the combined business publishes set 3 of 3 through review and activation', { timeout: 470_000 }, () => (0, combined_business_world_js_1.publishShard)('combined-set-3', 2, 3, 'sets', (w) => (0, combined_business_sets_js_1.checkPublishedSet)(w, 2)));
