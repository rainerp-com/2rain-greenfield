"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-56 (estimate 651 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const dispatch_definition_js_1 = require("../helpers/dispatch-definition.js");
const dispatch_journey_js_1 = require("../helpers/dispatch-journey.js");
const request_work_meter_js_1 = require("../../packages/postgres-provider/src/request-work-meter.js");
for (const business of dispatch_definition_js_1.businesses)
    (0, node_test_1.default)(business.job + ': each confirmed assignment opens the same job', async () => {
        await (0, dispatch_journey_js_1.withDispatchDay)(business, async ({ definition, owner, url, window, ids }) => {
            const part = await window();
            strict_1.default.equal(part.zone, 'America/New_York', 'the dispatch day used the tenant calendar');
            strict_1.default.equal(Date.parse(part.end) - Date.parse(part.start), 25 * 3600000);
            strict_1.default.ok(part.segments.some((s) => s.kind === 'booking' &&
                s.ownerId === owner.recordId &&
                s.state === 'confirmed'));
            const serve = async (target) => {
                const response = await fetch(target, { headers: dispatch_journey_js_1.manager }), html = await response.text();
                strict_1.default.equal(response.status, 200, html.slice(-1800));
                return { response, html };
            };
            await serve(url);
            const { response, html } = await serve(url);
            const start = html.indexOf('data-platform-slot="calendar:calendarEntries"');
            strict_1.default.ok(start >= 0, html.slice(-1800));
            const rows = html.slice(start);
            const links = [
                ...rows.matchAll(/<a class="timeline-assignment" href="([^"]+)"><svg[^>]*><rect[^>]*\/><\/svg><span>R-204<\/span><\/a>/gu),
            ].map((m) => m[1]);
            strict_1.default.equal(links.length, business.positions.length, 'an assigned typed diary lost its job');
            strict_1.default.equal(new Set(links).size, 1, 'bars for the same job opened different records');
            strict_1.default.ok(links[0].includes(owner.recordId));
            for (const [index, source] of definition.sources.entries()) {
                const opening = '<section class="timeline-row" data-resource-type="' +
                    source.resourceEntityId +
                    '" data-resource-id="' +
                    ids[index] +
                    '">';
                const typedRow = rows.split(opening)[1]?.split('</section>')[0];
                strict_1.default.ok(typedRow?.includes(' · ' + source.roleLabel + ' · confirmed'));
                const [entry] = (await window({}, index)).segments;
                strict_1.default.ok(entry?.kind === 'booking' && entry.slotId === source.slotId);
                strict_1.default.deepEqual([Date.parse(entry.start), Date.parse(entry.end)], dispatch_journey_js_1.assignmentHours[index].map((h) => Date.parse(dispatch_journey_js_1.day + 'T' + h + 'Z')));
            }
            strict_1.default.match(rows, /GMT-4/u);
            strict_1.default.match(rows, /GMT-5/u);
            strict_1.default.ok(new Set(ids).size < ids.length);
            const work = (0, request_work_meter_js_1.parseServerTiming)(response.headers.get('server-timing'));
            strict_1.default.ok(work);
            strict_1.default.ok(work.transactions <= 2 &&
                work.statements <= 40 &&
                work.authorization <= 3, JSON.stringify(work));
            const followed = await serve(new URL(links[0].replaceAll('&amp;', '&'), url));
            strict_1.default.ok(followed.html.includes(owner.recordId));
            const generic = new URL(url);
            generic.searchParams.set('surface', definition.ordinary.surfaceId);
            const ordinary = await serve(generic);
            strict_1.default.match(ordinary.html, />R-204<\/span><\/a>/u);
        });
    });
