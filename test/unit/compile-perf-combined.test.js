"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * COMPILE-PERF-3: the combined rental + repair + distribution application
 * (the rental discovery chain followed by the distribution discovery chain,
 * 63 changes, `test/fixtures/compile-perf/combined-rental-distribution.chain.json`)
 * on the shipped base: 71 record types, 431 fields, 218 screens, 389
 * operations, 323 queries, 433 permissions.
 *
 * - Cold, the whole chain compiles in ONE isolated request, inside the
 *   worker's unchanged 90 s wall clock and 1 GB heap.
 * - Every step's release, diff and rendering are the reference path's bytes.
 * - An added change goes to the worker alone: the step cache answers every
 *   recorded step by the digest of its inputs, and the worker compiles only
 *   the new one from the last recorded release.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const node_v8_1 = require("node:v8");
const compile_step_identity_js_1 = require("../helpers/compile-step-identity.js");
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const authoredPath = (0, node_path_1.resolve)('apps/web/release/app.authored.json');
const base = JSON.parse((0, node_fs_1.readFileSync)(authoredPath, 'utf8'));
const tip = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)((0, node_path_1.resolve)('apps/web/release/app.compiled'))).application;
const acknowledgement = (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)(authoredPath, 'northstar.app:package.application');
const chain = JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.resolve)('test/fixtures/compile-perf/combined-rental-distribution.chain.json'), 'utf8')).chain.map((change) => index_js_1.CustomizationPatchSchema.parse(change));
const request = {
    acknowledgement,
    base,
    chain,
    tip: (0, index_js_1.serializeRelease)(tip),
};
(0, node_test_1.default)('COMPILE-PERF-3: the combined rental, repair and distribution application', async (t) => {
    await t.test('the chain builds the 71-record-type application', () => {
        const applied = (0, index_js_1.applyCustomizationPatches)(base, chain, undefined, true);
        strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
        if (applied.status !== 'applied')
            return;
        const count = (key) => applied.authored[key]?.length;
        strict_1.default.deepEqual([
            'entities',
            'fields',
            'surfaces',
            'operations',
            'queries',
            'permissions',
        ].map(count), 
        // FIXED-ASSETS-WIRING-1: four Tasks and three permissions in the base.
        // SUPPLIER-RETURN-1: goods_receipt_return and its own permission.
        // LOT-SERIAL-2: Tracking on Item, the number on the movement, on four
        // supplied stock lines and on a hold, and on the chain's own slip line.
        [71, 441, 218, 389, 323, 433]);
    });
    const cache = (0, index_js_1.createSandboxStepCache)(256);
    let steps = [];
    await t.test('cold, every step compiles in one isolated request within the unchanged product limits', async () => {
        const started = performance.now();
        const response = await (0, index_js_1.compileInSandboxWithStepCache)(request, cache);
        t.diagnostic(`cold whole chain: ${((performance.now() - started) / 1000).toFixed(1)} s`);
        strict_1.default.equal(response.status, 'compiled', response.status === 'compiled'
            ? ''
            : JSON.stringify(response).slice(0, 2000));
        if (response.status === 'compiled')
            steps = response.steps;
        strict_1.default.equal(steps.length, chain.length);
    });
    await t.test('every step gives the same bytes on the reference path', async () => {
        strict_1.default.equal(steps.length, chain.length);
        await (0, compile_step_identity_js_1.assertEveryStepSameAsReferencePath)(request, steps);
    });
    await t.test('an added change compiles only itself, from the last recorded release', async () => {
        strict_1.default.equal(steps.length, chain.length);
        const added = index_js_1.CustomizationPatchSchema.parse({
            kind: 'addField',
            entity: 'northstar.app:entity.custom_equipment',
            field: { label: 'Added remark', type: 'text' },
            screens: 'record',
        });
        const sent = [];
        const started = performance.now();
        const response = await (0, index_js_1.compileInSandboxWithStepCache)({ ...request, chain: [...chain, added] }, cache, {}, (forwarded, options) => {
            sent.push(forwarded);
            return (0, index_js_1.compileInSandbox)(forwarded, options);
        });
        t.diagnostic(`added change: ${((performance.now() - started) / 1000).toFixed(1)} s`);
        strict_1.default.equal(response.status, 'compiled', response.status === 'compiled'
            ? ''
            : JSON.stringify(response).slice(0, 2000));
        strict_1.default.equal(sent.length, 1);
        strict_1.default.equal(sent[0].startAt, chain.length);
        strict_1.default.equal(sent[0].tip, steps.at(-1).release);
        if (response.status === 'compiled') {
            strict_1.default.equal(response.steps.length, chain.length + 1);
            // APP-SIZE-1: steps are kept packed, so one from before is not the
            // same object any more; it is the same to the byte, and the one
            // request above says that none of them was compiled again.
            response.steps
                .slice(0, chain.length)
                .forEach((step, index) => strict_1.default.ok((0, node_v8_1.serialize)(step).equals((0, node_v8_1.serialize)(steps[index])), `step ${String(index)} is not the one that was kept`));
        }
    });
});
