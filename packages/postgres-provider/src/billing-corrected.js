/**
 * HIRE-CORRECT-1: what a corrected hand-over or return means for charges that
 * are stored already. What was billed and credited for one booking belongs to
 * that booking; what stands of it is added up here, whenever each part was made
 * (`charge-balance.ts` says what it comes to), and a person does what no charge
 * does.
 */
import { createHash } from 'node:crypto';
import { BookingOwnerLiveSchema } from '../../canonical-model/src/booking-binding-schema.js';
import { billingEvidenceQuery, } from '../../canonical-model/src/billing.js';
import { BillingReviewRefusal } from '../../canonical-model/src/billing-evidence.js';
import { owedOf, } from '../../canonical-model/src/charge-balance.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import { registeredSemanticQueryFromPinnedView, SEMANTIC_QUERY_REQUEST_VERSION, } from '../../runtime/src/semantic-query-gateway.js';
import { creditLinesOn, looseCreditsOn, unusedTimeCreditLines, } from './billing-credited.js';
import { auditFieldId, withModuleRuntimeRole, } from './module-runtime-interpreter.js';
import { OpenItemStorage, } from './open-item-capability-executor.js';
/**
 * How the use a rule bills by was put right since it was recorded, under the
 * same read that rule makes of it; null where the owner does not let it be
 * corrected, and nothing is asked there.
 */
export async function correctedUse({ view, queryGateway, company, recordId, }, plan) {
    const source = billingEvidenceQuery(plan.bindings?.arrearsSource);
    if (!source ||
        !parsePinnedOperationCatalog(view.projections.operation.payload).some((op) => op.lifecycle === 'active' &&
            'booking' in op &&
            op.booking?.slotId === source.subjectId &&
            op.booking.operation === 'correctActuals' &&
            op.booking.records !== 'pauses' &&
            op.booking.records !== 'moments'))
        return null;
    const query = registeredSemanticQueryFromPinnedView(view, source.queryId);
    const field = query && 'readModel' in query
        ? query.readModel?.resultFields.usage
        : undefined;
    if (!query || !field)
        return null;
    const { records } = await queryGateway.invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: query.queryId,
        arguments: {
            recordId,
            usage: { live: true },
            ...(query.legalEntityScope && {
                [query.legalEntityScope.operand.parameterId]: query.legalEntityScope.cardinality === 'exactlyOne'
                    ? company
                    : [company],
            }),
        },
    });
    const answer = BookingOwnerLiveSchema.parse(records[0]?.values[field]);
    const ofRole = (rows) => rows?.find((row) => row.slotId === source.subjectId);
    const told = ofRole(answer.corrected);
    // LOST-UNIT-1B: a use that ended because the unit is lost is one put right:
    // what is billed for the days after it is said, with its invoice.
    const lost = ofRole(answer.lost);
    const last = ofRole(answer.corrections) ??
        (lost && {
            agreed: lost.agreed,
            returned: lost.until,
            // One use, whichever unit it went on with: only a price that differs by
            // the unit cannot be told from an invoice line.
            exchanged: lost.exchanged &&
                plan.bindings?.pricedBy?.item?.source.kind === 'booked',
        });
    const iso = (instant) => new Date(instant).toISOString();
    return {
        undone: answer.undone?.includes(source.subjectId) ?? false,
        earlier: told?.earlier ?? [],
        since: told?.since,
        again: told?.again,
        corrected: told?.changed ? told.booking : lost?.bookingId,
        booked: last && {
            start: iso(last.agreed.start),
            end: iso(last.agreed.end),
        },
        // RENT-STOPS-1: once it is collected no later bill takes anything off.
        out: last?.returned === null &&
            !ofRole(answer.pauses)?.times.some((time) => time.reason === 'collected' && time.end === null),
        exchanged: last?.exchanged ?? false,
    };
}
/**
 * Whether the agreed dates a rule bills by were changed since they were first
 * entered. Asked only where the owner lets a person change them with the
 * booking; a rule that bills by the use is not changed by them.
 */
export async function datesCorrected(client, view, scope, record, plan) {
    const agreed = plan.bindings?.agreedInterval;
    if (!agreed || billingEvidenceQuery(plan.bindings?.arrearsSource))
        return false;
    const fields = [agreed.startFieldId, agreed.endFieldId];
    const { surfaces } = view.projections.surface.payload;
    const offered = surfaces?.some((surface) => surface.composition?.actions.some((action) => action.inputs.some(({ periodOf }) => periodOf?.record?.start === fields[0] &&
        periodOf?.record?.end === fields[1])));
    if (!offered)
        return false;
    const { rows } = await client.query(`SELECT 1 FROM platform.trust_business_change_documents d
      WHERE (d.tenant_id,d.environment_id,d.record_type,d.record_id)=($1,$2,$3,$4) AND d.invocation_outcome='SUCCEEDED'
        AND EXISTS (SELECT FROM jsonb_array_elements(d.changes) c WHERE c->>'fieldId'=ANY($5::text[])
          AND c#>>'{oldState,state}'='VALUE' AND c->'oldState' IS DISTINCT FROM c->'newState') LIMIT 1`, [
        scope.tenantId,
        scope.environmentId,
        record.entityId,
        record.recordId,
        fields.map(auditFieldId),
    ]);
    return rows.length > 0;
}
/** What an invoice line made by hand carries in its text to be counted for one
 * booking (or, under a rule that bills by the agreed dates, for one record) and
 * the rule that bills it. */
export const handMark = (bookingId, planId) => createHash('sha256')
    .update(JSON.stringify([bookingId, planId]))
    .digest('hex')
    .slice(0, 8)
    .toUpperCase();
/** Every line and every credit once, whenever each was made. */
export function addedUp(lines, credited, 
/** The lines of the charges; any other was made by hand. */
own) {
    const invoiceOf = new Map(lines.map((row) => [row.line, row.number]));
    const total = (rows) => String(rows.reduce((sum, row) => sum + BigInt(row.cents), 0n));
    const byNumber = (rows) => {
        const found = new Map();
        for (const [number, cents] of rows)
            found.set(number, (found.get(number) ?? 0n) + cents);
        return [...found].map(([number, cents]) => ({
            number,
            cents: String(cents),
        }));
    };
    return {
        issued: total(lines.filter((row) => own.has(row.line))),
        byHand: total(lines.filter((row) => !own.has(row.line))),
        credits: byNumber(credited.map((one) => [one.number, one.cents])),
        // Those a person made first: a credit there changes nothing the charges bill.
        invoices: byNumber([
            ...[...lines]
                .sort((a, b) => Number(own.has(a.line)) - Number(own.has(b.line)))
                .map((row) => [row.number, BigInt(row.cents)]),
            ...credited.map((one) => [invoiceOf.get(one.lineId), -one.cents]),
        ]),
    };
}
export async function standingOf(client, reads, { item }, lines, marks, counterparties, 
/** The billed record: what its own button drafted (CREDIT-AHEAD-1) is counted
 * where that button's credits are, not among those a person drafted. */
billed) {
    const nothing = {
        issued: '0',
        byHand: '0',
        credits: [],
        invoices: [],
        loose: [],
    };
    if (!item.lines || !counterparties.length)
        return nothing;
    const target = new OpenItemStorage(reads.storage).item(item);
    const { open, partiallySettled, settled } = item.states;
    const own = new Set(lines.map((line) => line.lineId));
    const { rows } = await withModuleRuntimeRole(client, () => client.query(`SELECT l.record_id::text AS line, h.record_id::text AS id, h.${target.column(item.numberFieldId)}::text AS number,
              coalesce(round(l.${target.lines.amount}*100),0)::text AS cents,
              h.${target.column(item.totalFieldId)} IS DISTINCT FROM (SELECT sum(x.${target.lines.amount}) FROM ${target.lines.table} x
                WHERE (x.tenant_id,x.environment_id,x.${target.lines.parent})=(h.tenant_id,h.environment_id,h.record_id) AND x.archived_at IS NULL) AS taxed
         FROM ${target.table} h JOIN ${target.lines.table} l
           ON (l.tenant_id,l.environment_id,l.${target.lines.parent})=(h.tenant_id,h.environment_id,h.record_id)
        WHERE h.tenant_id=$1 AND h.environment_id=$2 AND h.${target.company}=$3
          AND h.${target.counterparty}=ANY($4::uuid[]) AND h.${target.column(item.stateFieldId)}=ANY($5)
          AND h.archived_at IS NULL AND l.archived_at IS NULL
          AND (l.record_id=ANY($6::uuid[]) OR EXISTS (SELECT FROM unnest($7::text[]) mark WHERE strpos(upper(to_jsonb(l)::text),mark)>0))
        ORDER BY 3,1`, [
        reads.scope.tenantId,
        reads.scope.environmentId,
        reads.scope.company,
        [...counterparties],
        [open, partiallySettled, settled],
        [...own],
        [...marks],
    ]));
    // A line of a charge says its rule in words; only a person's is by hand.
    const marked = rows.filter((row) => !own.has(row.line));
    const supplied = new Set(marked.length
        ? (await client.query('SELECT line_id::text FROM platform.open_item_supplied_state($1)', [marked.map((row) => row.line)])).rows.map((row) => row.line_id)
        : []);
    const standing = rows.filter((row) => !supplied.has(row.line));
    if (!standing.length)
        return nothing;
    const credited = await creditLinesOn(client, reads, item.entityId, standing.map((row) => row.line));
    const drafts = await creditLinesOn(client, reads, item.entityId, standing.map((row) => row.line), true);
    const button = new Set(drafts.length
        ? (await unusedTimeCreditLines(client, reads.scope.company, billed.entityId, billed.recordId)).map((line) => line.creditLineId)
        : []);
    return {
        ...addedUp(standing, credited, own),
        lines: standing.map(({ line, number, cents }) => ({
            lineId: line,
            number,
            cents: String(credited.reduce((left, one) => (one.lineId === line ? left - one.cents : left), BigInt(cents))),
        })),
        // An issued total above its own lines is the tax it was issued with.
        ...(standing.some((row) => row.taxed) && { taxed: true }),
        drafted: drafts
            .filter((one) => !button.has(one.creditLineId))
            .map(({ entityId, recordId, cents }) => ({
            entityId,
            recordId,
            cents: String(cents),
        })),
        loose: await looseCreditsOn(client, reads, item.entityId, [
            ...new Set(standing.map((row) => row.id)),
        ]),
    };
}
/**
 * LOST-UNIT-2: what is billed too much, by invoice and days. Each part of the
 * rule by itself: what its lines ask above its cost lies on its latest days.
 * Null where the lines do not add up to the sum, because a line made by hand or
 * one that was let go counts too: the sum is then said without them.
 */
export function overOn(tooMuch, lines, costs, days) {
    const found = [];
    for (const part of new Set(lines.map(({ componentId }) => componentId))) {
        const own = lines
            .filter(({ componentId }) => componentId === part)
            .sort((a, b) => Date.parse(b.periodEnd) - Date.parse(a.periodEnd));
        let above = own.reduce((sum, { cents }) => sum + BigInt(cents), 0n) -
            BigInt(costs[part] ?? '0');
        for (const line of own) {
            const cents = BigInt(line.cents);
            if (above <= 0n)
                break;
            if (cents <= 0n)
                continue;
            const here = cents < above ? cents : above;
            above -= here;
            found.push({
                number: line.number,
                days: days(line),
                cents: String(here),
                at: line.periodEnd,
            });
        }
    }
    if (!found.length ||
        found.reduce((sum, { cents }) => sum + BigInt(cents), 0n) !== tooMuch)
        return null;
    return found
        .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
        .map(({ number, days: on, cents }) => ({ number, days: on, cents }));
}
/** The issued lines as the charges count them. */
export const notBilledAgain = (lines, credits, letGo) => lines.map(({ lineId, componentId, cents, periodStart, periodEnd }) => {
    const { own, other } = credits.get(lineId) ?? { own: 0n, other: 0n };
    return {
        lineId,
        componentId,
        cents: String(BigInt(cents) - own),
        other,
        letGo: letGo.get(lineId),
        ...(periodStart && periodEnd ? { periodStart, periodEnd } : {}),
    };
});
const WAIVED_UNTOLD_WHY = 'some of it was billed on an invoice that was voided and is not to be billed, and what those days cost now cannot be told.';
/** What one rule is owed for the booking that stands, from what stands of it
 * and what its use costs. */
export async function chargeBalance(told, standing, 
/** What of the issued lines counts as billed (`notBilledAgain`). */
lines, price, 
/** LOST-UNIT-2: how the days of a line are said, to name them. */
days) {
    const { exchanged, givesBack, ...rest } = told;
    const { lines: net = [], ...stands } = standing;
    const known = { ...rest, ...stands };
    const unknown = (why) => ({
        ...known,
        cost: '0',
        next: '0',
        unknown: why,
    });
    if (exchanged)
        return unknown('the booked one was exchanged for another, and an invoice line does not say for which it was.');
    try {
        const { cents, parts, waived } = await price();
        const issued = new Map();
        // MONEY-ASKS-1: a line that was let go is settled for what its own days
        // cost now, and nothing above that is anybody's to give back.
        const free = [];
        let letGo = 0n;
        let untold = false;
        for (const line of lines) {
            let billed = BigInt(line.cents);
            if (line.letGo) {
                const counts = waived?.get(line.lineId ?? '');
                // Not told: as nothing, so that only what is surely too much is said.
                untold ||= counts === null;
                if (counts !== undefined)
                    billed = counts ?? 0n;
                letGo += billed;
                free.push(line.letGo);
            }
            issued.set(line.componentId, (issued.get(line.componentId) ?? 0n) + billed);
        }
        // A charge bills what a part of its rule costs above its own lines.
        let next = 0n;
        // Its own draft gives back what is above, less what other credits gave.
        let above = -lines.reduce((sum, { other }) => sum + other, 0n);
        for (const part of new Set([...Object.keys(parts), ...issued.keys()])) {
            const more = BigInt(parts[part] ?? '0') - (issued.get(part) ?? 0n);
            if (more > 0n)
                next += more;
            else
                above -= more;
        }
        const balance = {
            ...known,
            cost: cents,
            next: String(next),
            ...(free.length && { letGo: { cents: String(letGo), lines: free } }),
            ...(givesBack && { drafts: String(above > 0n ? above : 0n) }),
        };
        if (untold && owedOf(balance).owed >= 0n)
            return unknown(WAIVED_UNTOLD_WHY);
        const byLine = new Map(net.map((line) => [line.lineId, line]));
        const { byHand } = owedOf(balance);
        const over = days && byHand < 0n
            ? overOn(-byHand, lines.flatMap(({ lineId, componentId, periodStart, periodEnd }) => {
                const line = byLine.get(lineId ?? '');
                return line && periodStart && periodEnd
                    ? [{ ...line, componentId, periodStart, periodEnd }]
                    : [];
            }), parts, days)
            : null;
        return over ? { ...balance, over } : balance;
    }
    catch (error) {
        return unknown(error instanceof BillingReviewRefusal
            ? (error.sentence ?? 'its price could not be worked out.')
            : 'its price could not be worked out.');
    }
}
