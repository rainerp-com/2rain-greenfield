"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-743 (estimate 150 s)
/**
 * BUTTON-ACTS-2: a money document brings its buttons "Mark as sent" and "Not
 * sent after all" with it, written into the change while it is drafted. They are
 * worked out before the one compile of the design: a draft that brings buttons
 * waits no longer than one that brings none.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_child_process_1 = require("node:child_process");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const linked_document_draft_js_1 = require("../../packages/customization/src/linked-document-draft.js");
const postgres_js_1 = require("../helpers/postgres.js");
const N = 'northstar.app:';
(0, node_test_1.default)('a draft that brings buttons is compiled once', async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('one-compile', async ({ connection: c, pool }) => {
        const options = {
            databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
            tenantSlug: 'one-compile',
        };
        const app = await (0, composition_root_js_1.startComposedApplication)({ ...options, port: 0 });
        let compiles = 0;
        const opened = await (0, composition_root_js_1.openCustomizeService)({
            ...options,
            sandboxLaunch: (path, execArgv, env) => {
                compiles += 1;
                return (0, node_child_process_1.fork)(path, [], {
                    env,
                    execArgv: [...execArgv],
                    serialization: 'advanced',
                    stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
                });
            },
        });
        try {
            compiles = 0;
            const drafted = await opened.service.draft({
                kind: 'changeSet',
                patches: (0, linked_document_draft_js_1.openDocument)(`${N}entity.custom_kiln_bill`, 'Kiln bill', `${N}entity.party`, 'KB'),
            }, 'visualBuilder');
            strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
            strict_1.default.equal(compiles, 1, 'the design was compiled again');
            // And the buttons are in what was recorded.
            const { rows } = await pool.query(`SELECT convert_from(payload,'UTF8') AS payload FROM platform.customization_patches WHERE patch_id=$1`, [drafted.patchId]);
            const { patches } = JSON.parse(rows[0].payload);
            strict_1.default.deepEqual(patches
                .flatMap(({ buttons }) => buttons ?? [])
                .map(({ target }) => target.action)
                .sort(), ['markSent', 'takeBackSent']);
        }
        finally {
            await opened.close();
            await app.close();
        }
    });
});
