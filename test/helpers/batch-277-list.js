"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.listOfLines = listOfLines;
/** BATCH-277: the list of the day over the lines that each book a machine
 * (`several-units-steps.ts`), opened and read as its page does it. */
const strict_1 = __importDefault(require("node:assert/strict"));
const agent_world_js_1 = require("../agent/agent-world.js");
const daily_stock_world_js_1 = require("./daily-stock-world.js");
const proof_world_js_1 = require("./proof-world.js");
const several_units_js_1 = require("./several-units.js");
const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
async function listOfLines(w, day) {
    const { runtime } = w.app;
    const { tenantId, environmentId } = runtime.identity;
    const scope = { tenantId, environmentId };
    await (0, daily_stock_world_js_1.openDailyStock)(w.pool, scope, ['pickList']);
    await (0, daily_stock_world_js_1.managerIsOwner)({ app: w.app }, w.pool, scope);
    const { dailyStock } = runtime;
    const as = (work) => runtime.entry.run(manager, (view) => work(view));
    strict_1.default.equal(await as((view) => dailyStock.setPart(view, {
        company: agent_world_js_1.COMPANY,
        part: 'pickList',
        itemId: null,
        on: true,
    })), null);
    strict_1.default.equal(await as((view) => dailyStock.sheet.setSource(view, agent_world_js_1.COMPANY, {
        entityId: (0, proof_world_js_1.entity)(several_units_js_1.UNIT),
        stages: [`${proof_world_js_1.N}state.${several_units_js_1.UNIT}_agreed`],
        dayField: (0, proof_world_js_1.field)(`${several_units_js_1.UNIT}_starts_at`),
        unitPlaces: {},
    }, true)), null);
    const sheet = async (place = null) => {
        const read = await as((view) => dailyStock.sheet.sheet(view, agent_world_js_1.COMPANY, {
            from: day,
            to: day,
            undated: false,
        }));
        strict_1.default.ok(!('withheld' in read), JSON.stringify(read));
        return (0, daily_stock_world_js_1.ofPlace)(read, place);
    };
    /** [place, what, whose line, why its place is not known] */
    const units = async (place = null) => (await sheet(place)).groups
        .flatMap((group) => group.units.map((unit) => [
        group.place,
        unit.what,
        unit.record.recordId,
        unit.noPlace ?? null,
    ]))
        .sort((a, b) => String(a[1]).localeCompare(String(b[1])));
    /** What a reader of it is told, in words. */
    const page = async () => (0, daily_stock_world_js_1.toldOf)(await sheet());
    const offers = async () => (await as((view) => dailyStock.sheet.offers(view, agent_world_js_1.COMPANY))).filter(({ entityId }) => entityId === (0, proof_world_js_1.entity)(several_units_js_1.UNIT));
    return { sheet, units, page, offers };
}
