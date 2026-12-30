"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-401 (estimate 172 s)
// P2P-2 PROGRESS-CHAIN across releases (fix round 2, confirm item 1): a
// successor release drops the reversal link (design note 3.4's return shape, a
// reduce link on received). Reversed rows posted before stay netted in the
// chained cap, and the older release's reversal types still guard the reader.
// One chain only: a successor compile and activation costs about 40 s here, and
// the generic claims are proven on both chains in progress-chain.test.ts.
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/customization/src/index.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const progress_chain_js_1 = require("../fixtures/progress-chain.js");
const node_test_1 = __importDefault(require("node:test"));
const progress_chain_suite_js_1 = require("../helpers/progress-chain-suite.js");
for (const names of [progress_chain_js_1.SALES_CHAIN])
    (0, node_test_1.default)('P2P-2 chained progress across releases on the ' + (0, progress_chain_suite_js_1.chainLabel)(names), { timeout: 900_000 }, (t) => (0, progress_chain_suite_js_1.inChain)(t, names, async (suite) => {
        const { t, label, authored, initial, databaseUrl, kinds, order, post, refusedPost, nets, pin, pinOf, sqlRead, withoutReadGrant, use, } = suite;
        // Posted under the first release: 100 received, 20 reversed, 80 billed.
        const reversed = await order();
        await post(kinds.receive, reversed, '100');
        await post(kinds.reverse, reversed, '20');
        await post(kinds.bill, reversed, '80');
        const plain = await order('10');
        await post(kinds.receive, plain, '10');
        // The successor drops the reversal link and its reader entries.
        const next = structuredClone(authored);
        const reverseLink = 'northstar.app:link.' + kinds.reverse;
        next.progressLinks = next.progressLinks.filter((l) => l.id !== reverseLink);
        for (const q of next.queries)
            if (q.readModel?.binding)
                for (const type of [kinds.reverse, kinds.reverse + '_lines'])
                    delete q.readModel.queries[(0, progress_chain_suite_js_1.id)('entity', type)];
        const successor = (0, line_totals_fixture_js_1.rentalApplication)(next, (0, index_js_1.customPermissionBindings)(next), (0, composed_application_runtime_js_1.parseCompiledApplication)(initial).application);
        const advanced = await (0, customization_fixture_js_1.startRuntime)(databaseUrl, 'progress-chain', {
            compiledApplication: {
                schemaVersion: 'northstar.web:compiled-application-release/v2',
                bootstrap: initial.bootstrap,
                applications: [initial.application, successor.application],
            },
        });
        use(advanced);
        strict_1.default.notEqual(advanced.activeReleaseId, pin.release, JSON.stringify(advanced.customizationUpgrade));
        const at = await pinOf(advanced);
        await t.test('a release that drops the reversal link never makes reversed units billable again' +
            ' / ' +
            label, async () => {
            strict_1.default.match(await refusedPost(kinds.bill, reversed, '1'), /PROGRESS_QUANTITY_EXCEEDED/u, 'a reversed unit became billable again');
            strict_1.default.deepEqual(await nets(reversed), {
                received: '80',
                billed: '80',
            });
            // The reader withholds a row it cannot attribute (X31 rule).
            strict_1.default.equal(await sqlRead('billed', reversed, agent_world_js_1.COMPANY, { at }), null, 'a dropped reversal link staged a billable row');
            // A plain line still bills under the successor.
            await post(kinds.bill, plain, '10');
        });
        await t.test('an older release still guards the reader with its reversal link types' +
            ' / ' +
            label, async () => {
            const src = await order('10');
            await post(kinds.receive, src, '3');
            strict_1.default.equal((await sqlRead('billed', src, agent_world_js_1.COMPANY, { at }))?.remaining, '3');
            for (const type of [kinds.reverse, kinds.reverse + '_lines'])
                await withoutReadGrant(type, async () => {
                    strict_1.default.equal(await sqlRead('billed', src, agent_world_js_1.COMPANY, { at }), null, 'an older release reversal type was not guarded: ' + type);
                });
        });
    }));
