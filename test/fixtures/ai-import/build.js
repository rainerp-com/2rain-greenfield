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
exports.BUSINESSES = exports.CORPUS_DIR = void 0;
exports.buildCorpus = buildCorpus;
exports.goldJson = goldJson;
/**
 * AIM-0: write the AI-import corpus.
 *
 *   node --import tsx test/fixtures/ai-import/build.ts          # (re)write files
 *   node --import tsx test/fixtures/ai-import/build.ts --check  # exit 1 on drift
 *
 * Every fixture file and every `<business>/gold.json` is derived from the
 * business modules; `test/unit/ai-import-corpus.test.ts` proves they agree.
 */
const node_console_1 = __importDefault(require("node:console"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_process_1 = __importDefault(require("node:process"));
const prettier = __importStar(require("prettier"));
const fabrication_js_1 = require("./fabrication.js");
const handyman_js_1 = require("./handyman.js");
const harbour_supply_js_1 = require("./harbour-supply.js");
const logistics_js_1 = require("./logistics.js");
const rental_repair_js_1 = require("./rental-repair.js");
const source_js_1 = require("./source.js");
exports.CORPUS_DIR = __dirname;
exports.BUSINESSES = [
    harbour_supply_js_1.harbourSupply,
    fabrication_js_1.fabrication,
    rental_repair_js_1.rentalRepair,
    logistics_js_1.logistics,
    handyman_js_1.handyman,
];
function buildCorpus() {
    return exports.BUSINESSES.map(source_js_1.buildBusiness);
}
async function goldJson(built) {
    const path = (0, node_path_1.join)(exports.CORPUS_DIR, built.dir, 'gold.json');
    const options = (await prettier.resolveConfig(path)) ?? {};
    return prettier.format(JSON.stringify(built.gold), {
        ...options,
        parser: 'json',
    });
}
async function main() {
    const check = node_process_1.default.argv.includes('--check');
    const stale = [];
    for (const built of buildCorpus()) {
        const outputs = built.files.map((file) => [
            (0, node_path_1.join)(built.dir, file.path),
            file.bytes,
        ]);
        outputs.push([
            (0, node_path_1.join)(built.dir, 'gold.json'),
            Buffer.from(await goldJson(built)),
        ]);
        for (const [relative, bytes] of outputs) {
            const path = (0, node_path_1.join)(exports.CORPUS_DIR, relative);
            const same = (0, node_fs_1.existsSync)(path) && (0, node_fs_1.readFileSync)(path).equals(bytes);
            if (same)
                continue;
            stale.push(relative);
            if (!check) {
                (0, node_fs_1.mkdirSync)((0, node_path_1.dirname)(path), { recursive: true });
                (0, node_fs_1.writeFileSync)(path, bytes);
            }
        }
    }
    if (check && stale.length) {
        node_console_1.default.error('AI-import corpus is stale:\n  ' + stale.join('\n  '));
        node_process_1.default.exitCode = 1;
    }
    else if (!check)
        node_console_1.default.log(`wrote ${stale.length} file(s)`);
}
if (require.main === module)
    main().catch((error) => {
        node_console_1.default.error(error);
        node_process_1.default.exitCode = 1;
    });
