"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.cents = exports.percentOff = exports.publish = exports.LARGE = exports.SMALL = exports.MIXERS = exports.PUMPS = void 0;
exports.enter = enter;
exports.confirm = confirm;
exports.named = named;
exports.moveKind = moveKind;
/**
 * PRICE-KIND-1 on PostgreSQL: what its test files share. Hires whose prices go
 * by the booked one and its kind, their prices typed on the record's own page.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const agent_world_js_1 = require("../agent/agent-world.js");
const rate_hires_js_1 = require("./rate-hires.js");
const NS = 'northstar.app:';
const TIMES = ['day', 'week', 'fourWeek'];
exports.PUMPS = {
    local: 'custom_hires',
    label: 'Hires',
    tools: 'Pumps',
    kinds: 'Kinds',
    schedule: 'end',
    rule: 'Pump rates',
    units: TIMES,
    prices: [],
    exchange: true,
};
/** Billed every 7 days, so a price could move between two bills. */
exports.MIXERS = {
    local: 'custom_long_hires',
    label: 'Long hires',
    tools: 'Mixers',
    kinds: 'Sizes',
    schedule: 'days7',
    rule: 'Mixer rates',
    units: TIMES,
    prices: [],
};
exports.SMALL = ['90.00', '330.00', '840.00'];
exports.LARGE = ['', '600.00', '1500.00'];
/** One price form of the record's page, filled in and sent for review. */
async function enter(on, kind, amounts, others = {}) {
    const form = (0, rate_hires_js_1.controls)(await on.get(true), 'name="priceAmount0"', ...(kind === null
        ? ['name="priceFrom"']
        : [`name="priceKind" value="${kind}"`]));
    return on.post({
        ...form,
        ...Object.fromEntries(amounts.map((amount, k) => [`priceAmount${String(k)}`, amount])),
        ...('priceFrom' in form && { priceFrom: '2026-01-01' }),
        ...others,
    });
}
/** A review confirmed; what it said. */
async function confirm(on, shown) {
    strict_1.default.equal(shown.status, 200, (0, rate_hires_js_1.words)(shown.html));
    const done = await on.post((0, rate_hires_js_1.controls)(shown.html, 'confirmationGrant'));
    strict_1.default.equal(done.status, 303, (0, rate_hires_js_1.words)(done.html));
    return (0, rate_hires_js_1.words)(shown.html);
}
const publish = async (...entered) => confirm(entered[0], await enter(...entered));
exports.publish = publish;
/** A percentage off for this record, sent for review. */
const percentOff = async (on, percent) => on.post({
    ...(0, rate_hires_js_1.controls)(await on.get(true), 'name="pricePercent"'),
    pricePercent: percent,
});
exports.percentOff = percentOff;
const cents = async (on) => (await on.lines()).map((line) => line.cents);
exports.cents = cents;
/** One record of a type that has only a name. */
async function named({ world }, type, name) {
    const made = await world.invoke(`custom_${type}_create`, {
        recordId: (0, node_crypto_1.randomUUID)(),
        legalEntityId: agent_world_js_1.COMPANY,
        relations: {},
        values: { [`${NS}field.custom_${type}_name`]: name },
    });
    strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
    return made.readBack.recordId;
}
/**
 * The kind of a unit changed at a moment, as the writer of a changed link
 * records it. An owner's own link cannot be changed after the record is made
 * (LINK-SET-LATER), so no page can be asked: an ordinary edit is made and its
 * one change is then written as that of the link.
 */
async function moveKind({ pool, world }, tools, unit, kinds, at) {
    const type = `custom_${tools}`;
    const done = await world.invoke(`${type}_update`, {
        recordId: unit,
        expectedRevision: (await world.read(type, unit)).revision,
        patch: { [`${NS}field.${type}_name`]: 'Moved' },
    });
    strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
    const { rows: columns } = await pool.query(`SELECT table_name AS tab, column_name AS col FROM information_schema.columns
      WHERE table_schema='north_star_module' AND data_type='uuid'
        AND column_name NOT IN ('tenant_id','environment_id','record_id','legal_entity_id')`);
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        await client.query('SET LOCAL session_replication_role=replica');
        let moved = 0;
        for (const { tab, col } of columns)
            moved +=
                (await client.query(`UPDATE north_star_module.${client.escapeIdentifier(tab)} SET ${client.escapeIdentifier(col)}=$1
              WHERE record_id=$2 AND ${client.escapeIdentifier(col)}=$3`, [kinds.to, unit, kinds.from])).rowCount ?? 0;
        strict_1.default.equal(moved, 1, 'the link of the unit to its kind');
        const { rowCount } = await client.query(`UPDATE platform.trust_business_change_documents SET recorded_at=$1,
          changes=jsonb_build_array(jsonb_build_object('fieldId',$2::text,'classification','INTERNAL',
            'oldState',jsonb_build_object('state','VALUE','representation','VALUE','value',$3::text),
            'newState',jsonb_build_object('state','VALUE','representation','VALUE','value',$4::text)))
        WHERE record_id=$5 AND revision=$6`, [
            new Date(at),
            `northstar.app.relation.${type}_kind`,
            kinds.from,
            kinds.to,
            unit,
            done.readBack.revision,
        ]);
        strict_1.default.equal(rowCount, 1);
        await client.query('COMMIT');
    }
    finally {
        client.release();
    }
}
