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
/**
 * APPLY-SPLIT: packages/customization/src/apply.ts was split into one module
 * per Customize member family (packages/customization/src/apply/) with no
 * behaviour change. This test pins, for every Customize test fixture, the
 * digest of the patched (authored) package and of its compiled release, as
 * measured on the tree BEFORE the split; the split commit passes it unchanged.
 *
 * The pins hold only for the first-party release they were measured on. When
 * apps/web/release/app.authored.json or app.compiled/ changes, the digests
 * legitimately move: the test then only checks that every fixture still
 * applies and compiles, and names the stale pins in a diagnostic. Re-measure
 * with UPDATE_APPLY_DIGESTS=1 to print fresh pins.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const inspection_customization_js_1 = require("../fixtures/inspection-customization.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const role_binding_fixture_js_1 = require("../helpers/role-binding-fixture.js");
const sha = (bytes) => (0, node_crypto_1.createHash)('sha256').update(bytes).digest('hex');
/** Exact bytes, in insertion order; binary and collection values spelled out. */
const serialize = (value) => JSON.stringify(value, (_key, v) => {
    if (v instanceof Uint8Array)
        return { bytes: Buffer.from(v).toString('hex') };
    if (v instanceof Map)
        return { map: [...v.entries()] };
    if (v instanceof Set)
        return { set: [...v] };
    if (typeof v === 'bigint')
        return { bigint: v.toString() };
    return v;
});
/** The first-party release the pins below were measured on. */
const PINNED_RELEASE = {
    authored: '48a6590aa5c7730db252d2cb0ca72aee2f885740cf8b2092e9e299495e78de47',
    compiled: '77a27ee4a0007dd16daa72cdf0f8a77de1039e449ef77bb5d4d40d13722e0a5c',
};
/** fixture -> [authored digest, compiled digest]; one line per fixture. */
const PINS = {
    'cli example equipment': [
        '26c4dd38248c4bbf729627d4a5070cc5a1c654fa2e2d9962bcc6a114cd9e48bd',
        '7b50a2ce154614f3b5626c89986efe3c35da94f506013d0b69805dd6de7e5bc3',
    ],
    'goods receipt inspection': [
        'a9f3d9e9aa87b91169452bbc21ece6d674641aa0da4e301625bf6b49be4f3b7f',
        '5a4066ad8dff3083bdbd3ff732ac314a70cab00f91842d38f1c3dc9c31b02946',
    ],
    'line totals, company owned': [
        '7a03ef6fde9a7b55c7d7029bc877f3afc946dcd6692c9a6e5543ac272e888897',
        '607bec69be5fe5ea5367cb15b4a84ab5b99a1b85730808f06bef2472f1dfb163',
    ],
    'line totals, shared': [
        'c791ed20cc1258e497615853f4806c39958650f64ea821acd58e396fcf973743',
        '09418209576385bf816f8b1f350cface8faabb4cf7c4fd5fa623b87ba09a494b',
    ],
    'open items': [
        '15f2db28395b45b60506333da1c1bf422240ced38f48ed90c03d3a675892add4',
        '53aed3a246575c284b18d8fa1558f43047ba9407453c90032ee2aa1b0c14a8d9',
    ],
    'role binding': [
        'a949a8073a20e6da28163a9f08e908762fae5281c4a19f0d823c78681526b364',
        'a02802d672ca27c50b38cb5fbf06a18f5470d5119667b9bbd265dcadb6739f02',
    ],
};
function applied(patches) {
    const base = JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.resolve)('apps/web/release/app.authored.json'), 'utf8'));
    const result = customization.applyCustomizationPatches(base, patches.map((patch) => customization.CustomizationPatchSchema.parse(patch)));
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
    return { authored: result.authored, bindings: result.permissionBindings };
}
function compiledDigest(result) {
    strict_1.default.equal(result.status, 'compiled', JSON.stringify(result));
    return result;
}
const FIXTURES = {
    'cli example equipment': () => {
        const equipment = JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.resolve)('apps/api/scripts/examples/equipment.json'), 'utf8'));
        const { authored, bindings } = applied([equipment]);
        return {
            authored,
            compiled: compiledDigest((0, role_binding_fixture_js_1.compileRoleBinding)(authored, bindings)),
        };
    },
    'goods receipt inspection': () => {
        const { authored, bindings } = applied([inspection_customization_js_1.inspectionChange]);
        return {
            authored,
            compiled: compiledDigest((0, role_binding_fixture_js_1.compileRoleBinding)(authored, bindings)),
        };
    },
    'line totals, company owned': () => {
        const authored = (0, line_totals_fixture_js_1.rentalContractAuthored)();
        return {
            authored: (0, line_totals_fixture_js_1.patchedAuthored)(),
            compiled: compiledDigest((0, line_totals_fixture_js_1.compileRental)(authored)),
        };
    },
    'line totals, shared': () => {
        const authored = (0, line_totals_fixture_js_1.rentalContractAuthored)({ shared: true });
        return {
            authored: (0, line_totals_fixture_js_1.patchedAuthored)(true),
            compiled: compiledDigest((0, line_totals_fixture_js_1.compileRental)(authored)),
        };
    },
    'open items': () => {
        const { authored, bindings } = (0, open_item_fixture_js_1.openItemAuthored)();
        return {
            authored,
            compiled: compiledDigest((0, open_item_fixture_js_1.compileOpenItems)(authored, bindings)),
        };
    },
    'role binding': () => {
        const { authored, bindings } = (0, role_binding_fixture_js_1.roleBindingAuthored)();
        return {
            authored,
            compiled: compiledDigest((0, role_binding_fixture_js_1.compileRoleBinding)(authored, bindings)),
        };
    },
};
(0, node_test_1.default)('APPLY-SPLIT: every Customize fixture applies and compiles to its pre-split bytes', (t) => {
    const release = {
        authored: sha((0, node_fs_1.readFileSync)((0, node_path_1.resolve)('apps/web/release/app.authored.json'))),
        compiled: sha(
        // The index names every recorded release by the digest of its bytes.
        (0, node_fs_1.readFileSync)((0, node_path_1.resolve)('apps/web/release/app.compiled/index.json'))),
    };
    const measured = {};
    for (const [name, fixture] of Object.entries(FIXTURES)) {
        const { authored, compiled } = fixture();
        measured[name] = [sha((0, index_js_1.canonicalize)(authored)), sha(serialize(compiled))];
    }
    if (process.env.UPDATE_APPLY_DIGESTS) {
        console.log(JSON.stringify({ release, measured }, null, 2));
        return;
    }
    if (release.authored !== PINNED_RELEASE.authored ||
        release.compiled !== PINNED_RELEASE.compiled) {
        t.diagnostic('APPLY-SPLIT pins were measured on another first-party release; only apply and compile were checked');
        return;
    }
    strict_1.default.deepEqual(measured, PINS);
});
