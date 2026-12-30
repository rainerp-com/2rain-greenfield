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
var __exportStar = (this && this.__exportStar) || function(m, exports) {
    for (var p in m) if (p !== "default" && !Object.prototype.hasOwnProperty.call(exports, p)) __createBinding(exports, m, p);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.later = exports.hires = void 0;
/** PROOF-2: what the money scenarios take from their design and from PROOF-1. */
__exportStar(require("./proof2-hire-money-steps.js"), exports);
var proof_hire_price_js_1 = require("./proof-hire-price.js");
Object.defineProperty(exports, "hires", { enumerable: true, get: function () { return proof_hire_price_js_1.hires; } });
Object.defineProperty(exports, "later", { enumerable: true, get: function () { return proof_hire_price_js_1.later; } });
