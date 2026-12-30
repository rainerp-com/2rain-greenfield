import { BILL_RULE_WORDS } from '../../canonical-model/src/bill-rules.js';
import { docgenLineNumberFieldId } from '../../canonical-model/src/document-generation.js';
import { isOpenItemIssue } from '../../canonical-model/src/open-item.js';
import { copiedLineFieldIds, cutAtWord, lineWords, wordFieldIds, wordsReads, } from '../../canonical-model/src/line-words.js';
import { readableRecordTypes, } from '../../runtime/src/press-notes.js';
import { stageRoute } from '../../runtime/src/bill-stages.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import { fulfillmentTable, quoteFulfillmentIdentifier as identifier, } from './fulfillment.js';
import { auditFieldId, withModuleRuntimeRole, } from './module-runtime-interpreter.js';
const wordsOf = new WeakMap();
/** The word fields of a line type under the serving release. */
export function lineWordFields(view, line) {
    const { operation, query, surface, formulaRule } = view.projections;
    const key = operation.payload;
    const known = wordsOf.get(key) ?? new Map();
    wordsOf.set(key, known);
    const found = known.get(line.entityId) ??
        wordFieldIds({
            operation: operation.payload,
            query: query.payload,
            surface: surface.payload,
            formulaRule: formulaRule?.payload,
        }, line.columns
            .filter((c) => c.fieldContract.fieldKind === 'textFieldType')
            .map((c) => c.canonicalFieldId));
    known.set(line.entityId, found);
    return found;
}
/** Where the lines of this type hold their tax code, when they do. */
function lineTaxCodeFields(view, line) {
    const found = parsePinnedOperationCatalog(view.projections.operation.payload).flatMap((operation) => {
        const openItem = 'openItem' in operation ? operation.openItem : undefined;
        const issue = openItem?.bindingVersion === 'openItem.issueApply/v1' ||
            openItem?.bindingVersion === 'openItem.issueApply/v2'
            ? openItem.issue
            : openItem;
        return isOpenItemIssue(issue) &&
            issue.item.lines?.entityId === line.entityId &&
            issue.tax?.lineTaxCodeFieldId
            ? [
                {
                    blankFirst: [
                        ...(issue.tax.rules
                            ? [issue.tax.rules.lineKindFieldId]
                            : [issue.tax.lineTaxCodeFieldId]),
                    ],
                    // SALES-TAX-T4A: Issue asks the rules about both, whoever
                    // wrote them, and stops at another code without a reason.
                    always: issue.tax.rules
                        ? [
                            issue.tax.lineTaxCodeFieldId,
                            issue.tax.rules.lineReasonFieldId,
                        ]
                        : [],
                },
            ]
            : [];
    });
    return {
        blankFirst: found.flatMap((one) => one.blankFirst).map(auditFieldId),
        always: found.flatMap((one) => one.always).map(auditFieldId),
    };
}
/** A text is compared as it is written: "1.0" is another code than "1". */
const textFields = (entity) => entity.columns
    .filter((c) => c.fieldContract.fieldKind === 'textFieldType')
    .map((c) => auditFieldId(c.canonicalFieldId));
/**
 * What people changed on each line since the revision it was supplied at. Only
 * lines whose revision moved are read; the others are not in the answer.
 */
export async function editsSinceClaim(client, asked, lines) {
    const moved = lines.filter((line) => line.current !== line.claimed);
    if (!moved.length)
        return new Map();
    const words = lineWordFields(asked.view, asked.line);
    const codes = lineTaxCodeFields(asked.view, asked.line);
    const byAudit = new Map(asked.line.columns.map((c) => [
        auditFieldId(c.canonicalFieldId),
        c.canonicalFieldId,
    ]));
    // Only the names of the fields that changed come back, never a value. A form
    // sends a field again as it was, perhaps with other zeros: no change.
    const { rows } = await client.query(`SELECT d.record_id, d.revision::text,
            array(SELECT c->>'fieldId' FROM jsonb_array_elements(d.changes) c
                   WHERE (c->'oldState' IS DISTINCT FROM c->'newState'
                          -- A value kept out of the history compares with nothing.
                          OR c#>>'{oldState,state}' NOT IN ('VALUE','CLEARED','ABSENT'))
                     AND CASE WHEN c->>'fieldId' <> ALL($5::text[])
                               AND c#>>'{oldState,value}' ~ '^-?[0-9]+([.][0-9]+)?$'
                               AND c#>>'{newState,value}' ~ '^-?[0-9]+([.][0-9]+)?$'
                              THEN (c#>>'{oldState,value}')::numeric <> (c#>>'{newState,value}')::numeric
                              ELSE true END) AS fields,
            array(SELECT c->>'fieldId' FROM jsonb_array_elements(d.changes) c
                   WHERE c#>>'{oldState,state}' IN ('CLEARED','ABSENT')
                      OR c#>>'{oldState,state}' = 'VALUE' AND c#>>'{oldState,value}' = '') AS blank
       FROM platform.trust_business_change_documents d
      WHERE d.tenant_id=$1 AND d.environment_id=$2 AND d.record_type=$3
        AND d.record_id = ANY($4::text[]) AND d.invocation_outcome='SUCCEEDED'`, [
        asked.tenantId,
        asked.environmentId,
        asked.line.entityId,
        moved.map((line) => line.lineId),
        textFields(asked.line),
    ]);
    return new Map(moved.map((line) => {
        const since = rows.filter((row) => row.record_id === line.lineId &&
            Number(row.revision) > line.claimed &&
            Number(row.revision) <= line.current);
        const told = new Set(since.map((row) => Number(row.revision)));
        // SALES-TAX-T3A: a tax code the button left blank is a person's to type,
        // and typing it changes nothing the button claimed. One it wrote is not.
        const answered = codes.blankFirst.filter((code) => {
            const first = since
                .filter((row) => row.fields.includes(code))
                .sort((a, b) => Number(a.revision) - Number(b.revision))[0];
            return first?.blank.includes(code);
        });
        const typed = new Set();
        const claimed = new Set();
        const chosen = new Set();
        let unnamed = false;
        for (const name of since.flatMap((row) => row.fields)) {
            const fieldId = byAudit.get(name);
            if (fieldId === undefined)
                unnamed = true;
            else if (words.has(fieldId))
                typed.add(fieldId);
            else if (codes.always.includes(name))
                chosen.add(fieldId);
            else if (answered.includes(name))
                continue;
            else
                claimed.add(fieldId);
        }
        return [
            line.lineId,
            {
                wordsOnly: line.current > line.claimed &&
                    told.size === line.current - line.claimed &&
                    !unnamed &&
                    claimed.size === 0,
                words: [...typed].sort(),
                claimed: [...claimed].sort(),
                chosen: [...chosen].sort(),
            },
        ];
    }));
}
/**
 * The lines on which the button would write another text now than it wrote
 * when it drafted them, among the fields a person typed over. What it wrote
 * is the first earlier value the line's own history keeps since the claim;
 * the database compares, so no value comes back.
 */
export async function saysAnother(client, scope, asked) {
    if (!asked.length)
        return new Set();
    const { rows } = await client.query(`SELECT DISTINCT a.line_id
       FROM jsonb_to_recordset($4::jsonb) AS a(line_id text, claimed bigint, field text, now text)
       LEFT JOIN LATERAL (
         SELECT c->'oldState' AS was
           FROM platform.trust_business_change_documents d, jsonb_array_elements(d.changes) c
          WHERE d.tenant_id=$1 AND d.environment_id=$2 AND d.record_type=$3
            AND d.record_id=a.line_id AND d.revision>a.claimed
            AND d.invocation_outcome='SUCCEEDED' AND c->>'fieldId'=a.field
          ORDER BY d.revision LIMIT 1) first ON true
      WHERE coalesce(first.was->>'state','') NOT IN ('VALUE','CLEARED')
         OR coalesce(first.was->>'value','') <> coalesce(a.now,'')`, [
        scope.tenantId,
        scope.environmentId,
        scope.line.entityId,
        JSON.stringify(asked.map((one) => ({
            line_id: one.lineId,
            claimed: one.claimed,
            field: auditFieldId(one.fieldId),
            now: one.now,
        }))),
    ]);
    return new Set(rows.map((row) => row.line_id));
}
/**
 * What a person could have described of a billed record: its texts, numbers,
 * dates, choices and links. Not its stage, a yes or no, or a line's place.
 */
export function describedFields(view, storage, entity) {
    const still = new Set([
        docgenLineNumberFieldId(entity.entityId),
        ...entity.columns
            .filter((c) => c.fieldContract.fieldKind === 'booleanFieldType')
            .map((c) => c.canonicalFieldId),
        ...parsePinnedOperationCatalog(view.projections.operation.payload).flatMap(({ effect }) => effect.kind === 'transitionStateEffect' &&
            effect.entity.targetId === entity.entityId
            ? [effect.stateFieldId]
            : []),
    ]);
    return [
        ...entity.columns.map((c) => c.canonicalFieldId),
        ...storage.relations
            .filter((x) => x.sourceEntityId === entity.entityId)
            .map((x) => x.relationId),
    ].filter((id) => !still.has(id));
}
/**
 * Whether one of `fieldIds` (a quantity, a price) of the billed record moved
 * since the revision it was billed at. A revision its history does not tell
 * of counts as moved: typed words are then quoted, not kept on a guess.
 */
export async function fieldsMoved(client, scope, asked) {
    if (asked.claimed === undefined)
        return true;
    if (asked.claimed === asked.current)
        return false;
    const { rows } = await client.query(`SELECT count(DISTINCT d.revision)::text AS told,
            coalesce(bool_or(EXISTS (
              SELECT 1 FROM jsonb_array_elements(d.changes) c
               WHERE c->>'fieldId' = ANY($7::text[])
                 AND (c#>>'{oldState,state}' NOT IN ('VALUE','CLEARED','ABSENT')
                      OR (c->'oldState' IS DISTINCT FROM c->'newState'
                          AND CASE WHEN c->>'fieldId' <> ALL ($8::text[])
                                    AND c#>>'{oldState,value}' ~ '^-?[0-9]+([.][0-9]+)?$'
                                    AND c#>>'{newState,value}' ~ '^-?[0-9]+([.][0-9]+)?$'
                                   THEN (c#>>'{oldState,value}')::numeric <> (c#>>'{newState,value}')::numeric
                                   ELSE true END)))), false) AS moved
       FROM platform.trust_business_change_documents d
      WHERE d.tenant_id=$1 AND d.environment_id=$2 AND d.record_type=$3 AND d.record_id=$4
        AND d.revision>$5 AND d.revision<=$6 AND d.invocation_outcome='SUCCEEDED'`, [
        scope.tenantId,
        scope.environmentId,
        scope.entity.entityId,
        asked.recordId,
        asked.claimed,
        asked.current,
        asked.fieldIds.map(auditFieldId),
        textFields(scope.entity),
    ]);
    const { told, moved } = rows[0];
    return moved || Number(told) !== asked.current - asked.claimed;
}
/** The numbers of a billed line that its bill stands on: all but its place. */
export const numberFields = (entity, lineNumberFieldId) => entity.columns
    .filter((c) => NUMBER_KINDS.has(c.fieldContract.fieldKind) &&
    c.canonicalFieldId !== lineNumberFieldId)
    .map((c) => c.canonicalFieldId);
const NUMBER_KINDS = new Set([
    'exactDecimalFieldType',
    'integerFieldType',
    'moneyFieldType',
    'quantityFieldType',
]);
/** How many characters a text field of a line holds. */
export function textLength(entity, fieldId) {
    return (entity.columns.find((c) => c.canonicalFieldId === fieldId)?.fieldContract
        .bounds.maximumLength ?? 240);
}
/**
 * Whether a person may read these fields of a type: the whole record, or its
 * shared name when they are all part of it. An answer that cannot be had is
 * a no.
 */
/** Whether the person may read these fields of a record type. */
export const mayRead = async (view, queries, company, entity, fields) => (await queries
    .previewEligibility(view, `${entity.entityId.replace(':entity.', ':query.')}_get`, company, 'query', fields)
    .catch(() => 'ineligible')) === 'eligible';
/**
 * What the person pressing may read of a words choice, asked before the press
 * opens its transaction. A name they may not read is never copied onto a
 * document that others read.
 */
export async function readableWords(view, queries, company, storage, billed, words) {
    if (!words)
        return { own: false, link: false };
    const { own, link, linked } = wordsReads(words);
    const relation = storage.relations.find((x) => x.relationId === link);
    const target = storage.entities.find((e) => e.entityId === relation?.targetEntityId);
    const may = (entity, fields) => mayRead(view, queries, company, entity, fields);
    return {
        own: own !== undefined && (await may(billed, [own])),
        link: target !== undefined && (await may(target, linked)),
    };
}
/** The words of each billed row, by record ID (nothing to say: absent). */
export async function wordsOfRows(client, asked, recordIds) {
    const { words, readable, billed, storage } = asked;
    if (!words || !recordIds.length || !(readable.own || readable.link))
        return new Map();
    const column = (entity, fieldId) => {
        const name = entity.columns.find((c) => c.canonicalFieldId === fieldId)?.physicalName;
        if (!name)
            throw new Error('Unknown field for the words of a line.');
        return identifier(name);
    };
    const relation = readable.link && words.link
        ? storage.relations.find((x) => x.relationId === words.link.relationId)
        : undefined;
    const linked = storage.entities.find((e) => e.entityId === relation?.targetEntityId);
    const joined = relation && linked && words.link;
    const { rows } = await withModuleRuntimeRole(client, () => client.query(`SELECT r.record_id::text,
              ${readable.own ? `r.${column(billed, words.ownFieldId)}::text` : 'NULL::text'} AS own,
              ${joined ? `l.${column(linked, joined.nameFieldId)}::text` : 'NULL::text'} AS name,
              ${joined?.codeFieldId ? `l.${column(linked, joined.codeFieldId)}::text` : 'NULL::text'} AS code
         FROM ${fulfillmentTable(billed)} r
         ${joined
        ? `LEFT JOIN ${fulfillmentTable(linked)} l
                  ON (l.tenant_id, l.environment_id, l.record_id)
                   = (r.tenant_id, r.environment_id, r.${identifier(relation.relationColumn.physicalName)})
                 ${linked.legalEntity ? `AND l.${identifier(linked.legalEntity.column)}=$4::uuid` : ''}`
        : ''}
        WHERE r.tenant_id=$1 AND r.environment_id=$2 AND r.record_id = ANY($3::uuid[])
          AND ($4::uuid IS NOT NULL)`, [asked.tenantId, asked.environmentId, [...recordIds], asked.company]));
    const maximum = textLength(asked.document, words.toFieldId);
    return new Map(rows.flatMap((row) => {
        const text = lineWords(row, maximum);
        return text === null ? [] : [[row.record_id, text]];
    }));
}
/** The field a person calls a record by: its first required free text. */
const nameField = (entity) => {
    const texts = entity.columns.filter((c) => c.fieldContract.fieldKind === 'textFieldType' &&
        c.fieldContract.normalization === 'none');
    return (texts.find((c) => c.fieldContract.required) ?? texts[0])
        ?.canonicalFieldId;
};
/** Whether the person pressing may read the customer's name. */
export async function readableParty(view, queries, company, party) {
    const name = nameField(party);
    return name !== undefined && mayRead(view, queries, company, party, [name]);
}
/**
 * The name of a new draft, so that lists and pickers tell drafts apart before
 * they have a number: the customer, what was drafted and the day. It states
 * the moment of drafting, so it stays true when the lines change later. It
 * never names the record that is billed: a person who reads invoices may not
 * be allowed to read that. It is written into `nameFieldId`, the one field
 * the release says names the document (`draftNameField`), and into no other;
 * null when there is none.
 */
export async function draftName(client, asked) {
    const { document, party } = asked;
    const title = asked.nameFieldId;
    if (title === undefined)
        return null;
    const customer = nameField(party);
    const column = party.columns.find((c) => c.canonicalFieldId === customer);
    const named = column && asked.partyReadable
        ? (await withModuleRuntimeRole(client, () => client.query(`SELECT ${identifier(column.physicalName)}::text AS name
                 FROM ${fulfillmentTable(party)}
                WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3`, [asked.tenantId, asked.environmentId, asked.partyId]))).rows[0]?.name
        : null;
    const { day } = (await client.query('SELECT north_star_internal.inventory_business_period($1, $2)::text AS day', [asked.tenantId, asked.instant])).rows[0];
    const short = (text) => text ? cutAtWord(text.replace(/\s+/gu, ' ').trim(), NAME_CHARACTERS) : '';
    const digits = asked.cents.toString().padStart(3, '0');
    const amount = `${asked.currency} ${digits.slice(0, -2)}.${digits.slice(-2)}${asked.taxed ? ' plus tax' : ''}`;
    const value = [
        short(named),
        asked.grows ? `Draft of ${day}` : `${amount} on ${day}`,
    ]
        .filter((part) => part !== '')
        .join(' · ');
    return value.length <= textLength(document, title)
        ? { fieldId: title, value }
        : null;
}
/** What a press says of the lines it drafted without words. */
export function wordlessNote(lines, words, readable) {
    const kept = (words.link && !readable.link) || (words.ownFieldId && !readable.own);
    return `${lines === 1 ? '1 line does' : `${String(lines)} lines do`} not say what is billed, because ${kept ? 'you may not read the name' : 'no name was found'}. Type the words on the draft before you issue it.`;
}
export const NOTHING_DROPPED = { anew: [], gone: [] };
export const anythingDropped = ({ anew, gone, codes }) => anew.length + gone.length + (codes?.length ?? 0) > 0;
export const alsoDropped = (one, other) => ({
    anew: [...one.anew, ...other.anew],
    gone: [...one.gone, ...other.gone],
    codes: [...(one.codes ?? []), ...(other.codes ?? [])],
});
/**
 * What a press says of them: which, for a person who may read the lines of
 * the document (`line`), so that a correction can be typed again.
 */
export function droppedWordsNotes({ anew, gone, codes = [] }, line) {
    const note = (texts, say) => {
        if (!texts.length)
            return [];
        const shown = texts
            .slice(0, QUOTED)
            .map((text) => `“${cutAtWord(text.replace(/\s+/gu, ' '), QUOTED_CHARACTERS)}”`)
            .join(', ');
        const more = texts.length - QUOTED;
        return [
            {
                text: say(`: ${shown}${more > 0 ? ` and ${String(more)} more` : ''}`),
                plain: say(''),
                about: [line],
            },
        ];
    };
    return [
        ...note(anew, (which) => `Words typed on the draft were not kept, because their lines were drafted anew from what is billed now${which}. Read the new words, and type yours again if they still fit.`),
        ...note(gone, (which) => `Words typed on the draft went with the lines that were taken off it${which}.`),
        ...note(codes, (which) => `The tax code that stood on a line was not kept, because the line is of another kind now or was taken off${which}. The tax rules answer for the lines that stand. Look at the tax code of each line before you issue, and choose again where it is needed.`),
    ];
}
/** Which reason speaks when an invoice has several: the lowest. */
export const LINE_REFUSAL_ORDER = {
    edited: 0,
    removed: 0,
    header: 0,
    stage: 1,
    work: 1,
    covered: 1,
    twice: 2,
    source: 3,
};
const REFUSED = 'openItem.lineSourceChanged';
const NAME_CHARACTERS = 60;
const QUOTED = 10;
const QUOTED_CHARACTERS = 120;
/** What a line of this type is called by, as SQL over its own columns. */
export function lineNameExpression(view, line) {
    const words = lineWordFields(view, line);
    // A line whose button only copies text is called by that text.
    const copied = copiedLineFieldIds(view.projections.surface.payload);
    const columns = [
        ...line.columns.filter((c) => words.has(c.canonicalFieldId)),
        ...line.columns.filter((c) => c.fieldContract.fieldKind === 'textFieldType' &&
            copied.has(c.canonicalFieldId)),
    ].map((c) => `nullif(btrim(${identifier(c.physicalName)}::text), '')`);
    return columns.length ? `coalesce(${columns.join(', ')})` : 'NULL::text';
}
/** The first words on each line, to name it in a sentence. */
export async function namesOfLines(client, request, line, lineIds) {
    const name = lineNameExpression(request.view, line);
    if (name === 'NULL::text' || !lineIds.length)
        return new Map();
    const { rows } = await withModuleRuntimeRole(client, () => client.query(`SELECT record_id::text, ${name} AS name
         FROM ${fulfillmentTable(line)}
        WHERE tenant_id=$1 AND environment_id=$2 AND record_id = ANY($3::uuid[])`, [request.context.tenantId, request.context.environmentId, [...lineIds]]));
    return new Map(rows.flatMap((row) => row.name === null
        ? []
        : [[row.record_id, cutAtWord(row.name, NAME_CHARACTERS)]]));
}
/** The label a page shows for a field, when one does. */
export function fieldLabel(surfacePayload, fieldId) {
    const find = (value) => {
        if (!value || typeof value !== 'object')
            return undefined;
        if (!Array.isArray(value)) {
            const row = value;
            if ((row.fieldId === fieldId || row.field === fieldId) &&
                typeof row.label === 'string')
                return row.label;
        }
        for (const one of Object.values(value)) {
            const label = find(one);
            if (label !== undefined)
                return label;
        }
        return undefined;
    };
    return (find(surfacePayload.surfaces) ?? 'another value');
}
/** The button that bills `source` onto `document`, when there is just one. */
function billingButton(view, storage, document, source) {
    const { documentGenerations = [] } = view.projections.surface.payload;
    const labels = documentGenerations
        .filter(({ sourceEntityId, target }) => {
        if (target.kind === 'collect')
            return (sourceEntityId === document &&
                target.sources.some((one) => one.entityId === source));
        if (target.kind !== 'bill' || target.documentEntityId !== document)
            return false;
        const { lines } = target;
        return lines.kind === 'time'
            ? sourceEntityId === source
            : storage.relations.find((x) => x.relationId === lines.relationId)
                ?.sourceEntityId === source;
    })
        .map(({ label }) => label);
    return labels.length === 1 ? `“${labels[0]}”` : 'the button that drafted it';
}
/**
 * The refusal of a line that is no longer what was billed: which line, what
 * is wrong and the way out. Its `message` stays the stable key; the sentence
 * is chosen by `sayLineRefusal`, once the transaction is over.
 */
export function suppliedLineRefusal(asked) {
    const { view, why } = asked;
    const button = billingButton(view, asked.storage, asked.document, asked.source);
    const stage = why.kind === 'stage'
        ? stageRoute(view, why.entityId, why.state, why.states)
        : undefined;
    const say = (name) => {
        const line = name === undefined ? 'A line of this invoice' : `“${name}”`;
        switch (why.kind) {
            case 'edited': {
                const fields = why.fields.map((id) => fieldLabel(view.projections.surface.payload, id));
                return `${line} was changed by hand after it was drafted${fields.length ? ` (${fields.slice(0, 5).join(', ')})` : ''}, and that is part of what it bills. Use ${button} again to put back what is billed.`;
            }
            case 'removed':
                return `A billed line was taken off this invoice by hand, so what it bills would be lost. Use ${button} again: it drafts the line once more, or leaves it out when there is nothing left to bill.`;
            case 'header':
                return `The customer or the currency of this invoice is not the one ${name === undefined ? 'its lines were' : `${line} was`} billed for. Put the earlier customer and currency back, then issue it.`;
            case 'stage':
                return `What ${name === undefined ? 'a line of this invoice' : line} was billed from is ${stage.is}: the invoice can be issued once it is ${stage.names}. ${stage.way ? `Press ${stage.way.join(', then ')} first.` : `No action takes it there. Use ${button} again to take the line off this invoice.`}`;
            case 'work':
                return `${name === undefined ? 'A line of this invoice' : line} bills ${why.record ? `“${why.record}”` : 'a record'}, and every ${why.work} record it was started for is cancelled. Make a new one for it, or use ${button} again to take the line off this invoice.`;
            case 'covered':
                return why.bills
                    ? `${line} stands for everything on ${why.record ? `“${why.record}”` : 'its record'}, and a part of that is billed on ${why.bills.join(' and ')} already. Void ${why.bills.join(' and ')} first, or credit it in full, then issue this one.`
                    : BILL_RULE_WORDS.issueCovered(line, why.record ? `“${why.record}”` : 'its record', why.total);
            case 'twice':
                return `${line} is already billed on ${name === undefined ? 'another bill' : why.bill}. Void that bill first, or remove this draft and use ${button} again: it bills the rest.`;
            case 'source':
                return `What ${name === undefined ? 'a line of this invoice' : line} was billed from changed after the line was drafted. Use ${button} again to draft it as it is now, then issue the invoice.`;
        }
    };
    return Object.assign(new Error(REFUSED), {
        code: 'SEMANTIC_OPERATION_INPUT_INVALID',
        lineRefusal: {
            text: say(asked.name),
            // The stage of a record is told only to who may read such records.
            plain: stage
                ? 'What a line of this invoice was billed from is in a stage in which the invoice cannot be issued. Ask someone who may open that record.'
                : why.kind === 'work'
                    ? 'The work a line of this invoice is for was cancelled. Ask someone who may open that record.'
                    : why.kind === 'covered'
                        ? 'A line of this invoice and the agreed total of its record would charge for the same work. Ask someone who may open that record.'
                        : say(undefined),
            about: [
                asked.line.entityId,
                ...(why.kind === 'stage' ? [why.entityId] : []),
                ...(why.kind === 'work' ? [why.entityId, why.workEntityId] : []),
                ...(why.kind === 'covered'
                    ? [why.entityId, why.totalEntityId, asked.document]
                    : []),
                ...(why.kind === 'twice' && why.billType ? [why.billType] : []),
            ],
            stage: stage !== undefined,
        },
    });
}
/** Throws `error` again, with the sentence this person may read. */
export async function sayLineRefusal(error, view, queries, company) {
    const found = error?.lineRefusal;
    if (error instanceof Error && found) {
        const readable = await readableRecordTypes(view, queries, company, found.about);
        Object.assign(error, {
            sentence: found.about.every((id) => readable.has(id))
                ? found.text
                : found.plain,
            ...(found.stage && { stageRefusal: true }),
        });
    }
    throw error;
}
