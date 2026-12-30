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
// postgres-suite: postgres-437 (estimate 300 s)
/**
 * READ-SCOPE-1 by clicking, in a real browser on the running application: a
 * technician goes through machines and jobs and never meets the purchase
 * price or another person's job; the pages say what is left out and why.
 */
const node_test_1 = __importStar(require("node:test"));
const role_reads_clicks_js_1 = require("../helpers/role-reads-clicks.js");
let opened;
const shop = () => (opened ??= (0, role_reads_clicks_js_1.technicianShop)());
(0, node_test_1.after)(async () => (await opened)?.end());
(0, node_test_1.default)('who may open files opens none of another person’s record, by its ID either', async () => {
    await (0, role_reads_clicks_js_1.technicianFiles)(await shop());
});
(0, node_test_1.default)('a technician clicks through machines, visits and jobs', async () => {
    await (0, role_reads_clicks_js_1.technicianClicks)(await shop());
});
