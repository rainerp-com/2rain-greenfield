"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-761 (estimate 300 s)
/**
 * LINES-AT-ONCE-1: a type a company makes this morning in Customize, with a
 * program of its own on every line. A change of that design between the look
 * and the press is said, and nothing is made.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const given_record_world_js_1 = require("../helpers/given-record-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const ready = (found) => {
    strict_1.default.equal(found.status, 'ready', JSON.stringify(found).slice(0, 2000));
    return found;
};
(0, node_test_1.default)('a type made in Customize, with a program on every line', async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('record-with-lines-customize', async ({ connection: c, pool }) => {
        const options = {
            databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
            tenantSlug: 'record-with-lines-customize',
        };
        const app = await (0, composition_root_js_1.startComposedApplication)({ ...options, port: 0 });
        const opened = await (0, composition_root_js_1.openCustomizeService)(options);
        const live = async (patches) => {
            const draft = await opened.service.draft((patches.length === 1
                ? patches[0]
                : { kind: 'changeSet', patches }), 'visualBuilder');
            strict_1.default.ok(draft.status === 'drafted', JSON.stringify(draft));
            await opened.service.approve(draft.patchId);
            await opened.service.activate(draft.patchId);
        };
        try {
            await live((0, given_record_world_js_1.festivalTypes)());
            const world = (0, agent_world_js_1.worldOver)(app.runtime, String(c.database));
            const w = (0, given_record_world_js_1.festivalOf)({
                f: { app, scope: agent_world_js_1.COMPANY, pool, invoke: undefined },
            });
            await world.create('custom_kite_maker', {
                name: 'Breeze Works',
                code: 'BW',
                usual_price: '11.5',
                most_pieces: '1000',
            });
            const lines = (count) => [
                {
                    entityId: given_record_world_js_1.KITES,
                    rows: (0, given_record_world_js_1.kites)(count).map((row) => ({
                        ...row,
                        links: { [(0, given_record_world_js_1.of)(given_record_world_js_1.KITES, 'relation', 'maker')]: 'BW' },
                    })),
                },
            ];
            const bags = (seen, line) => seen.lines[0].rows[line - 1].cells.find(({ column }) => column === 'Bags')?.value;
            await t.test('a design that changes is read again first', async () => {
                const request = w.ask({ lines: lines(20) });
                const first = ready(await w.look(request));
                strict_1.default.equal(bags(first, 20), undefined);
                // The company puts a program on its lines; what it writes is read first.
                await live([(0, given_record_world_js_1.bagsProgram)()]);
                const before = await w.counts();
                const press = await w.make(request, first.seen);
                strict_1.default.ok(press.status === 'changed', JSON.stringify(press));
                strict_1.default.equal(bags(press.now, 20), '2');
                strict_1.default.equal('rules' in press, false);
                strict_1.default.deepEqual(await w.counts(), before);
            });
            await t.test('a program on every line: fifty at once', async () => {
                const request = w.ask({ lines: lines(50) });
                let at = performance.now();
                const seen = ready(await w.look(request));
                const looked = performance.now() - at;
                at = performance.now();
                const made = await w.make(request, seen.seen);
                t.diagnostic(`50 lines with a program each: look ${String(Math.round(looked))} ms, press ${String(Math.round(performance.now() - at))} ms`);
                strict_1.default.equal(made.status, 'made', JSON.stringify(made).slice(0, 900));
                strict_1.default.deepEqual(await w.look(w.ask({ lines: lines(51) })), {
                    status: 'refused',
                    reason: 'At most 50 lines on which a program of your company runs can be made at once; these are 51.',
                });
            });
        }
        finally {
            await opened.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
