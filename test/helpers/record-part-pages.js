"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.drawnFrom = exports.orderedText = exports.drawnByDefault = exports.knownRows = void 0;
exports.knownHtml = knownHtml;
exports.knownText = knownText;
exports.placedWords = placedWords;
exports.linkedStepsHtml = linkedStepsHtml;
/**
 * RECORD-PARTS-1: what a record page says in a part an engine fills, read by
 * the ID of its source, whatever the part is called and wherever it stands.
 */
const component_registry_js_1 = require("../../apps/web/src/component-registry.js");
require("../../apps/web/src/engine-answers/index.js");
const presses_js_1 = require("../../apps/web/src/engine-answers/presses.js");
const surface_composition_js_1 = require("../../apps/web/src/surface-composition.js");
const surface_runtime_js_1 = require("../../apps/web/src/surface-runtime.js");
const engine_source_reads_js_1 = require("../../packages/postgres-provider/src/engine-source-reads.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const words = (html) => html
    .replaceAll(/<[^>]+>/gu, ' ')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&')
    .replaceAll(/\s+/gu, ' ')
    .trim();
/** The markup of one source on a page; null when it is not there. */
function knownHtml(html, source) {
    const at = html.indexOf(`data-known="${source}"`);
    if (at < 0)
        return null;
    const ends = ['data-known="', '</section>']
        .map((end) => html.indexOf(end, at + 12))
        .filter((end) => end > 0);
    return html.slice(html.indexOf('>', at) + 1, Math.min(...ends));
}
/** What these sources say, one after the other; null when none is there. */
function knownText(html, ...sources) {
    const said = sources.flatMap((source) => knownHtml(html, source) ?? []);
    return said.length ? words(said.join(' ').replace(/<div $/u, '')) : null;
}
/** The rows of a source, each as the words of its cells. */
const knownRows = (html, source) => [
    ...(knownHtml(html, source) ?? '').matchAll(/<tr role="row" data-known-row="[^"]*">([\s\S]*?)<\/tr>/gu),
].map(([, row]) => [...row.matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gu)].map(([, cell]) => words(cell)));
exports.knownRows = knownRows;
/** These answers, drawn as the default arrangement draws them. */
const drawnByDefault = (answers) => index_js_1.DEFAULT_RECORD_PARTS.map(({ title, entries }) => (0, component_registry_js_1.renderKnownPart)({
    data: { status: 'READY', records: [], known: answers },
    surfaces: [],
    view: {},
}, title, entries, title)).join('');
exports.drawnByDefault = drawnByDefault;
/** What is ordered for a record and not billed, with its order lines. */
const orderedText = (html) => knownText(html, 'northstar.costing:source.ordered', 'northstar.costing:source.ordered_lines');
exports.orderedText = orderedText;
/** What one source answers when the process composed only these reads, drawn
 * as the default arrangement draws it. */
const drawnFrom = async (source, engines, more = {}) => (0, exports.drawnByDefault)(await (0, engine_source_reads_js_1.answersOfRecord)({
    view: {},
    record: { entityId: 'app:entity.any', recordId: 'any', values: {} },
    company: 'company',
    companies: ['company'],
    working: 'company',
    query: new URLSearchParams(),
    beside: {},
    names: {
        own: 'Record',
        type: () => undefined,
        link: () => undefined,
        title: () => 'Record',
    },
    ...more,
    engines,
}, new Set([source])));
exports.drawnFrom = drawnFrom;
/** What these sources tell a person of one record in a part its company placed,
 * by the reads this process composed: null where a source says nothing. */
async function placedWords(at, ...sources) {
    const { view, engines, company } = at;
    const known = await (0, engine_source_reads_js_1.answersOfRecord)({
        view,
        engines,
        company,
        companies: [company],
        working: company,
        record: { revision: 1, values: {}, ...at.record },
        query: new URLSearchParams(),
        placed: new Set(sources),
        beside: {},
        names: {
            own: 'Record',
            type: () => undefined,
            link: () => undefined,
            title: () => 'Record',
        },
        page: (0, surface_runtime_js_1.pageForEngines)(view, engines),
    }, new Set(sources));
    return Object.fromEntries(sources.map((source) => {
        const answer = known.find((one) => one.source === source);
        const html = (0, component_registry_js_1.renderKnownPart)({
            data: { status: 'READY', records: [], known },
            surfaces: [],
            view: {},
        }, 'Part', [
            {
                source,
                show: 'table',
                columns: answer?.columns.map(({ columnId }) => ({ columnId })) ?? [],
            },
        ], 'part', true);
        return [source, html ? knownText(html, source) : null];
    }));
}
/** What presses of other records did on this one, as its page says it. */
async function linkedStepsHtml(view, entityId, recordId, company, gateways) {
    const answer = await (0, presses_js_1.linkedStepsAnswer)({
        view,
        record: { entityId, recordId },
        company,
        operationGateway: gateways.operationGateway,
        page: (0, surface_runtime_js_1.pageForEngines)(view, gateways),
        names: {
            own: 'Record',
            type: (id) => (0, surface_composition_js_1.recordTypeLabel)(view, id),
            link: () => undefined,
            title: () => 'Record',
        },
    });
    return answer ? (0, exports.drawnByDefault)([answer]) : '';
}
