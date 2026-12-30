"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-794 (estimate 90 s)
/**
 * CANCELLED-ASKS-1: what is still to bill. A phase is agreed at 10,000.00.
 * Dropped, the project keeps what was agreed and asks for nothing; taken up
 * again, 10,000.00 is still to bill. (While an issued bill stands, dropping
 * is refused: the bill is voided first.)
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const billed_shares_fixture_js_1 = require("../helpers/billed-shares-fixture.js");
const billed_shares_world_js_1 = require("../helpers/billed-shares-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
(0, node_test_1.default)('CANCELLED-ASKS-1: a dropped record has nothing still to bill, and what was billed stays', { timeout: 900_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('cancelled-asks-billed', async ({ connection, pool }) => {
        const options = {
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'cancelled-asks-billed',
        };
        const app = await (0, composition_root_js_1.startComposedApplication)({ ...options, port: 0 });
        const opened = await (0, composition_root_js_1.openCustomizeService)(options);
        try {
            for (const change of [
                (0, billed_shares_fixture_js_1.types)(),
                (0, billed_shares_fixture_js_1.shares)(),
                {
                    kind: 'extendLifecycle',
                    entity: billed_shares_fixture_js_1.PROJECT,
                    states: [{ label: 'Dropped' }],
                    transitions: [
                        { label: 'Drop', from: 'Open', to: 'Dropped', cancels: true },
                        { label: 'Take up again', from: 'Dropped', to: 'Open' },
                    ],
                },
            ]) {
                const drafted = await opened.service.draft(change, 'visualBuilder');
                strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
                await opened.service.approve(drafted.patchId);
                const live = await opened.service.activate(drafted.patchId);
                strict_1.default.equal(live.status, 'activated', JSON.stringify(live));
            }
            const w = await (0, billed_shares_world_js_1.sharesWorld)(app.runtime, pool, String(connection.database));
            const p = await w.project('Hall', [['Frame', '10000', '0']]);
            const move = async (action) => {
                const done = await w.world.invoke(`custom_project_action_${action}`, {
                    recordId: p.id,
                    expectedRevision: (await w.world.read('custom_project', p.id))
                        .revision,
                });
                strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
            };
            const billed = /Billed so far 0 %, CAD 0\.00 of CAD 10,000\.00\./u;
            const asks = /At most 100 % more, CAD 10,000\.00, is still to bill\./u;
            const open = await w.page(p.id);
            strict_1.default.match(open, billed);
            strict_1.default.match(open, asks);
            await move('drop');
            const over = await w.page(p.id);
            strict_1.default.match(over, billed, 'what was billed went out of sight');
            strict_1.default.doesNotMatch(over, /still to bill/u, 'a dropped record still asks to be billed');
            strict_1.default.match(over, /This record is cancelled: no button bills the other CAD 10,000\.00\. Bill by hand what is still owed\./u);
            await move('take_up_again');
            strict_1.default.match(await w.page(p.id), asks);
        }
        finally {
            await opened.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
