import { DOCGEN_CAPABILITY } from '../../canonical-model/src/document-generation.js';
import { dueAnswerKey } from '../../canonical-model/src/due-terms.js';
import { decimalUnits } from '../../canonical-model/src/line-stock.js';
import { loweredCredits, openAmounts, partOfLine, } from '../../canonical-model/src/return-credit.js';
import { plainDecimal, } from '../../canonical-model/src/taken-billing-words.js';
import { isOpenItemIssue } from '../../canonical-model/src/open-item.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import { draftAnswer, dueAnswers } from './due-terms.js';
import { fulfillmentTable, quoteFulfillmentIdentifier as identifier, } from './fulfillment.js';
import { listCharges } from './record-writer-transaction.js';
import { LineStockStorage } from './line-stock-guard.js';
import { recordsAbove } from './record-above.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { suppliedClaims, suppliedLineStates, } from './open-item-capability-executor.js';
/**
 * One Issue per invoice type of the release with lines, the button's own type
 * first. What one record was billed for may stand on any of them: a button
 * can be moved to another type.
 */
export function invoiceTypesOf(operationPayload, documentEntityId) {
    const issues = parsePinnedOperationCatalog(operationPayload)
        .flatMap((o) => ('openItem' in o && o.openItem ? [o.openItem] : []))
        .filter(isOpenItemIssue)
        .filter((binding) => binding.item.lines !== undefined);
    const types = new Map([...issues].reverse().map((issue) => [issue.item.entityId, issue]));
    const own = types.get(documentEntityId);
    return [
        ...(own ? [own] : []),
        ...issues.filter((issue) => issue.item.entityId !== documentEntityId &&
            types.get(issue.item.entityId) === issue),
    ];
}
/**
 * Draft lines the button's own invoice type does not hold, looked up in every
 * other type: on a live draft they stay billed there; on a removed one, or as
 * a removed line, they are free again. A line found nowhere is left out.
 */
export async function draftedElsewhere(client, storage, others, scope, lineIds, claims) {
    const found = new Map();
    for (const binding of others) {
        const asked = lineIds.filter((id) => !found.has(id));
        if (!asked.length)
            break;
        for (const [id, at] of await suppliedLineStates(client, storage, binding, scope, asked, claims))
            found.set(id, {
                binding,
                live: at.documentDraft && !at.documentArchived && !at.archived,
            });
    }
    return found;
}
/** This application has a credit note of these bills that takes back a quantity. */
export const creditsByQuantity = (operationPayload, documentEntityId) => invoiceTypesOf(operationPayload, '').some(({ item: { credits } }) => credits?.quantityFieldId !== undefined &&
    credits.invoice.entityId === documentEntityId);
/** The credit notes that take back lines of bills, of any kind of bill. */
export const creditTypesOf = (operationPayload) => invoiceTypesOf(operationPayload, '').filter(({ item }) => item.credits !== undefined);
/** The claims of ONE record line as the lines of its bills, for the one rule
 * about credits without a quantity (`loweredCredits`). */
const billedLines = (claims) => claims.map(({ line_id, quantity, amount_minor, credits }) => ({
    lineId: line_id,
    invoiceId: '',
    quantity: quantity === null ? null : decimalUnits(plainDecimal(quantity)),
    cents: BigInt(amount_minor ?? '0'),
    credits: credits.map((c) => ({
        stored: c,
        quantity: c.quantity === null ? null : decimalUnits(plainDecimal(c.quantity)),
        cents: BigInt(c.amountMinor),
        issued: c.at,
    })),
}));
/**
 * The amounts without a quantity on one bill line that are still open: `open`
 * lowered no credit yet, `partly` lowered one and has the rest left. `claims`:
 * every live claim on the same record line, because an amount counts for that.
 */
export function openCredits(row, claims, 
/** What came back of this bill line and is not credited. */
back = 0n) {
    const lines = billedLines(claims);
    const amounts = openAmounts(lines);
    const isHere = (credit) => row.credits.includes(credit.stored);
    const here = amounts.filter(({ credit }) => isHere(credit));
    const own = lines.find((line) => line.lineId === row.line_id);
    const total = (of) => of.reduce((n, one) => n + one, 0n);
    const stuck = back > 0n &&
        !!own?.quantity &&
        (total(own.credits.map((c) => c.cents)) >= own.cents ||
            total(here.map((c) => c.left)) >=
                partOfLine(own.cents, own.quantity, total(own.credits.map((c) => c.quantity ?? 0n)), back));
    // One that was lowered goes before the amount that lowered it; where none
    // was, the credits of the line themselves took too much.
    const pairs = loweredCredits(lines).filter(({ by }) => isHere(by));
    const voids = pairs.length
        ? [
            ...pairs.map(({ lowered }) => lowered.stored).reverse(),
            ...pairs.map(({ by }) => by.stored),
        ]
        : [...row.credits].reverse();
    return {
        voids: stuck
            ? voids.filter((one, k) => voids.findIndex((v) => v.credit === one.credit) === k)
            : [],
        elsewhere: amounts
            .filter((c) => !c.used && !isHere(c.credit))
            .map(({ credit }) => credit.stored),
        open: here.filter((c) => !c.used).map(({ credit }) => credit.stored),
        partly: here
            .filter((c) => c.used && c.left > 0n)
            .map(({ credit, left }) => ({
            ...credit.stored,
            amountMinor: left.toString(),
        })),
    };
}
/** Those of them that name no quantity. */
export const unmeasuredOf = ({ credits }) => credits.filter((c) => c.quantity === null);
/**
 * The numbers of those credits, looked up only in the kinds of credit note in
 * `types`: the caller names those the person may read, lines included.
 */
export const creditNumbers = (client, storage, types, scope, credits) => recordNumbers(client, storage, types, scope, credits.map(({ credit }) => credit));
/** The same for any kind of numbered bill or credit note in `types`. */
export async function recordNumbers(client, storage, types, scope, records) {
    const numbers = new Map();
    if (!records.length)
        return numbers;
    for (const { item } of types) {
        const entity = storage.entities.find((e) => e.entityId === item.entityId);
        const number = entity?.columns.find((c) => c.canonicalFieldId === item.numberFieldId)?.physicalName;
        if (!entity || !number)
            throw new Error(`credits: storage is missing ${item.entityId}`);
        const { rows } = await withModuleRuntimeRole(client, () => client.query(`SELECT record_id::text AS id, ${identifier(number)}::text AS number
           FROM ${fulfillmentTable(entity)}
          WHERE tenant_id=$1 AND environment_id=$2 AND record_id = ANY($3::uuid[])`, [scope.tenantId, scope.environmentId, records]));
        for (const row of rows)
            if (row.number)
                numbers.set(row.id, row.number);
    }
    return numbers;
}
/** Of these bill lines, those a live credit note takes something back of. */
export async function creditedBillLines(client, storage, types, scope, company, lineIds) {
    const found = new Set();
    if (!lineIds.length)
        return found;
    const at = new LineStockStorage(storage);
    for (const { item } of types) {
        if (!item.credits || !item.lines)
            continue;
        const head = at.entity(item.entityId);
        const line = at.entity(item.lines.entityId);
        const bill = at.relation(line, item.credits.lineRelationId);
        const { rows } = await withModuleRuntimeRole(client, () => client.query(`SELECT DISTINCT l.${bill}::text AS bill
           FROM ${at.table(line)} l JOIN ${at.table(head)} h
             ON (h.tenant_id, h.environment_id, h.${at.id(head)})
              = (l.tenant_id, l.environment_id, l.${at.relation(line, item.lines.relationId)})
          WHERE l.tenant_id=$1 AND l.environment_id=$2 AND h.${at.company(head)}=$3::uuid
            AND l.${bill} = ANY($4::uuid[]) AND h.${at.column(head, item.stateFieldId)} = ANY($5)
            AND l.${at.archived(line)} IS NULL AND h.${at.archived(head)} IS NULL`, [
            scope.tenantId,
            scope.environmentId,
            company,
            lineIds,
            [item.states.open, item.states.partiallySettled, item.states.settled],
        ]));
        for (const row of rows)
            found.add(row.bill);
    }
    return found;
}
/** The credits of one bill line, in the words of `amountCreditSentence`. */
export const amountsOf = (credits, numbers) => {
    const sums = new Map();
    for (const { credit, amountMinor } of credits)
        sums.set(credit, (sums.get(credit) ?? 0n) + BigInt(amountMinor));
    return [...sums].map(([credit, cents]) => {
        const number = numbers.get(credit);
        return number === undefined
            ? { number: null, cents: null }
            : { number, cents };
    });
};
/** What a person must be able to read to be told what a draft comes to. */
export const draftReads = ({ item }) => [
    item.entityId,
    ...(item.lines ? [item.lines.entityId] : []),
];
/** A live draft, as a person finds it in its list: kind, number and total. */
export async function draftWords(client, storage, { item }, scope, draftId) {
    const missing = (id) => {
        throw new Error(`open drafts: storage is missing ${id}`);
    };
    const entityOf = (id) => storage.entities.find((e) => e.entityId === id) ?? missing(id);
    const column = (entity, fieldId) => identifier(entity.columns.find((c) => c.canonicalFieldId === fieldId)
        ?.physicalName ?? missing(fieldId));
    const document = entityOf(item.entityId);
    const lines = item.lines ?? missing(item.entityId);
    const lineEntity = entityOf(lines.entityId);
    const parent = storage.relations.find((x) => x.relationId === lines.relationId)
        ?.relationColumn.physicalName ?? missing(lines.relationId);
    const { rows } = await withModuleRuntimeRole(client, () => client.query(`SELECT h.${column(document, item.numberFieldId)}::text AS number,
              h.${column(document, item.currencyFieldId)}::text AS currency,
              (SELECT coalesce(sum(l.${column(lineEntity, lines.amountFieldId)}),0)::numeric(38,2)::text
                 FROM ${fulfillmentTable(lineEntity)} l
                WHERE l.tenant_id=h.tenant_id AND l.environment_id=h.environment_id
                  AND l.${identifier(parent)}=h.record_id AND l.archived_at IS NULL) AS total
         FROM ${fulfillmentTable(document)} h
        WHERE h.tenant_id=$1 AND h.environment_id=$2 AND h.record_id=$3`, [scope.tenantId, scope.environmentId, draftId]));
    const row = rows[0];
    const named = row?.number || null;
    const kind = item.entityId
        .slice(item.entityId.indexOf(':entity.') + 8)
        .replace(/^custom_/u, '')
        .replace(/_/gu, ' ');
    return `the draft ${kind} ${named ? `“${named}” ` : ''}of ${row?.currency ?? ''} ${row?.total ?? '0.00'}${named ? '' : ' (it has no number yet)'}`;
}
/** The supplied lines of one record that no Issue has taken yet, by any of its
 * buttons, on whatever draft they stand. */
export async function draftedRows(client, asked) {
    const { rows } = await client.query(`SELECT line_id::text, item_id::text, line_revision::text
       FROM unnest($3::text[]) k(prefix)
      CROSS JOIN LATERAL platform.open_item_drafted_by_key_prefix($1,$2,k.prefix)
      WHERE supply_key::jsonb->>3 = $4`, [
        DOCGEN_CAPABILITY,
        asked.company,
        [
            [asked.entityId],
            ['$taken', asked.entityId],
            ['$time', asked.entityId],
        ].map((start) => `${JSON.stringify(start).slice(0, -1)},`),
        asked.recordId,
    ]);
    return rows;
}
/**
 * MANY-MAKERS-1: the bill buttons of one record have a key each, so two of
 * them pressed together would each find no draft and make one. This key is
 * taken after a button's own, before it looks; a list takes it with its others
 * (step-locks.ts).
 */
export const recordDraftKey = (scope, company, entityId, documentEntityId, recordId) => `northstar.docgen.draft:${JSON.stringify([...scope, company, entityId, documentEntityId, recordId])}`;
export const lockRecordDraft = (client, ...key) => client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
    recordDraftKey(...key),
]);
/**
 * SECTIONS-ONE-BILL-1: what is billed in shares of records that belong to one
 * and the same record (the sections of one job, `record-above.ts`) stands on
 * one draft for each customer, currency and kind of bill. Two people who bill
 * two of those records take this key after the records' own ones and before
 * either looks for that draft; a list of steps takes it with its other keys
 * (step-locks.ts). `above` names that record.
 */
export const shareDraftKey = (scope, company, documentEntityId, counterpartyId, currency, above) => `northstar.docgen.shares:${JSON.stringify([...scope, company, documentEntityId, counterpartyId, currency, above])}`;
export const lockShareDraft = (client, ...key) => client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
    shareDraftKey(...key),
]);
/**
 * The shares that stand on these drafts now, in the order they were billed. A
 * bill line keeps the record it was billed from beside it (its header fence).
 */
export async function sharesOnDrafts(client, asked, drafts) {
    if (!drafts.length)
        return [];
    const { rows } = await client.query(`WITH held AS (
       SELECT d.id, s.line_id, s.line_revision, (x->>'recordId')::uuid AS source,
              f.header_fence->0->>'entityId' AS entity_id, f.header_fence->0->>'recordId' AS record_id
         FROM unnest($2::uuid[]) d(id)
        CROSS JOIN LATERAL platform.open_item_supplied_of(d.id) s
         JOIN LATERAL platform.open_item_supplied_fences(d.id) f ON f.line_id = s.line_id
        CROSS JOIN LATERAL jsonb_array_elements(s.sources) x
        WHERE NOT s.released AND NOT s.issued AND s.legal_entity_id=$1::uuid)
     SELECT h.line_id::text, h.id::text AS item_id, h.line_revision::text, h.entity_id, h.record_id, p.share_minor::text AS minor
       FROM held h
       JOIN platform.open_item_shares_of($1::uuid, ARRAY(SELECT DISTINCT source FROM held))
            WITH ORDINALITY p(line_id, item_id, line_revision, share_line_id, issued, share_percent,
              share_agreed_minor, share_minor, share_deposit_agreed_minor, share_deposit_minor,
              currency, counterparty_now, at)
         ON p.line_id = h.line_id AND p.share_line_id = h.source
      ORDER BY p.at`, [asked.company, [...drafts]]);
    const states = await suppliedLineStates(client, asked.storage, asked.issue, asked, rows.map((row) => row.line_id), suppliedClaims(asked.view, rows));
    return rows.filter((row) => {
        const now = states.get(row.line_id);
        return now?.documentDraft && !now.documentArchived && !now.archived;
    });
}
/**
 * The draft of this customer that bills shares of records which ALL belong to
 * the same one, the oldest first. One that holds no share (typed by hand,
 * whole lines, time, a price rule), or one of another job too, is never
 * joined. Asked under `lockShareDraft`.
 */
export async function openShareDraft(client, asked) {
    const { storage, company } = asked;
    const { item } = asked.issue;
    const at = new LineStockStorage(storage);
    const document = at.entity(item.entityId);
    const { rows: drafts } = await withModuleRuntimeRole(client, () => client.query(`SELECT ${at.id(document)}::text AS id FROM ${at.table(document)}
        WHERE tenant_id=$1 AND environment_id=$2 AND ${at.company(document)}=$3::uuid
          AND ${at.relation(document, item.counterpartyRelationId)}=$4::uuid
          AND ${at.column(document, item.currencyFieldId)}=$5
          AND ${at.column(document, item.stateFieldId)}=$6
          AND ${at.archived(document)} IS NULL`, [
        asked.tenantId,
        asked.environmentId,
        company,
        asked.counterpartyId,
        asked.currency,
        item.states.draft,
    ]));
    const shares = await sharesOnDrafts(client, asked, drafts.map(({ id }) => id));
    const together = await sharesTogether(client, asked, shares, asked.above);
    const fits = shares
        .map((row) => row.item_id)
        .filter((id) => shares.every((row) => row.item_id !== id || together.has(row.record_id)));
    const { dueTerms } = asked.issue;
    if (!dueTerms || !fits.length)
        return fits[0];
    const draft = { ...asked, item, due: dueTerms };
    const mine = [
        ...(await dueAnswers(client, draft, {
            counterpartyId: asked.counterpartyId,
            lines: [{ key: '', records: [asked.pressed] }],
            linked: [],
        })).values(),
    ][0];
    for (const id of new Set(fits)) {
        const its = await draftAnswer(client, draft, id);
        if (its && ('typed' in its || its.key === dueAnswerKey(mine.answer)))
            return id;
        asked.onApart?.();
    }
    return undefined;
}
/** Of the records of these shares, those that belong to `above` now. */
export async function sharesTogether(client, asked, shares, above) {
    const together = new Set();
    for (const entityId of new Set(shares.map((row) => row.entity_id)))
        for (const [recordId, its] of await withModuleRuntimeRole(client, () => recordsAbove(client, asked.storage, asked.view, asked, entityId, shares
            .filter((row) => row.entity_id === entityId)
            .map((row) => row.record_id), billLinkOf(asked.view, entityId, asked.issue.item.entityId))))
            if (its === above)
                together.add(recordId);
    return together;
}
/** The link to the customer by which this type is billed onto that kind. */
const billLinkOf = (view, entityId, documentEntityId) => view.projections.surface.payload.documentGenerations?.find(({ sourceEntityId, target }) => sourceEntityId === entityId &&
    target?.kind === 'bill' &&
    target.documentEntityId === documentEntityId)?.target?.counterpartyRelationId;
/**
 * MANY-MAKERS-1: which of these lines a bill of another type holds, whole or
 * (EVERY-LINKED-1) a share of it. The database refuses to bill them again
 * (0275, 0280); this says where they are, and which of those drafts are gone.
 * `mine` are the button's own bill lines.
 */
export async function heldByOtherTypes(client, storage, others, scope, view, company, lineIds, mine) {
    const { rows } = await client.query(`SELECT s.record_id::text AS record, s.line_id::text, s.line_revision::text, s.item_id::text, s.issued, s.share
       FROM (SELECT w.record_id, w.line_id, w.line_revision, w.item_id, w.issued, false AS share
               FROM platform.open_item_billed_whole($1,$2::text[]) w
             UNION ALL SELECT p.share_line_id, p.line_id, p.line_revision, p.item_id, p.issued, true
               FROM platform.open_item_shares_of($1,$2::uuid[]) p) s
      WHERE s.line_id <> ALL($3::uuid[]) ORDER BY s.issued DESC, s.line_id`, [company, [...lineIds], [...mine]]);
    if (!rows.length)
        return [];
    const places = new Map();
    for (const binding of others)
        for (const [id, now] of await suppliedLineStates(client, storage, binding, scope, rows.map((row) => row.line_id), suppliedClaims(view, rows)))
            places.set(id, {
                binding,
                draft: now.documentDraft && !now.documentArchived && !now.archived,
            });
    const held = [];
    for (const row of rows) {
        const { binding, draft } = places.get(row.line_id) ?? {};
        const number = binding && row.issued
            ? (await recordNumbers(client, storage, [binding], scope, [
                row.item_id,
            ])).get(row.item_id)
            : undefined;
        held.push({
            recordId: row.record,
            line_id: row.line_id,
            line_revision: row.line_revision,
            binding,
            share: row.share,
            // Never taken for gone on a guess.
            live: row.issued || draft !== false,
            name: !binding
                ? 'a kind of bill this application no longer has (bring that kind back in Customize to issue it or to remove the line)'
                : row.issued
                    ? (number ?? 'another bill')
                    : await draftWords(client, storage, binding, scope, row.item_id),
            reads: binding ? draftReads(binding) : [],
        });
    }
    return held;
}
/**
 * HOURS-TO-BILL-1: the open draft invoice another button of the same record
 * already filled, so a record billed by two buttons gets one invoice. Same
 * invoice type, customer, currency and company; the record is the fourth part
 * of the supply key. Every kind of line is asked for, whichever button asks:
 * `[type]` its lines, `['$taken', type]` what they took (BILL-TAKEN-1),
 * `['$time', type]` its clocked time.
 */
export async function openDraftsOf(client, asked) {
    // LOST-UNIT-1B: before any other, what this very list charged for its time.
    const charged = listCharges(asked.recordId);
    const rows = [
        ...charged,
        ...(await draftedRows(client, asked)),
        ...(asked.besideCharges
            ? (await client.query(`SELECT s.line_id::text, s.item_id::text, t.line_revision::text
               FROM platform.open_item_supplied_by_source($1,$2::uuid) s
              CROSS JOIN LATERAL platform.open_item_supplied_of(s.item_id) t
              WHERE NOT s.issued AND t.line_id = s.line_id`, [asked.entityId, asked.recordId])).rows
            : []),
    ];
    const states = await suppliedLineStates(client, asked.storage, asked.issue, asked, rows.map((row) => row.line_id), suppliedClaims(asked.view, rows));
    const own = new Set(charged.map(({ item_id }) => item_id));
    const open = rows
        .filter((row) => {
        const now = states.get(row.line_id);
        return (now?.documentDraft &&
            !now.documentArchived &&
            !now.archived &&
            now.counterpartyId === asked.counterpartyId &&
            now.currency === asked.currency &&
            now.company === asked.company);
    })
        .map((row) => row.item_id)
        .sort();
    return open.find((id) => own.has(id)) ?? open[0];
}
