"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.COMPANY = void 0;
exports.openShop = openShop;
const app_server_js_1 = require("../../apps/web/src/app-server.js");
const role_reads_fixture_js_1 = require("./role-reads-fixture.js");
const role_reads_world_js_1 = require("./role-reads-world.js");
Object.defineProperty(exports, "COMPANY", { enumerable: true, get: function () { return role_reads_world_js_1.COMPANY; } });
const source_lists_js_1 = require("./source-lists.js");
const time_clock_world_js_1 = require("./time-clock-world.js");
/** The shop of these changes, its pages over HTTP, and its lists as read. */
async function openShop(name, ...changes) {
    const w = await (0, role_reads_world_js_1.roleReadsWorldOf)(name, (0, role_reads_fixture_js_1.releaseWithGiving)(...changes));
    const { runtime } = w.world;
    let listsAreMade = false;
    let offered = null;
    const server = (0, app_server_js_1.createSurfaceRuntimeServer)(runtime.entry, 
    // As the real sign-in until a test says otherwise: no list can be made.
    Object.defineProperty({ ...runtime }, 'listsAreMade', {
        enumerable: true,
        get: () => listsAreMade,
    }), undefined, 
    // Customize, as far as the address asks it: null for whoever may not.
    () => Promise.resolve(offered && {
        targets: () => Promise.resolve({
            lists: offered.map((surfaceId) => ({
                surfaceId,
                ofSource: { row: '', isNew: true, ready: [] },
            })),
        }),
    }));
    await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const base = `http://127.0.0.1:${String(server.address().port)}`;
    return {
        ...w,
        /** A type's own list. */
        records: w.list,
        runtime,
        close: () => new Promise((resolve) => server.close(resolve)),
        /** Whether whoever may change the application can make such lists here. */
        makesLists: (can, sources = null) => {
            listsAreMade = can;
            offered = sources;
        },
        /** A page, or with `form` what it says once that was sent to it. */
        open: async (who, path, form) => {
            const response = await fetch(`${base}${path}`, {
                redirect: 'manual',
                headers: {
                    ...(0, time_clock_world_js_1.headers)(who.actor).headers,
                    ...(form && { origin: base }),
                },
                ...(form && { method: 'POST', body: new URLSearchParams(form) }),
            });
            return {
                status: response.status,
                to: decodeURIComponent(response.headers.get('location') ?? ''),
                html: await response.text(),
            };
        },
        list: (who, surface, label, company = role_reads_world_js_1.COMPANY) => w.run(who.actor, async (view) => {
            let untold;
            const read = await (0, source_lists_js_1.readSourceView)({
                invoke: async (...asked) => {
                    const answer = await runtime.queryGateway.invoke(...asked);
                    untold = answer.listCoverage?.untold;
                    return answer;
                },
            }, view, surface, label, company);
            return { ...read, untold };
        }),
    };
}
