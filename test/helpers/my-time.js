"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.myTime = myTime;
/**
 * SOURCES-MORE-1: a person's own time as the lists a company makes tell it. The
 * tests of the page "My time", which is such a list now, read it here.
 */
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const source_lists_js_1 = require("./source-lists.js");
const hours = (value) => typeof value === 'string' ? Number(value) : null;
async function myTime(runtime, view, { companies = [agent_world_js_1.COMPANY], days = true, } = {}) {
    const read = (list, company) => (0, source_lists_js_1.readSourceView)(runtime.queryGateway, view, `${agent_world_js_1.NS}:surface.custom_${list}_list`, 'Mine', company).catch((error) => {
        // The page says that the list is not this person's to open.
        if (!(error instanceof semantic_query_gateway_js_1.SemanticQueryPolicyDeniedError))
            throw error;
        return { rows: [], partly: true };
    });
    const time = await Promise.all(companies.map((company) => read('time', company)));
    const whole = days
        ? await Promise.all(companies.map((company) => read('whole_days', company)))
        : [];
    return {
        partly: time.some((one) => one.partly),
        rows: time.flatMap(({ rows }) => rows.map(({ rowId, recordId, values, text }) => ({
            entryId: rowId,
            recordId,
            title: text[index_js_1.TIME.title] ?? null,
            note: values[index_js_1.TIME.note] ?? null,
            marks: String(values[index_js_1.TIME.marks] ?? '')
                .split(' · ')
                .filter(Boolean),
            mine: values[index_js_1.TIME.mine] === 'true',
        }))),
        days: whole.flatMap(({ rows }) => rows.map(({ rowId, recordId, values, text }) => ({
            entryId: rowId,
            recordId,
            title: text[index_js_1.TIME.title] ?? null,
            hours: hours(values[index_js_1.TIME.hours]),
            onJobs: hours(values[index_js_1.TIME.onJobs]),
            onNoJob: hours(values[index_js_1.TIME.onNoJob]),
        }))),
    };
}
