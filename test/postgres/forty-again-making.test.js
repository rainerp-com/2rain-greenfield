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
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-842 (estimate 480 s)
/**
 * FORTY-AGAIN-1: tasks 12, 16, 33 and 34 of the forty everyday tasks, by
 * clicking in the real sign-in, by Omar with the role of the shop floor: what
 * five frames need, the goods in two parts, the frames into stock with their
 * numbers, and out in two parts. Each is taken back and done once more. The
 * record is docs/execution/packets/FORTY-AGAIN-1.md.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const forty_again_design_js_1 = require("../helpers/forty-again-design.js");
const making = __importStar(require("../helpers/forty-again-making.js"));
const forty_again_ten_js_1 = require("../helpers/forty-again-ten.js");
const three_in_one_js_1 = require("../helpers/three-in-one.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
(0, node_test_1.default)('Omar makes five frames and ships four', { timeout: 1_200_000 }, (t) => (0, three_in_one_js_1.withThreeInOne)(t, async (shop) => {
    const maker = await making.openMakingShop(shop);
    shop.mark('the shop and Omar');
    const work = await making.whatFiveNeed(shop, maker);
    shop.mark('12');
    await making.inTwoParts(shop, maker);
    shop.mark('16');
    await making.freightAndMaterial(shop, maker, work);
    shop.mark('22 and 25, in short');
    await making.framesIntoStock(shop, maker, work);
    shop.mark('33');
    await making.shippedInTwo(shop, maker);
    shop.mark('34');
    // 58.80 of bars, a kit at 23.10 and a frame at 96.90 are left; the goods
    // are received and not billed, the carrier and the galvaniser not paid.
    strict_1.default.deepEqual(await (0, forty_again_ten_js_1.balances)(shop), {
        '1100': '1240.00',
        '1200': '178.80',
        '2000': '-98.40',
        '2400': '-468.00',
        '4000': '-1240.00',
        '5000': '387.60',
    });
}, { worker: true, initial: () => (0, three_in_one_setup_js_1.threeInOneInitial)((0, forty_again_design_js_1.MAKING_STEPS)()) }));
