"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-256 (estimate 392 s)
/**
 * UNIT-EXCHANGE-1: a booked unit that is stock is exchanged for another one
 * inside its booking. Both units move in stock with the booking event, or
 * nothing does. The figures below are worked out by hand: each unit has its own
 * shelf (S) and its own out place (O), with one of the same item on each shelf.
 *
 *   step                      SA OA SB OB
 *   in stock                   1  0  1  0
 *   hand over A                0  1  1  0
 *   exchange A for B           1  0  0  1
 *   return B                   1  0  1  0
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = require("node:test");
const agent_world_js_1 = require("../agent/agent-world.js");
const booking_binding_schema_js_1 = require("../../packages/canonical-model/src/booking-binding-schema.js");
const booking_engine_alone_js_1 = require("../helpers/booking-engine-alone.js");
const unit_exchange_world_js_1 = require("../helpers/unit-exchange-world.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const w = (0, unit_exchange_world_js_1.exchangeWorld)('unit-exchange');
const four = async (a, b) => [
    ...(await w.u.sides(a)),
    ...(await w.u.sides(b)),
];
/** Every stretch of use of a booking, by unit; the newest word on each. */
const uses = async (booking) => (await w.admin.query(`SELECT d.record_id::text AS unit,u.effective_start AS "from",u.effective_end AS until
         FROM (SELECT DISTINCT ON (evidence_id) * FROM platform.booking_use_revisions
                WHERE booking_id=$1 AND evidence_kind='use' ORDER BY evidence_id,revision DESC) u
         JOIN platform.booking_resources d USING (resource_key)
        WHERE NOT u.voided ORDER BY u.effective_start,u.effective_end NULLS LAST`, [booking])).rows;
const out = async (a) => {
    const v = await w.u.confirmedVisit(a.unit);
    return { v, handed: await v.handOver() };
};
(0, node_test_1.test)('an exchange brings the first unit back and takes the other out at one moment, in one booking; the return brings the other back', async () => {
    const [a, b] = [await w.u.stockedUnit(), await w.u.stockedUnit()];
    strict_1.default.deepEqual(await four(a, b), [1, 0, 1, 0]);
    const { v, handed } = await out(a);
    strict_1.default.deepEqual(await four(a, b), [0, 1, 1, 0]);
    const shown = await w.review(v, b.unit);
    strict_1.default.deepEqual([
        shown.from.recordId,
        shown.to.recordId,
        shown.goesOut.from.recordId,
        shown.goesOut.to.recordId,
    ], [a.out, a.from, b.from, b.out]);
    strict_1.default.deepEqual(await four(a, b), [0, 1, 1, 0], 'the review moved stock');
    const exchanged = await w.exchange(v, b.unit, handed.revision);
    strict_1.default.deepEqual([exchanged.bookingId, exchanged.state, exchanged.revision], [v.bookingId, 'inUse', handed.revision + 1]);
    strict_1.default.deepEqual(await four(a, b), [1, 0, 0, 1]);
    const during = await uses(v.bookingId);
    strict_1.default.deepEqual(during.map((u) => u.unit), [a.unit, b.unit]);
    strict_1.default.deepEqual(during[0].until, during[1].from, 'no hour is lost or twice');
    strict_1.default.equal(during[1].until, null);
    const back = await v.giveBack(exchanged.revision);
    strict_1.default.equal(back.state, 'returned');
    strict_1.default.deepEqual(await four(a, b), [1, 0, 1, 0]);
    strict_1.default.equal((await w.u.transfers(v.bookingId)).length, 8);
});
(0, node_test_1.test)('MERGE-RECORDS-1: the unit an exchange brought is out and is not merged away; the one it replaced is free', async () => {
    const [a, b, kept] = [
        await w.u.stockedUnit(),
        await w.u.stockedUnit(),
        await w.u.stockedUnit(),
    ];
    const { v, handed } = await out(a);
    const booked = async (unit) => {
        const seen = await w.world.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => w.world.runtime.recordMerges.preview(view, {
            entityId: `${agent_world_js_1.NS}:entity.custom_equipment`,
            duplicateId: unit,
            keepId: kept.unit,
        }));
        strict_1.default.ok(seen.kind === 'preview', JSON.stringify(seen));
        return seen.guards.includes('booking');
    };
    strict_1.default.deepEqual([await booked(a.unit), await booked(b.unit)], [true, false]);
    const exchanged = await w.exchange(v, b.unit, handed.revision);
    strict_1.default.deepEqual([await booked(a.unit), await booked(b.unit)], [false, true]);
    await v.giveBack(exchanged.revision);
    strict_1.default.deepEqual([await booked(a.unit), await booked(b.unit)], [false, false]);
});
(0, node_test_1.test)('exchanged twice, back to the first unit, every way out has its own way back', async () => {
    const [a, b] = [await w.u.stockedUnit(), await w.u.stockedUnit()];
    const { v, handed } = await out(a);
    const first = await w.exchange(v, b.unit, handed.revision);
    const second = await w.exchange(v, a.unit, first.revision);
    strict_1.default.deepEqual(await four(a, b), [0, 1, 1, 0]);
    strict_1.default.deepEqual((await uses(v.bookingId)).map((u) => u.unit), [a.unit, b.unit, a.unit]);
    await v.giveBack(second.revision);
    strict_1.default.deepEqual(await four(a, b), [1, 0, 1, 0]);
});
(0, node_test_1.test)('the same exchange pressed twice, at once and again later, moves stock once and gives one answer', async () => {
    const [a, b, c] = [
        await w.u.stockedUnit(),
        await w.u.stockedUnit(),
        await w.u.stockedUnit(),
    ];
    const { v, handed } = await out(a);
    const key = (0, node_crypto_1.randomUUID)();
    const reviewed = (await w.review(v, b.unit)).arguments;
    const press = () => w.exchange(v, b.unit, handed.revision, { key, reviewed });
    const [one, two] = await Promise.all([press(), press()]);
    strict_1.default.deepEqual(two, one);
    strict_1.default.deepEqual(await press(), one);
    strict_1.default.deepEqual(await four(a, b), [1, 0, 0, 1]);
    strict_1.default.equal((await w.u.transfers(v.bookingId)).length, 6);
    // Also after the booking went on: the first answer, and nothing moves.
    const next = await w.exchange(v, c.unit, one.revision);
    strict_1.default.deepEqual(await press(), one);
    strict_1.default.deepEqual(await four(b, c), [1, 0, 0, 1]);
    await v.giveBack(next.revision);
    strict_1.default.deepEqual(await press(), one);
    strict_1.default.deepEqual(await four(b, c), [1, 0, 1, 0]);
});
(0, node_test_1.test)('before the hand-over the booking takes the other unit and no stock moves; the hand-over then moves the other', async () => {
    const [a, b] = [await w.u.stockedUnit(), await w.u.stockedUnit()];
    const v = await w.u.confirmedVisit(a.unit);
    strict_1.default.equal(await w.review(v, b.unit), null);
    const exchanged = await w.exchange(v, b.unit, v.revision);
    strict_1.default.equal(exchanged.state, 'confirmed');
    strict_1.default.deepEqual(await four(a, b), [1, 0, 1, 0]);
    strict_1.default.equal((await w.u.transfers(v.bookingId)).length, 0);
    const handed = await v.handOver((0, node_crypto_1.randomUUID)(), exchanged.revision);
    strict_1.default.deepEqual(await four(a, b), [1, 0, 0, 1]);
    await v.giveBack(handed.revision);
    strict_1.default.deepEqual(await four(a, b), [1, 0, 1, 0]);
    // The first one is free again for the same hours.
    await w.u.confirmedVisit(a.unit);
});
(0, node_test_1.test)('a unit that is not in stock at its place is not handed out, also when the first one comes back to that very place', async () => {
    // Both halves carry one moment, and the ledger orders movements of one moment
    // by their random ids: with the halves swapped (`ue1-back-before-out`) stock
    // is below zero in between only about every other time. Ten fresh pairs meet
    // that order in all but one run of a thousand.
    for (let pair = 0; pair < 10; pair++) {
        const a = await w.u.stockedUnit();
        // The other unit names the same two places, and nothing of it is there.
        const other = await w.u.unitOf(a.from, a.out);
        const { v, handed } = await out(a);
        await strict_1.default.rejects(w.exchange(v, other, handed.revision), {
            code: 'INVENTORY_STOCK_NEGATIVE',
        });
        strict_1.default.deepEqual(await w.u.sides(a), [0, 1]);
        strict_1.default.deepEqual(await w.u.booked(v.bookingId), {
            state: 'inUse',
            revision: handed.revision,
        });
        strict_1.default.equal((await w.u.transfers(v.bookingId)).length, 2);
    }
});
(0, node_test_1.test)('a unit somebody else booked for part of the time left is refused; nothing moves', async () => {
    const [a, b] = [await w.u.stockedUnit(), await w.u.stockedUnit()];
    const { v, handed } = await out(a);
    const theirs = await w.u.confirmedVisit(b.unit);
    await strict_1.default.rejects(w.exchange(v, b.unit, handed.revision), {
        message: 'booking.noLongerAvailable',
    });
    strict_1.default.deepEqual(await four(a, b), [0, 1, 1, 0]);
    await theirs.press('cancel', {
        bookingId: theirs.bookingId,
        bookingRevision: theirs.revision,
        reason: null,
    });
    await w.exchange(v, b.unit, handed.revision);
    strict_1.default.deepEqual(await four(a, b), [1, 0, 0, 1]);
});
(0, node_test_1.test)('two rentals reach for the same unit at once: one gets it whole, the other keeps what it had', async () => {
    for (let round = 0; round < 5; round++) {
        const [a, b, c] = [
            await w.u.stockedUnit(),
            await w.u.stockedUnit(),
            await w.u.stockedUnit(),
        ];
        const [one, two] = [await out(a), await out(b)];
        const settled = await Promise.allSettled([
            w.exchange(one.v, c.unit, one.handed.revision),
            w.exchange(two.v, c.unit, two.handed.revision),
        ]);
        const won = settled.findIndex((r) => r.status === 'fulfilled');
        strict_1.default.equal(settled.filter((r) => r.status === 'fulfilled').length, 1, JSON.stringify(settled.map((r) => r.reason?.message)));
        const refusal = settled[1 - won].reason;
        strict_1.default.match(refusal.message, /^booking\.(?:noLongerAvailable|capacityTaken|tryAgain)$/u);
        const [winner, loser] = won === 0 ? [a, b] : [b, a];
        strict_1.default.deepEqual(await w.u.sides(winner), [1, 0]);
        strict_1.default.deepEqual(await w.u.sides(loser), [0, 1]);
        strict_1.default.deepEqual(await w.u.sides(c), [0, 1]);
    }
});
(0, node_test_1.test)('two people exchange the unit of one booking at once: one exchange stands', async () => {
    const [a, b, c] = [
        await w.u.stockedUnit(),
        await w.u.stockedUnit(),
        await w.u.stockedUnit(),
    ];
    const { v, handed } = await out(a);
    const settled = await Promise.allSettled([
        w.exchange(v, b.unit, handed.revision),
        w.exchange(v, c.unit, handed.revision),
    ]);
    strict_1.default.equal(settled.filter((r) => r.status === 'fulfilled').length, 1);
    const out1 = (await w.u.sides(b))[1] + (await w.u.sides(c))[1];
    strict_1.default.deepEqual([...(await w.u.sides(a)), out1], [1, 0, 1]);
});
(0, node_test_1.test)('what was reviewed is what moves: an unreviewed or changed one is refused, and the first unit goes back to where it left from', async () => {
    const [a, b] = [await w.u.stockedUnit(), await w.u.stockedUnit()];
    const { v, handed } = await out(a);
    await strict_1.default.rejects(w.exchange(v, b.unit, handed.revision, { reviewed: null }), { message: 'booking.stockReviewRequired' });
    const reviewed = (await w.review(v, b.unit)).arguments;
    await strict_1.default.rejects(w.exchange(v, b.unit, handed.revision, {
        reviewed: { ...reviewed, stockOutFrom: a.from },
    }), { message: 'booking.stockReviewChanged' });
    strict_1.default.deepEqual(await four(a, b), [0, 1, 1, 0]);
    // Itself is no exchange.
    await strict_1.default.rejects(w.exchange(v, a.unit, handed.revision), {
        message: 'booking.invalidSwap',
    });
});
(0, node_test_1.test)('the right is its own: somebody with every permission but this one is refused, and nothing changes', async () => {
    const [a, b] = [await w.u.stockedUnit(), await w.u.stockedUnit()];
    const { v, handed } = await out(a);
    await strict_1.default.rejects(w.exchange(v, b.unit, handed.revision, { actor: 'buyer' }), { code: 'SEMANTIC_OPERATION_POLICY_DENIED' });
    strict_1.default.deepEqual(await four(a, b), [0, 1, 1, 0]);
});
(0, node_test_1.test)('only the unit that is out now is held at its out place; the one given back is free to take', async () => {
    const [a, b] = [await w.u.stockedUnit(), await w.u.stockedUnit()];
    const { v, handed } = await out(a);
    await w.exchange(v, b.unit, handed.revision);
    const { rows } = await w.admin.query(`SELECT h.location_id::text AS place,h.is_out AS out
       FROM platform.active_release_pointers p CROSS JOIN LATERAL
         north_star_internal.booking_stock_held(p.tenant_id,p.environment_id,p.release_id,
           (SELECT company_id FROM platform.booking_resources WHERE record_id=$1),NULL,NULL) h
      WHERE h.record_id=ANY($2)`, [a.unit, [a.unit, b.unit]]);
    strict_1.default.deepEqual(rows, [{ place: b.out, out: true }]);
});
(0, node_test_1.test)('a late exchange is recorded at the time it happened, in the booking and in the stock of both units', async () => {
    const [a, b] = [await w.u.stockedUnit(), await w.u.stockedUnit()];
    const { v, handed } = await out(a);
    await new Promise((resolve) => setTimeout(resolve, 1_100));
    const at = new Date(Date.now() - 500).toISOString();
    await w.exchange(v, b.unit, handed.revision, {
        arguments: { effectiveAt: at, reason: 'Written down a moment later' },
    });
    const [first, second] = await uses(v.bookingId);
    strict_1.default.equal(first.until.toISOString(), at);
    strict_1.default.equal(second.from.toISOString(), at);
    const { rows } = await w.admin.query(`SELECT DISTINCT m.effective_at AS at FROM platform.inventory_document_grants g
       JOIN platform.inventory_movement_facts m USING (tenant_id,environment_id,company_id,transaction_id)
      WHERE g.reviewed#>>'{custody,bookingId}'=$1 AND g.reviewed->>'effectiveAt' IS NOT NULL`, [v.bookingId]);
    strict_1.default.deepEqual(rows.map((r) => r.at.toISOString()), [at]);
});
(0, node_test_1.test)("the unit's own availability read says on which exchanged booking it was out, and only then", async () => {
    const [a, b] = [await w.u.stockedUnit(), await w.u.stockedUnit()];
    const { v, handed } = await out(a);
    const read = async (unit) => w.world.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, async (view) => {
        const queryId = `${agent_world_js_1.NS}:query.custom_equipment_availability`;
        const definition = (0, semantic_query_gateway_js_1.registeredSemanticQueryFromPinnedView)(view, queryId);
        strict_1.default.ok(definition && definition.queryType === 'get');
        const operand = definition.legalEntityScope;
        const result = await w.world.runtime.queryGateway.invoke(view, {
            schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
            queryId,
            arguments: {
                recordId: unit,
                ...(operand && {
                    [operand.operand.parameterId]: operand.cardinality === 'exactlyOne' ? agent_world_js_1.COMPANY : [agent_world_js_1.COMPANY],
                }),
                availability: {
                    from: new Date().toISOString(),
                    until: new Date(Date.now() + 3_600_000).toISOString(),
                },
            },
        });
        const answer = Object.values(result.records[0].values).find((value) => typeof value === 'object' && value !== null && 'resources' in value);
        return booking_binding_schema_js_1.UnitExchangesAnswer.parse(answer).exchanged;
    });
    strict_1.default.equal(await read(a.unit), undefined, 'a plain hand-over says nothing');
    const exchanged = await w.exchange(v, b.unit, handed.revision);
    await v.giveBack(exchanged.revision);
    const legs = await uses(v.bookingId);
    for (const [i, unit] of [a.unit, b.unit].entries()) {
        const said = await read(unit);
        strict_1.default.deepEqual(said?.map((use) => [
            use.entityId,
            use.recordId,
            Date.parse(use.from),
            Date.parse(use.until),
        ]), [
            [
                `${agent_world_js_1.NS}:entity.custom_visit`,
                v.visit,
                legs[i].from.getTime(),
                legs[i].until.getTime(),
            ],
        ]);
    }
});
(0, node_test_1.test)('a unit and the record that had it are named only to somebody who may open them', async () => {
    const [a, b] = [await w.u.stockedUnit(), await w.u.stockedUnit()];
    const { v, handed } = await out(a);
    await w.exchange(v, b.unit, handed.revision);
    /** What the two pages' reads would name for this principal. */
    const named = async (principal) => {
        const client = await w.admin.connect();
        try {
            await client.query('BEGIN');
            await client.query("SELECT set_config('north_star.principal_id',$1,true)", [principal]);
            const { rows } = await client.query(`SELECT (SELECT jsonb_agg(u->'resourceId') FROM jsonb_array_elements(north_star_internal.booking_owner_exchanges(o)#>'{0,uses}') u) AS unit,
                north_star_internal.booking_unit_exchanges(o.tenant_id,o.environment_id,$2,$3)#>>'{0,recordId}' AS owner
           FROM platform.booking_owner_cursors o WHERE o.record_id=$1`, [v.visit, `${agent_world_js_1.NS}:entity.custom_equipment`, a.unit]);
            return rows[0];
        }
        finally {
            await client.query('ROLLBACK');
            client.release();
        }
    };
    const { rows } = await w.admin.query('SELECT principal_id AS p FROM platform.booking_approval_grants LIMIT 1');
    strict_1.default.deepEqual(await named(rows[0].p), {
        unit: [a.unit, b.unit],
        owner: v.visit,
    });
    strict_1.default.deepEqual(await named((0, node_crypto_1.randomUUID)()), {
        unit: [null, null],
        owner: null,
    });
});
/** What a direct call could do: a genuine approval, and the booking engine
 * alone. The transaction is left open for the test to look at or commit. */
const engineAlone = (client, v, operationId, input, before) => (0, booking_engine_alone_js_1.bookingEngineAlone)(w, client, v, operationId, input, before);
(0, node_test_1.test)('no other door commits an exchange without its stock: the booking engine alone is refused at commit, whole', async () => {
    const [a, b] = [await w.u.stockedUnit(), await w.u.stockedUnit()];
    const { v, handed } = await out(a);
    const client = await w.admin.connect();
    try {
        strict_1.default.equal(await engineAlone(client, v, unit_exchange_world_js_1.EXCHANGE.operationId, {
            bookingRevision: handed.revision,
            expectedRevision: handed.revision,
            replacementResourceId: b.unit,
        }), 'inUse');
        await strict_1.default.rejects(client.query('COMMIT'), { message: 'booking.stockTransferRequired' }, 'an exchange that moved no stock was committed');
    }
    finally {
        await client.query('ROLLBACK');
        client.release();
    }
    strict_1.default.deepEqual(await four(a, b), [0, 1, 1, 0]);
    strict_1.default.equal((await w.u.booked(v.bookingId)).revision, handed.revision, 'the booking went on without its stock');
});
(0, node_test_1.test)('no other door ends a booking whose unit is out: a return without its stock is refused at commit, also after an exchange', async () => {
    const [a, b] = [await w.u.stockedUnit(), await w.u.stockedUnit()];
    const { v, handed } = await out(a);
    const returnAlone = async (revision) => {
        const client = await w.admin.connect();
        try {
            strict_1.default.equal(await engineAlone(client, v, `${agent_world_js_1.NS}:operation.custom_visit_rental_return`, { bookingRevision: revision, expectedRevision: revision }), 'returned');
            await strict_1.default.rejects(client.query('COMMIT'), { message: 'booking.stockTransferRequired' }, 'a return that moved no stock was committed');
        }
        finally {
            await client.query('ROLLBACK');
            client.release();
        }
    };
    await returnAlone(handed.revision);
    const exchanged = await w.exchange(v, b.unit, handed.revision);
    await returnAlone(exchanged.revision);
    strict_1.default.deepEqual(await four(a, b), [1, 0, 0, 1]);
});
(0, node_test_1.test)('a transfer belongs to the leg its unit went out on, and to no other', async () => {
    const [a, b] = [await w.u.stockedUnit(), await w.u.stockedUnit()];
    const { v, handed } = await out(a);
    const exchanged = await w.exchange(v, b.unit, handed.revision);
    await v.giveBack(exchanged.revision);
    const legs = [exchanged.revision, exchanged.revision + 1, null];
    /** The stored transfer read again as if it named each leg in turn. */
    const read = async (phase, says) => (await w.admin.query(`SELECT ${says} AS ok FROM unnest($3::int[]) WITH ORDINALITY l(leg,n)
           CROSS JOIN platform.inventory_document_grants s CROSS JOIN LATERAL jsonb_populate_record(s,jsonb_build_object('reviewed',
             jsonb_set(s.reviewed,'{custody}',(s.reviewed->'custody')-'leg'||CASE WHEN l.leg IS NULL THEN '{}' ELSE jsonb_build_object('leg',l.leg) END))) g
           JOIN platform.booking_history h ON h.booking_id::text=s.reviewed#>>'{custody,bookingId}' AND h.revision=$4
          WHERE s.consumed_at IS NOT NULL AND s.reviewed#>>'{custody,bookingId}'=$1 AND s.reviewed#>>'{custody,phase}'=$2
            AND s.source_record_id=$5 ORDER BY l.n`, [v.bookingId, phase, legs, exchanged.revision, b.unit])).rows.map((r) => r.ok);
    strict_1.default.deepEqual(await read('out', "north_star_internal.booking_stock_matches(g,h,'out')"), [true, false, false], 'a way out was taken for another leg of the booking');
    strict_1.default.deepEqual(await read('back', `north_star_internal.inventory_reviewed_movements(g,g.transaction_id,(SELECT jsonb_agg(to_jsonb(m) ORDER BY m.movement_id)
         FROM platform.inventory_movement_facts m WHERE m.transaction_id=g.transaction_id))`), [true, false, false], 'a unit came back on a leg it did not go out on');
});
(0, node_test_1.test)('the item of the unit that goes out is locked with the records, before anything is decided', async () => {
    const a = await w.u.stockedUnit();
    const { v, handed } = await out(a);
    // Another item, so that only the other unit names it.
    const item = (0, node_crypto_1.randomUUID)();
    await w.world.invoke('item_create', {
        recordId: item,
        values: {
            [`${agent_world_js_1.NS}:field.item_base_unit`]: 'EA',
            [`${agent_world_js_1.NS}:field.item_name`]: `Other ${item.slice(0, 8)}`,
            [`${agent_world_js_1.NS}:field.item_sku`]: `OTHER-${item.slice(0, 8)}`,
        },
        relations: {},
    });
    const place = await w.u.stockedUnit();
    const other = await w.u.unitOf(place.from, place.out, item);
    const client = await w.admin.connect();
    try {
        await engineAlone(client, v, unit_exchange_world_js_1.EXCHANGE.operationId, {
            bookingRevision: handed.revision,
            expectedRevision: handed.revision,
            replacementResourceId: other,
        }, 
        // The reviewed transfer of the other unit, as the press attests it.
        (key) => client.query(`INSERT INTO platform.inventory_document_grants SELECT (jsonb_populate_record(g,jsonb_build_object('grant_id',$1::uuid,
              'source_record_id',$2::uuid,'consumed_at',NULL,'transaction_id',NULL,'invocation_id',NULL,'reviewed',jsonb_set(jsonb_set(g.reviewed,
                '{custody,requestKey}',to_jsonb($3::text)),'{lines,0,itemId}',to_jsonb($4::text))))).*
             FROM platform.inventory_document_grants g WHERE g.reviewed#>>'{custody,bookingId}'=$5`, [(0, node_crypto_1.randomUUID)(), other, key, item, v.bookingId]));
        await strict_1.default.rejects(w.admin.query(`SELECT FROM ${w.u.table('item')} WHERE record_id=$1 FOR UPDATE NOWAIT`, [item]), { code: '55P03' }, 'the item of the other unit was left unlocked');
    }
    finally {
        await client.query('ROLLBACK');
        client.release();
    }
});
(0, node_test_1.test)('a cancelled record is given no other unit', async () => {
    const [a, b] = [await w.u.stockedUnit(), await w.u.stockedUnit()];
    const { v, handed } = await out(a);
    const back = await v.giveBack(handed.revision);
    for (const move of ['begin', 'cancel'])
        await w.world.invoke((0, unit_exchange_world_js_1.VISIT_MOVE)(move), {
            recordId: v.visit,
            expectedRevision: (await w.world.read('custom_visit', v.visit)).revision,
        });
    await strict_1.default.rejects(w.exchange(v, b.unit, back.revision), {
        message: 'booking.ownerCancelled',
    });
    strict_1.default.deepEqual(await four(a, b), [1, 0, 1, 0]);
});
