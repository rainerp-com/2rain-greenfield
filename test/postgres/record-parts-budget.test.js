"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-685 (estimate 120 s)
/**
 * RECORD-PARTS-1: a page with everything the system knows placed on it by its
 * company makes no more work in the database than the page did before anybody
 * arranged it. What only the page itself offers (its own facts, its lines) is
 * read already and costs nothing; rows of another type are one list more, in
 * the page's own snapshot. Nothing of the design is walked for a part.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/customization/src/index.js");
const request_work_meter_js_1 = require("../../packages/postgres-provider/src/request-work-meter.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const part_for_record_world_js_1 = require("../helpers/part-for-record-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const PAGE = `${part_for_record_designs_js_1.ns}surface.${part_for_record_designs_js_1.JOB}_detail`;
(0, node_test_1.default)('a page with every part placed causes no more database work than before', { timeout: 600_000 }, async () => {
    const design = (0, part_for_record_designs_js_1.changed)((0, part_for_record_designs_js_1.withOrderingFor)(), {
        kind: 'declareChangeHistory',
        entity: `${part_for_record_designs_js_1.ns}entity.${part_for_record_designs_js_1.JOB}`,
        show: true,
    });
    await (0, postgres_js_1.withEphemeralPostgres)('record-parts-budget', async ({ connection, pool }) => {
        const w = await (0, part_for_record_world_js_1.partForRecordService)(design, undefined, 'record-parts-budget', connection, pool);
        try {
            const hose = await w.item('HOSE');
            const job = await w.job('Job 21', [[hose, '5']]);
            await w.order('Order 77', [
                { item: hose, quantity: '4', for: job.lines[0] },
            ]);
            const target = `${w.origin}/?${new URLSearchParams({
                surface: PAGE,
                record: job.recordId,
                [`${part_for_record_designs_js_1.ns}parameter.${part_for_record_designs_js_1.JOB}_get_legal_entity_scope`]: w.scope[2],
            }).toString()}`;
            /** The third load, warm. */
            const loaded = async () => {
                let response;
                let html = '';
                for (let load = 0; load < 3; load += 1) {
                    response = await fetch(target, {
                        headers: { cookie: 'northstar-demo-actor=manager' },
                    });
                    html = await response.text();
                    strict_1.default.equal(response.status, 200);
                }
                const counts = (0, request_work_meter_js_1.parseServerTiming)(response.headers.get('server-timing'));
                strict_1.default.ok(counts);
                return { html, counts };
            };
            const sourcesOn = (html) => [...html.matchAll(/data-known="([^"]+)"/gu)].map(([, id]) => id);
            const before = await loaded();
            strict_1.default.ok(sourcesOn(before.html).length >= 2);
            const page = (0, index_js_1.customizationTargets)(design).layouts.find(({ body }) => body.surfaceId === PAGE && body.mode === 'detail');
            const placed = (sources) => sources.sources.map(({ sourceId, columns }) => ({
                source: sourceId,
                show: 'table',
                columns: columns
                    .slice(0, 16)
                    .map(({ columnId }) => ({ columnId })),
            }));
            const engines = {
                ...page.known,
                sources: page.known.sources.filter(({ sourceId }) => !sourceId.startsWith('page:linked/')),
            };
            strict_1.default.ok(engines.sources.length >= 5, 'too few to be a proof');
            await w.publish((0, index_js_1.layoutCommand)(page, {
                action: 'addPart',
                part: { label: 'Everything', entries: placed(engines) },
            }));
            const after = await loaded();
            strict_1.default.match(after.html, /<h2>Everything<\/h2>/u);
            strict_1.default.ok(sourcesOn(after.html).includes('page:facts') &&
                sourcesOn(after.html).some((id) => id.startsWith('page:lines/')));
            for (const count of [
                'transactions',
                'statements',
                'authorization',
                'repeats',
            ])
                strict_1.default.ok(after.counts[count] <= before.counts[count], `${count}: ${String(after.counts[count])} with every part placed, ${String(before.counts[count])} before`);
        }
        finally {
            await w.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
