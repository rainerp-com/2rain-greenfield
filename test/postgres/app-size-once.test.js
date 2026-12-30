"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-621 (estimate 260 s)
/**
 * APP-SIZE-1, cure 1: the offers of Customize are worked out once for the
 * design that is live, and the requests of one release share its text; a
 * go-live and a rollback made through the Customize service are seen at the
 * very next opening.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const postgres_js_1 = require("../helpers/postgres.js");
(0, node_test_1.default)('Customize offers the live design, worked out once, across a go-live and a rollback', async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('app-size-once', async ({ connection }) => {
        const options = {
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'app-size-once',
        };
        const app = await (0, composition_root_js_1.startComposedApplication)({ ...options, port: 0 });
        const { service, close } = await (0, composition_root_js_1.openCustomizeService)(options);
        try {
            const page = (actor) => app.runtime.entry.run({ headers: { cookie: `northstar-demo-actor=${actor}` } }, (view) => Promise.resolve(view));
            const text = (view) => view.projections.surface.payload;
            const offers = async () => {
                const targets = await service.targets();
                return {
                    targets,
                    visits: targets.recordTypes.some(({ label }) => label === 'Visits'),
                };
            };
            const blank = await offers();
            const before = await page('manager');
            const other = await page('buyer');
            strict_1.default.equal(text(other), text(before), 'a request copied the release');
            strict_1.default.notEqual(other.principalId, before.principalId);
            strict_1.default.equal(blank.visits, false);
            strict_1.default.equal((await offers()).targets.recordTypes, blank.targets.recordTypes, 'a second opening worked the offers out again');
            const draft = await service.draft({
                kind: 'addRecordType',
                label: 'Visits',
                companyOwnership: 'entityOwned',
                fields: [{ label: 'Name', type: 'text', required: true }],
            }, 'visualBuilder');
            strict_1.default.ok(draft.status === 'drafted', JSON.stringify(draft));
            await service.approve(draft.patchId);
            strict_1.default.equal((await offers()).visits, false, 'offered before it is live');
            await service.activate(draft.patchId);
            strict_1.default.ok((await offers()).visits, 'the go-live is not seen');
            const after = await page('manager');
            strict_1.default.notEqual(after.release.releaseId, before.release.releaseId);
            strict_1.default.notEqual(text(after), text(before));
            await service.rollback();
            strict_1.default.equal((await offers()).visits, false, 'the rollback is not seen');
        }
        finally {
            await close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
