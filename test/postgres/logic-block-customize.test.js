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
// postgres-suite: postgres-374 (estimate 161 s)
/**
 * SANDBOXED-LOGIC-1 on PostgreSQL: a calculation through the in-app Customize
 * path. The form's draft with a failing example records nothing; the
 * scripted assistant proposes the same member, reads the failure and repairs
 * it; a different person's approval runs every example again in the sandbox
 * and refuses when one no longer returns its expected output (here the
 * child claims a pass the returned values contradict); the approved block is
 * activated into the release, and saving the same ID again is its next
 * version. The approval check is the expected-red control
 * (test/evidence/SANDBOXED-LOGIC-1.expected-red.json).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_child_process_1 = require("node:child_process");
const node_events_1 = require("node:events");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const sandbox_js_1 = require("../../packages/customization/src/sandbox.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const drafting_kind_choice_js_1 = require("../helpers/drafting-kind-choice.js");
const logic_block_fixture_js_1 = require("../helpers/logic-block-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const member = { kind: 'saveLogicBlock', block: logic_block_fixture_js_1.RENTAL_CHARGE };
const failing = {
    kind: 'saveLogicBlock',
    block: {
        ...logic_block_fixture_js_1.RENTAL_CHARGE,
        examples: [
            logic_block_fixture_js_1.RENTAL_CHARGE.examples[0],
            {
                ...logic_block_fixture_js_1.RENTAL_CHARGE.examples[1],
                output: { ...logic_block_fixture_js_1.RENTAL_CHARGE.examples[1].output, charge: 7084 },
            },
        ],
    },
};
(0, node_test_1.default)('a calculation is drafted by the form or the assistant only when its examples pass, and approved only when they pass again', { timeout: 900_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('logic-block-customize', async ({ connection }) => {
        const options = {
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'logic-block-customize',
        };
        // The approval-time child, when told to, claims every example passed
        // while returning a different charge: only the parent's own
        // comparison of the returned values can refuse it.
        let lie = false;
        const launches = [];
        const sandboxLaunch = (path, execArgv, env) => {
            launches.push(path);
            if (!(lie && path.endsWith('logic-block-draft-worker.ts')))
                return (0, node_child_process_1.fork)(path, [], {
                    env,
                    execArgv: [...execArgv],
                    serialization: 'advanced',
                    stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
                });
            const child = new node_events_1.EventEmitter();
            Object.assign(child, {
                kill: () => true,
                send: () => {
                    setImmediate(() => child.emit('message', {
                        protocol: sandbox_js_1.SANDBOX_PROTOCOL_VERSION,
                        response: JSON.stringify({
                            status: 'passed',
                            examples: logic_block_fixture_js_1.RENTAL_CHARGE.examples.map((example) => ({
                                label: example.label,
                                passed: true,
                                expected: example.output,
                                actual: {
                                    values: {
                                        ...example.output,
                                        charge: Number(example.output.charge) + 1,
                                    },
                                },
                            })),
                        }),
                    }));
                    return true;
                },
            });
            return child;
        };
        const conversations = [];
        const app = await (0, composition_root_js_1.startComposedApplication)({ ...options, port: 0 });
        const opened = await (0, composition_root_js_1.openCustomizeService)({
            ...options,
            sandboxLaunch,
            draftingProvider: () => Promise.resolve((0, drafting_kind_choice_js_1.scriptedDrafter)([
                (conversation) => {
                    conversations.push(JSON.stringify(conversation));
                    return {
                        toolCalls: [
                            {
                                name: customization.DRAFT_CUSTOMIZATION_TOOL,
                                input: failing,
                            },
                        ],
                    };
                },
                (conversation) => {
                    conversations.push(JSON.stringify(conversation));
                    return {
                        toolCalls: [
                            {
                                name: customization.DRAFT_CUSTOMIZATION_TOOL,
                                input: member,
                            },
                        ],
                    };
                },
            ])),
        });
        try {
            const before = (await opened.service.status()).patches.length;
            // The Customize form: a failing example records nothing.
            const refused = await opened.service.draft(failing, 'visualBuilder');
            strict_1.default.equal(refused.status, 'invalid', JSON.stringify(refused));
            strict_1.default.match(refused.issues.join(' '), /two-day minimum with 15% off” expected .*7084.* but got .*7083/u);
            strict_1.default.equal((await opened.service.status()).patches.length, before);
            // "Run examples" checks without recording.
            const check = await opened.service.checkLogicBlock(logic_block_fixture_js_1.RENTAL_CHARGE);
            strict_1.default.equal(check.status, 'passed', JSON.stringify(check));
            strict_1.default.equal((await opened.service.status()).patches.length, before);
            // The assistant proposes the same member, reads the failing
            // example and repairs it through the same draft.
            const drafted = await opened.service.draftFromRequest('Calculate rental charges using our weekend rates, a two-day minimum and customer discounts.');
            strict_1.default.equal(drafted.status, 'drafted', JSON.stringify(drafted));
            strict_1.default.match(conversations.at(-1) ?? '', /expected .*7084/u);
            const { patchId, renderedDiff } = drafted;
            strict_1.default.match(renderedDiff, /Adds calculation “Rental charge”/u);
            strict_1.default.match(renderedDiff, /cannot read other records, post, approve/u);
            strict_1.default.match(renderedDiff, /Example “Friday to Sunday, no discount”/u);
            const form = customization.logicBlockFromForm(customization.logicBlockForm(logic_block_fixture_js_1.RENTAL_CHARGE));
            strict_1.default.equal((0, index_js_1.canonicalize)(form), (0, index_js_1.canonicalize)(member));
            // Approval runs every example again; a contradicted pass refuses.
            lie = true;
            await strict_1.default.rejects(() => opened.service.approve(patchId), (error) => {
                strict_1.default.equal(error.code, 'CUSTOMIZE_LOGIC_BLOCK_EXAMPLE_FAILED', 'a calculation whose example failed at approval was approved');
                strict_1.default.match(error.message ?? '', /expected .*40000.* but got .*40001/u);
                return true;
            });
            lie = false;
            const approvals = launches.filter((path) => path.endsWith('logic-block-draft-worker.ts')).length;
            await opened.service.approve(patchId);
            strict_1.default.equal(launches.filter((path) => path.endsWith('logic-block-draft-worker.ts')).length, approvals + 1, 'approval did not run the examples again');
            const activation = await opened.service.activate(patchId);
            strict_1.default.equal(activation.status, 'activated', JSON.stringify(activation));
            // The same ID again is the block's next version in the lineage.
            const next = await opened.service.draft({
                kind: 'saveLogicBlock',
                block: { ...logic_block_fixture_js_1.RENTAL_CHARGE, label: 'Rental charge with minimum' },
            }, 'visualBuilder');
            strict_1.default.equal(next.status, 'drafted', JSON.stringify(next));
            strict_1.default.match(next.renderedDiff, /Updates calculation “Rental charge with minimum” \(rental-charge\)/u);
        }
        finally {
            await opened.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
