import { derivedStateFieldId } from './board.js';
import { engineCatalogue, listsTold, } from './engine-sources.js';
import { standardCostFieldIds } from './item-costs.js';
import { recordReadQuery } from './record-read-query.js';
import { startingValueCopies, startingValueFields, startingValueReads, startingValues, } from './starting-value-schema.js';
import { takenTitles } from './taken-titles.js';
const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
const rowsOf = (definition, key) => {
    const found = isObject(definition) ? definition[key] : undefined;
    return Array.isArray(found) ? found.filter(isObject) : [];
};
const target = (value) => isObject(value) ? String(value.targetId ?? '') : '';
const active = (row) => row.lifecycle !== 'retired';
/** Where a field may stand and is taken out when this person reads. */
const WITHHELD = [
    // The declaration itself, and what it is made of.
    /^fields\[\]\.(?:tellsF|f)ieldId$/u,
    /^(?:dateTimeFields|logicalFields|createOnlyFields)\[\]\.fieldId$/u,
    /^(?:calculatedDisplayFields|derivedDecimals|derivedTotals|rollups)\[\]\.fieldId$/u,
    /^queries\[\]\.selections\[\]\.field\.targetId$/u,
    // A page, its columns, saved lists and forms.
    /^surfaces\[\]\.list\.columns\[\]\.field$/u,
    /^surfaces\[\]\.list\.views\[\]\.(?:filters|before|linked)\[\]\.field$/u,
    // SMART-LIST-1: such a view goes whole, and the gateway refuses its condition.
    /^surfaces\[\]\.list\.views\[\]\.conditions\.(?:where\..*fieldId|currencies\[\]\.(?:of|by))$/u,
    /^surfaces\[\]\.form\.fields\[\]\.fieldId$/u,
    /^surfaces\[\]\.composition\.fields\[\]\.field$/u,
    /^surfaces\[\]\.composition\.children\[\]\.columns\[\]\.field$/u,
    /^surfaces\[\]\.composition\.children\[\]\.sort\[\]\.fieldId$/u,
    /^surfaces\[\]\.documentEditor\.(?:header|line)Fields\[\]\.fieldId$/u,
    // BUDGET-CHARTS-1: the statement then shows this reader no budget at all.
    /^companyBudget\.(?:account|month|amount)FieldId$/u,
    // SMALL-GAPS-271: what is ordered is withheld whole without it.
    /^orderedCosts\[\]\.amountFieldId$/u,
    /^orderedCosts\[\]\.quantity\.(?:billed\[\]\.)?(?:unitF|f)ieldId$/u,
    // A report that reads it is withheld whole; this is what a report may use.
    /^entities\[\]\.reportSource\.amounts\[\]\.(?:fieldId|currency\.fieldId)$/u,
    /^surfaces\[\]\.report\.body\.(?:(?:dimensions|operands|filters)\[\]|measures\[\]\.operator)\.fieldId$/u,
    // BOOKS-REPORT-1: over the rows of a source each column is asked for by
    // itself: a figure reads "Not shown to you", and a report that sorts, counts
    // or is timed by one is refused in words.
    /^surfaces\[\]\.report\.body\.engine\./u,
    // JOB-GAPS-276: an amount a fill copies is asked for at the press, and
    // whoever may not see it adds the lines without it. What it is copied into
    // must be hidden as well (`copiedInto`).
    /^lineFills\[\]\.amounts\[\]\.(?:from|to)$/u,
    // CODE-READ-1: a company's own query that names it, for a column or only to
    // narrow, gives this person no answer at all; it stops before its program
    // runs (`company-query-read.ts`). A choice named only in `gives` is not asked:
    // it shows a label of the design, no record's value.
    /^logicBlocks\[\]\.looksUp\.(?:reads\[\]\.(?:columns|only)\[\]\.of|gives\.columns\[\]\.value\.fieldId)$/u,
    // FIRST-PAGE-1: Late leaves out a rule by a date this person may not see.
    /^stepDeadlines\[\]\.by\.fieldId$/u,
];
/** Values worked out from a field: hidden with it, wherever they stand. */
const WORKED_OUT = [
    'calculatedDisplayFields',
    'derivedDecimals',
    'derivedTotals',
    'rollups',
];
/**
 * Where a record type of which a role sees only its own records may be named,
 * by the parts that are about that very type (or its lines): each of them
 * reads through the one gateway, or is asked there first.
 */
const OWN_PARTS = new Set([
    'calculatedDisplayFields',
    'createOnlyFields',
    'dateTimeFields',
    'derivedDecimals',
    'derivedTotals',
    'entities',
    // GOING-OUT-1: says how far ahead a date lies; it reads no record.
    'farDates',
    'fields',
    'formulaRules',
    'logicalFields',
    'operations',
    'permissions',
    'queries',
    'relations',
    'rollups',
    'stateMachines',
    // FIRST-PAGE-1: Late asks whose the record is, in its SQL.
    'stepDeadlines',
    // BILL-FIRST-1: how many days back stock is dated; it reads no record.
    'stockBack',
    'storageMappings',
    'surfaces',
]);
/** What an action or a page of the type may not be: it reads beside the gate.
 * The time clock and the work log read through the record's own get. */
const OWN_EXCEPT = [
    // Whole bindings of an action are ruled on by their key (`ACTION_KEYS`).
    /^operations\[\]\.(?:booking|custody|documentPosting|lineFill|lineStock|openItem|openItemApplication|opens|progress|stockCost|structure)\./u,
    /^surfaces\[\]\.(?:calendarResourceRows|launcher|map|measure|timeline)\./u,
    /^stateMachines\[\]\.transitions\[\]\.linkedSteps/u,
];
const STARTS_FROM = /^resolvedValues\[\]\.(?:sourceFieldId|atLeastFieldId|otherwise\.fieldId|bands\.)/u;
/** Where another type may name it: a link, whose name is withheld, a list of
 * linked records, a total or a report, which are withheld whole. */
const OWN_NAMED_BY_OTHERS = [
    // What the platform tries on a new release, on records of its own.
    /^assertions\[\]\.invocation\./u,
    // An action a role loses: it names the action, and shows nothing.
    /^operationRoleNarrowings\[\]\.operationId$/u,
    // CODE-READ-1: a query over records of which the person sees only their own
    // is withheld whole, or says that it is worked out from those alone.
    /^logicBlocks\[\]\.looksUp\./u,
    /^relations\[\]\.(?:relationId|sourceEntity\.targetId|targetEntity\.targetId)$/u,
    /^rollups\[\]\./u,
    /^surfaces\[\]\.report\.body\./u,
    /^surfaces\[\]\.list\.columns\[\]\./u,
    /^surfaces\[\]\.form\.(?:fields|relations)\[\]\./u,
    /^surfaces\[\]\.composition\.(?:fields|children)\[\]\./u,
    /^surfaces\[\]\.composition\.actions\[\]\.navigate\./u,
    /^surfaces\[\]\.documentEditor\.(?:header|line)(?:Fields|Relations)\[\]\./u,
];
const plainKeys = { hide: 'named', own: 'named' };
const reaches = { hide: 'named', own: 'refused' };
const asks = { hide: 'asked', own: 'asked' };
export const ACTION_KEYS = {
    booking: reaches,
    // The request, its card, its history and the decision (serving-gateways.ts).
    changeApproval: asks,
    confirmation: plainKeys,
    custody: reaches,
    documentPosting: reaches,
    effect: plainKeys,
    generationTarget: reaches,
    kind: plainKeys,
    label: plainKeys,
    lifecycle: plainKeys,
    lineStock: reaches,
    module: plainKeys,
    opens: reaches,
    operationId: plainKeys,
    orderAction: reaches,
    permission: plainKeys,
    precondition: plainKeys,
    readBack: plainKeys,
    schemaVersion: plainKeys,
    stagedChangeWriter: reaches,
    stockBinding: reaches,
    stockCost: reaches,
    gatheredCost: reaches,
    structure: reaches,
    tier: plainKeys,
    // Both start with the person's own read of the record.
    timeClock: { hide: 'named', own: 'asked' },
    workLog: { hide: 'named', own: 'asked' },
};
export const STAGE_CHANGE_KEYS = {
    approval: asks,
    argumentFields: plainKeys,
    conditions: plainKeys,
    fromState: plainKeys,
    kind: plainKeys,
    label: plainKeys,
    linkedSteps: reaches,
    meaning: plainKeys,
    orderKey: plainKeys,
    permission: plainKeys,
    schemaVersion: plainKeys,
    toState: plainKeys,
    transitionId: plainKeys,
};
/** The first part of an action on `types` that `rule` does not allow. */
function refusedByPlace(definition, types, rule) {
    const first = (section, row, at, keys) => {
        const key = Object.keys(at).find((one) => at[one] !== undefined && (keys[one]?.[rule] ?? 'refused') === 'refused');
        return key === undefined ? null : { section, row, path: key };
    };
    for (const row of rowsOf(definition, 'operations'))
        if (active(row) && types.has(homeOf(definition, 'operations', row) ?? '')) {
            const found = first('operations', row, row, ACTION_KEYS);
            if (found)
                return found;
        }
    for (const row of rowsOf(definition, 'stateMachines'))
        if (active(row) && types.has(target(row.entity)))
            for (const change of rowsOf(row, 'transitions')) {
                const found = first('stateMachines', change, change, STAGE_CHANGE_KEYS);
                if (found)
                    return found;
            }
    return null;
}
/** ROLE-PDF-1: whether a paper prints its own record and its lines alone. */
const printsOnlyOwn = (row) => row.statementSource === undefined &&
    rowsOf(row, 'layout').every((block) => ['heading', 'text'].includes(String(block.kind)) ||
        (block.kind === 'field' && block.via === undefined) ||
        (block.kind === 'table' &&
            rowsOf(block, 'columns').every(({ via }) => via === undefined)));
/** Whether a paper names this field only where it prints it of its own record. */
function printsOwn(row, fieldId) {
    const fields = new Set();
    for (const block of rowsOf(row, 'layout'))
        for (const place of block.kind === 'table'
            ? rowsOf(block, 'columns')
            : block.kind === 'field'
                ? [block]
                : [])
            if (place.via === undefined)
                fields.add(String(place.fieldId));
    const others = rowsOf(row, 'layout').map((block) => block.kind === 'table'
        ? {
            ...block,
            columns: rowsOf(block, 'columns').filter(({ via }) => via !== undefined),
        }
        : block.kind === 'field' && block.via === undefined
            ? {}
            : block);
    return (fields.has(fieldId) &&
        !JSON.stringify({ ...row, layout: others }).includes(`"${fieldId}"`));
}
/** Those of `fieldIds` that some paper of the design prints of its own record. */
export const printedOwn = (definition, fieldIds) => fieldIds.filter((id) => rowsOf(definition, 'documentTemplateRevisions').some((paper) => printsOwn(paper, id)));
/**
 * Whether a paper prints what some role of the design does not see, or a type
 * of which it sees only its own records. An older runtime opens such a paper
 * without asking.
 */
export function papersBesideRoleReads(definition) {
    const papers = rowsOf(definition, 'documentTemplateRevisions');
    return (papers.length > 0 &&
        roleReadsOf(definition).some(({ roleKey, entityId, ownRelationId }) => (ownRelationId !== undefined &&
            papers.some((paper) => paper.entityId === entityId)) ||
            [...roleSees(definition, roleKey).hidden].some((id) => papers.some((paper) => printsOwn(paper, id)))));
}
/**
 * ROLE-SEND-1: whether this part only sends a paper of the record itself to
 * its customer: the email of it, or a link to read it. Who sends is asked
 * whose the record is, by the database (`paper_kept_from_roles`, 0379).
 */
const sendsItsPaper = (section, row) => section === 'documentEmails' ||
    (section === 'customerLinks' &&
        isObject(row.purpose) &&
        row.purpose.kind === 'view');
/** Whether a type of which some role sees only its own records is sent so. An
 * older runtime would not ask whose the record is. */
export const sendsBesideOwnRecords = (definition) => roleReadsOf(definition).some(({ entityId, ownRelationId }) => ownRelationId !== undefined &&
    ['documentEmails', 'customerLinks'].some((section) => rowsOf(definition, section).some((row) => row.entityId === entityId && sendsItsPaper(section, row))));
/** What an owner calls each part of the application. */
const PART_WORDS = {
    billingPlans: 'a price or billing rule',
    costObjects: 'the cost of a record',
    companyLook: 'how the application looks',
    connectorBindings: 'an address looked up on a map',
    catalogPricing: 'the prices of the catalog',
    customerLinks: 'a link sent to a customer',
    documentCategories: 'the files of a record',
    documentEmails: 'a paper sent by email',
    documentFields: 'the files or signatures of a record',
    documentGenerations: 'a button that makes another record or an invoice',
    documentMatches: 'a comparison of documents',
    documentTaxes: 'the tax of a document',
    documentTemplateRevisions: 'a printed paper',
    dueRules: 'a rule for what is due again',
    recordFollowers: 'a record that follows another',
    entities: 'the figures offered to reports',
    firstPages: 'the first page of a role',
    formulaRules: 'a check made when a record is saved',
    ledgerDimensions: 'the books',
    lineFills: 'lines filled from a list',
    logicBlocks: 'a calculation of your own',
    logicalFields: 'the currency of an amount',
    meterReadings: 'the readings of a meter',
    openItemApplications: 'payments',
    openItemPostings: 'the books',
    openItems: 'an open amount',
    operations: 'an action',
    orderedCosts: 'what is ordered for a record and not billed',
    postingRules: 'the books',
    progressLinks: 'a count of what is done',
    progressMeasures: 'a count of what is done',
    quantityEntries: 'a measured amount',
    queries: 'the search for records',
    resolvedValues: 'a price or value looked up on another record',
    stateMachines: 'an action, its condition or its approval',
    stepDeadlines: 'the day a stage must be done by',
    workflows: 'an automatic step',
};
/** Every place of the live definition that names one of `ids`. */
function mentions(definition, ids) {
    const found = [];
    if (!isObject(definition) || ids.size === 0)
        return found;
    const walk = (value, path, section, row) => {
        if (typeof value === 'string') {
            if (ids.has(value))
                found.push({ path, section, row });
        }
        else if (Array.isArray(value))
            for (const entry of value)
                walk(entry, `${path}[]`, section, row);
        else if (isObject(value))
            for (const [key, entry] of Object.entries(value)) {
                // An ID may be a key as well: no listed path has one.
                if (ids.has(key))
                    found.push({ path: `${path}.{key}`, section, row });
                walk(entry, `${path}.${key}`, section, row);
            }
    };
    for (const [section, value] of Object.entries(definition)) {
        if (section === 'roleReads')
            continue;
        if (Array.isArray(value)) {
            for (const row of value)
                if (!isObject(row))
                    walk(row, `${section}[]`, section, {});
                else if (active(row))
                    walk(row, `${section}[]`, section, row);
        }
        else
            walk(value, section, section, {});
    }
    return found;
}
/** The values of a design that start from another record. */
export const startsOf = (definition) => startingValues(rowsOf(definition, 'resolvedValues'));
const isStart = ({ section, row }) => section === 'resolvedValues' && startsOf({ [section]: [row] }).length > 0;
/**
 * What a value that starts from another record tells of what it was made of.
 * The two fields of its evidence tell all of it, and the value. The value
 * tells it too, but for one the role is shown: with a mark-up between, that
 * tells only what it may take over as it is.
 */
export function startTells(rule, from, copies, shown) {
    const [value, ...evidence] = startingValueFields(rule);
    return [
        { fieldId: value, from: shown.has(value) ? copies : from },
        ...evidence.map((fieldId) => ({
            fieldId,
            from: [...from, value],
        })),
    ];
}
/** `fieldIds` and every value worked out from them, on any record type, but
 * for the prices in `shown`. */
export function hiddenWith(definition, fieldIds, shown = []) {
    const hidden = new Set(fieldIds);
    const seen = new Set(shown);
    const made = [
        ...WORKED_OUT.flatMap((section) => rowsOf(definition, section).map(({ fieldId, ...from }) => ({
            fieldId: String(fieldId),
            text: JSON.stringify(from),
        }))),
        // PRICE-LIST-ANY-1: a field that says of itself which one it tells, for as
        // long as it is there, also when no rule fills it any more.
        ...rowsOf(definition, 'fields').flatMap(({ fieldId, tellsFieldId }) => typeof tellsFieldId === 'string'
            ? [{ fieldId: String(fieldId), text: JSON.stringify([tellsFieldId]) }]
            : []),
        ...startsOf(definition).flatMap((rule) => startTells(rule, startingValueReads(rule), startingValueCopies(rule), seen).map(({ fieldId, from }) => ({ fieldId, text: JSON.stringify(from) }))),
    ];
    for (let before = -1; before !== hidden.size;) {
        before = hidden.size;
        for (const { fieldId, text } of made)
            if ([...hidden].some((id) => text.includes(`"${id}"`)))
                hidden.add(fieldId);
    }
    return hidden;
}
export function roleReadsOf(definition) {
    return rowsOf(definition, 'roleReads');
}
/** All that one role does not see, and the prices it is shown. */
export function roleSees(definition, roleKey, chosen) {
    const mine = roleReadsOf(definition).filter((one) => one.roleKey === roleKey);
    const shown = mine.flatMap(({ shownFieldIds }) => shownFieldIds ?? []);
    return {
        shown,
        hidden: hiddenWith(definition, chosen ?? mine.flatMap(({ hiddenFieldIds }) => hiddenFieldIds ?? []), shown),
    };
}
/** What an item costs, and everything that tells it. */
export const costsOf = (definition) => hiddenWith(definition, rowsOf(definition, 'entities').flatMap((entity) => standardCostFieldIds(String(entity.entityId))));
/** The prices of a type that are made of an amount and a mark-up. */
export function markedUpPrices(definition, entityId) {
    return startsOf(definition).filter((rule) => rule.entityId === entityId && rule.bands !== undefined);
}
/** The fields that say how much is put on top of a cost. */
export const markUpFields = ({ bands, }) => bands ? [bands.upToFieldId, bands.percentFieldId] : [];
export const declaresRoleReads = (definition) => roleReadsOf(definition).length > 0;
const labels = (definition, section, key) => new Map(rowsOf(definition, section).map((row) => [
    String(row[key]),
    String(row.label ?? row[key]),
]));
/** What each field is called; a total is no field of its type and names itself. */
export const fieldLabels = (definition) => new Map([
    ...WORKED_OUT.flatMap((section) => [
        ...labels(definition, section, 'fieldId'),
    ]),
    ...labels(definition, 'fields', 'fieldId'),
]);
/** The roles that can be kept from something: made of named permissions. */
export function restrictableRoles(definition) {
    return rowsOf(definition, 'staffRoles')
        .filter((role) => Array.isArray(role.applicationPermissions) && role.manageStaff !== true)
        .map((role) => ({
        roleKey: String(role.roleKey),
        label: String(role.label),
    }));
}
/** The person a link names: the type a sign-in can be linked to. */
const peopleTypes = (definition) => new Set(rowsOf(definition, 'entities')
    .filter((entity) => active(entity) && entity.accountLinkTarget)
    .map((entity) => String(entity.entityId)));
/** The links of a type that can name the signed-in person. */
export function personLinks(definition, entityId) {
    const people = peopleTypes(definition);
    return rowsOf(definition, 'relations')
        .filter((relation) => active(relation) &&
        relation.ownership === 'reference' &&
        relation.cardinality !== 'manyToMany' &&
        target(relation.sourceEntity) === entityId &&
        people.has(target(relation.targetEntity)))
        .map((relation) => String(relation.relationId));
}
const ownerBuilt = (id) => /:(?:entity|field|relation)\.custom_/u.test(id);
/** The fields the company added to a type, which it may hide. */
export function hideableFields(definition, entityId) {
    return rowsOf(definition, 'fields')
        .filter((field) => active(field) &&
        target(field.entity) === entityId &&
        ownerBuilt(String(field.fieldId)))
        .map((field) => ({
        fieldId: String(field.fieldId),
        label: String(field.label ?? field.fieldId),
    }));
}
/** What each part of the page is called, or the part it belongs to. */
function partName(definition, { section, row, path }) {
    const own = row.label ?? row.title ?? row.name;
    if (section === 'surfaces') {
        const named = `“${String(own ?? row.surfaceId)}”`;
        if (path.includes('.labelField'))
            return `the name shown on links, on ${named},`;
        return `the page ${named}`;
    }
    const entityId = [
        row.entityId,
        row.sourceEntityId,
        row.targetId,
        target(row.entity),
        target(row.sourceEntity),
    ].find((id) => typeof id === 'string' && id.includes(':entity.'));
    const type = entityId
        ? labels(definition, 'entities', 'entityId').get(String(entityId))
        : undefined;
    return [
        PART_WORDS[section] ?? 'another part of the application',
        typeof own === 'string' ? `(“${own}”)` : type ? `of ${type}` : '',
    ]
        .filter(Boolean)
        .join(' ');
}
/**
 * The first reason why an entry cannot hold in this application, or null.
 * Asked for every change to a design, whichever part came last: a paper added
 * after a field was hidden is refused as the hiding would be.
 */
export function roleReadsProblem(definition, 
/** BATCH-275: the prices whose cost could be worked out before this change
 * (`pricesTellingCosts`); `recorded` for a design that is live already. */
toldBefore = new Set()) {
    const declared = roleReadsOf(definition);
    if (declared.length === 0)
        return null;
    const roles = new Map(restrictableRoles(definition).map((role) => [role.roleKey, role.label]));
    const types = labels(definition, 'entities', 'entityId');
    const fieldNames = fieldLabels(definition);
    for (const entry of declared) {
        const subject = entry.entityId;
        const role = roles.get(entry.roleKey);
        if (role === undefined)
            return {
                subject,
                rule: `Something of ${types.get(entry.entityId) ?? entry.entityId} is kept from the role “${labels(definition, 'staffRoles', 'roleKey').get(entry.roleKey) ?? entry.roleKey}”, or shown to it alone. Give that back first (“What a role does not see”); then the role can be taken off or get every permission.`,
            };
        const offered = new Map(hideableFields(definition, entry.entityId).map((field) => [
            field.fieldId,
            field.label,
        ]));
        const type = types.get(entry.entityId) ?? entry.entityId;
        for (const fieldId of entry.hiddenFieldIds ?? []) {
            const label = offered.get(fieldId);
            if (label === undefined)
                return {
                    subject,
                    rule: `Only a field you added to ${type} can be hidden (${fieldNames.get(fieldId) ?? fieldId}).`,
                };
            const problem = hidingProblem(definition, entry, fieldId, label, role);
            if (problem)
                return { subject: fieldId, rule: problem };
        }
        for (const fieldId of entry.shownFieldIds ?? []) {
            const problem = showingProblem(definition, entry, fieldId, offered.get(fieldId), role, toldBefore === 'recorded' || toldBefore.has(shownKey(entry, fieldId)));
            if (problem)
                return { subject: fieldId, rule: problem };
        }
        if (entry.ownRelationId !== undefined) {
            if (!ownerBuilt(entry.entityId) ||
                !personLinks(definition, entry.entityId).includes(entry.ownRelationId))
                return {
                    subject,
                    rule: `Choose a link from ${type}, a record type you built, to a person who can sign in.`,
                };
            const problem = ownRecordsProblem(definition, entry.entityId, type, role);
            if (problem)
                return { subject, rule: problem };
        }
    }
    return null;
}
/**
 * MARKUP-1 (B2): the fields a role sees from which it can work out one that is
 * hidden from it, through any number of steps; null when one of them is not
 * seen, or the field is worked out from nothing.
 */
function workedOutOfSeen(definition, fieldId, sees, above = new Set()) {
    if (above.has(fieldId))
        return null;
    const below = new Set([...above, fieldId]);
    const through = (id) => sees(id) ? [id] : workedOutOfSeen(definition, id, sees, below);
    const all = (ids) => {
        const from = ids.map(through);
        return from.every((one) => one !== null)
            ? [...new Set(from.flatMap((one) => one))]
            : null;
    };
    // One that may be taken over as it is tells it by itself; so does one with
    // a percentage on top, which stands in the rule, and one with a table's,
    // for who sees the table.
    for (const rule of startsOf(definition))
        if (rule.fieldId === fieldId)
            for (const ids of [
                ...startingValueCopies(rule).map((id) => [id]),
                ...(rule.percent === undefined ? [] : [[rule.sourceFieldId]]),
                ...(rule.bands ? [[rule.sourceFieldId, ...markUpFields(rule)]] : []),
            ]) {
                const from = all(ids);
                if (from)
                    return from;
            }
    const known = rowsOf(definition, 'fields').map((row) => String(row.fieldId));
    for (const section of WORKED_OUT)
        for (const { fieldId: made, ...rest } of rowsOf(definition, section)) {
            if (made !== fieldId)
                continue;
            const text = JSON.stringify(rest);
            const found = all(known.filter((id) => id !== fieldId && text.includes(`"${id}"`)));
            if (found)
                return found;
        }
    return null;
}
const shownKey = ({ roleKey }, fieldId) => `${roleKey} ${fieldId}`;
/** What a price that a role is shown tells of its hidden cost, by the fields
 * the role sees (MARKUP-1, B2). */
function costInSight(definition, roleKey, sourceFieldId) {
    const { hidden } = roleSees(definition, roleKey);
    const costs = costsOf(definition);
    return workedOutOfSeen(definition, sourceFieldId, (id) => !costs.has(id) && !hidden.has(id));
}
/**
 * BATCH-275: the prices shown without a cost that the role can work out, by
 * role and field. MARKUP-1 asks this of a change that is being saved; one that
 * was live before stops nothing, or the company could never save another.
 */
export function pricesTellingCosts(definition) {
    const starts = startsOf(definition);
    return new Set(roleReadsOf(definition).flatMap((entry) => (entry.shownFieldIds ?? []).flatMap((fieldId) => {
        const rule = starts.find((one) => one.entityId === entry.entityId && one.fieldId === fieldId);
        return rule &&
            costInSight(definition, entry.roleKey, rule.sourceFieldId)?.length
            ? [shownKey(entry, fieldId)]
            : [];
    })));
}
/**
 * Why a role cannot be shown a price without the cost. It holds as long as
 * the price is made so: taken off, it asks nothing, and the price stays seen.
 */
function showingProblem(definition, { roleKey, entityId, hiddenFieldIds }, fieldId, label, role, toldBefore) {
    if (label === undefined)
        return `Only a field you added to this record type can be shown as a price (${fieldId}).`;
    const refused = (why) => `“${label}” cannot be shown to “${role}” without the cost: ${why}`;
    const starts = startsOf(definition);
    if (starts.some((one) => startingValueFields(one).slice(1).includes(fieldId)))
        return refused('it says what the price was made of.');
    if (hiddenFieldIds?.includes(fieldId))
        return refused('it is hidden from this role as well. Choose one of the two.');
    const rule = starts.find((one) => one.entityId === entityId && one.fieldId === fieldId);
    if (!rule)
        return null;
    const names = fieldLabels(definition);
    // MARKUP-1 (B2): a table can be hidden from a role, a percentage of the rule
    // itself cannot: whoever opens the design reads it, and so the cost.
    if (rule.percent !== undefined)
        return refused(`its percentage stands in the rule itself, where it cannot be hidden, and with both the cost could be worked out. Let it start with a mark-up table instead: one record with “up to” left empty and ${rule.percent} as its percentage gives the same price. Or take the price from the role first.`);
    const { hidden } = roleSees(definition, roleKey);
    const costs = costsOf(definition);
    const copied = startingValueCopies(rule).find((id) => costs.has(id) || hidden.has(id));
    if (copied !== undefined)
        return refused(`it may be exactly “${names.get(copied) ?? copied}”, with no mark-up between. Let it start with a mark-up and from nothing else that this role does not see, or take the price from the role first.`);
    if (!costs.has(rule.sourceFieldId) && !hidden.has(rule.sourceFieldId))
        return refused(`it starts from “${names.get(rule.sourceFieldId) ?? rule.sourceFieldId}”, which this role sees, and with both the mark-up could be worked out. Hide that from the role too, or take the price from the role first.`);
    const from = toldBefore
        ? null
        : costInSight(definition, roleKey, rule.sourceFieldId);
    if (from?.length)
        return refused(`it starts from “${names.get(rule.sourceFieldId) ?? rule.sourceFieldId}”, which is worked out from ${from.map((id) => `“${names.get(id) ?? id}”`).join(' and ')}, and this role sees ${from.length > 1 ? 'all of them' : 'that'}. With the price the mark-up could be worked out. Hide ${from.length > 1 ? 'one of them' : 'that'} from the role too, or take the price from the role first.`);
    const markUp = markUpFields(rule).find((id) => !hidden.has(id));
    return markUp === undefined
        ? null
        : refused(`with “${names.get(markUp) ?? markUp}” of ${labels(definition, 'entities', 'entityId').get(rule.bands.entityId) ?? 'the mark-up'} the role could work the cost out. Hide that from the role too, or take the price from the role first.`);
}
/** The type a part of the application is about; null when it says none. */
function homeOf(definition, section, row) {
    const queryHome = (id) => {
        const query = rowsOf(definition, 'queries').find((one) => one.queryId === id);
        return query ? target(query.sourceEntity) : null;
    };
    if (section === 'surfaces')
        return queryHome(target(row.dataSource));
    if (section === 'permissions')
        return target(row.resource);
    if (section === 'operations') {
        const effect = isObject(row.effect) ? row.effect : {};
        if (target(effect.entity))
            return target(effect.entity);
        const machine = rowsOf(definition, 'stateMachines').find(({ transitions }) => Array.isArray(transitions) &&
            transitions.some((one) => isObject(one) && one.transitionId === target(effect.transition)));
        return machine ? target(machine.entity) : queryHome(target(row.readBack));
    }
    return ([
        row.entityId,
        row.targetId,
        target(row.entity),
        target(row.sourceEntity),
    ].find((id) => typeof id === 'string' && id !== '') ?? null);
}
function ownRecordsProblem(definition, entityId, type, role) {
    const types = new Set([
        entityId,
        ...lineTypesOf(definition, entityId).map((line) => line.entityId),
    ]);
    const idsOf = (section, key) => rowsOf(definition, section)
        .filter((row) => types.has(homeOf(definition, section, row) ?? ''))
        .map((row) => String(row[key]));
    const ids = new Set([
        ...types,
        ...idsOf('fields', 'fieldId'),
        ...idsOf('queries', 'queryId'),
        ...idsOf('operations', 'operationId'),
        ...rowsOf(definition, 'relations')
            .filter((row) => types.has(target(row.sourceEntity)) ||
            types.has(target(row.targetEntity)))
            .map((row) => String(row.relationId)),
    ]);
    const placed = refusedByPlace(definition, types, 'own');
    if (placed)
        return ownRefusal(definition, placed, type, role);
    for (const mention of mentions(definition, ids)) {
        const { section, row, path } = mention;
        // Written on the person's own record, whatever it starts from; a value
        // that starts from a record of this type may take over somebody else's.
        if (isStart(mention) && !STARTS_FROM.test(path))
            continue;
        if (section === 'workflows' && !path.includes('.grants.operations'))
            return ownRefusal(definition, mention, type, role);
        const mine = types.has(homeOf(definition, section, row) ?? '');
        if (mine) {
            if (OWN_PARTS.has(section) &&
                !OWN_EXCEPT.some((except) => except.test(path)))
                continue;
            if (section === 'documentTemplateRevisions' && printsOnlyOwn(row))
                continue;
            if (sendsItsPaper(section, row))
                continue;
        }
        else if (OWN_NAMED_BY_OTHERS.some((allowed) => allowed.test(path)))
            continue;
        return ownRefusal(definition, mention, type, role);
    }
    return null;
}
function keptLists(definition) {
    const declared = roleReadsOf(definition);
    if (!declared.length)
        return [];
    const types = labels(definition, 'entities', 'entityId');
    const roles = labels(definition, 'staffRoles', 'roleKey');
    const names = fieldLabels(definition);
    const listsOf = (of) => new Set(rowsOf(definition, 'queries')
        .filter((query) => active(query) && of.has(target(query.sourceEntity)))
        .map((query) => String(query.queryId)));
    return declared.flatMap((entry) => {
        const role = roles.get(entry.roleKey) ?? entry.roleKey;
        const type = types.get(entry.entityId) ?? entry.entityId;
        return [
            ...(entry.hiddenFieldIds ?? []).map((fieldId) => {
                const label = names.get(fieldId) ?? fieldId;
                return {
                    entry,
                    lists: listsOf(toldWith(definition, entry, fieldId)),
                    tells: `“${label}” of ${type}, which “${role}” does not see`,
                    refused: (part) => `“${label}” cannot be hidden from “${role}”: ${part} may read it and pass it on. Take that step off first, or leave “${label}” visible.`,
                };
            }),
            ...(entry.ownRelationId === undefined
                ? []
                : [
                    {
                        entry,
                        lists: listsOf(new Set([
                            entry.entityId,
                            ...lineTypesOf(definition, entry.entityId).map((line) => line.entityId),
                        ])),
                        tells: `the records of others of ${type}, and “${role}” is kept to its own`,
                        refused: (part) => ownRefused(part, type, role),
                    },
                ]),
        ];
    });
}
/** Once for each design a catalogue was made of: a design holds many workflows. */
const keptOf = new WeakMap();
function keptThrough(definition, reads, catalogue) {
    const kept = keptOf.get(catalogue) ?? keptLists(definition);
    keptOf.set(catalogue, kept);
    if (!kept.length)
        return [];
    const told = reads.flatMap((id) => {
        const source = catalogue.sources.get(id);
        return [
            ...(source?.parts ?? []),
            ...(source?.columns ?? []),
            ...[catalogue.figures.get(id)],
        ].flatMap((one) => (one?.rests ? listsTold(one.rests) : []));
    });
    return kept.filter(({ lists }) => told.some((list) => lists.has(list)));
}
/** What these reads of a workflow tell although a role is kept from it, as the
 * end of a sentence, or null. */
export const keptFromRole = (definition, reads, catalogue) => keptThrough(definition, reads, catalogue)[0]?.tells ?? null;
const readsOf = (workflow) => isObject(workflow.grants) && Array.isArray(workflow.grants.reads)
    ? workflow.grants.reads.map(String)
    : [];
/** The workflows that rest in this design for such a read, by their IDs. */
export function restBesideRole(definition) {
    const steps = rowsOf(definition, 'workflows').filter((row) => readsOf(row).length);
    if (!steps.length || !roleReadsOf(definition).length)
        return new Set();
    const catalogue = engineCatalogue(definition);
    return new Set(steps
        .filter((row) => keptThrough(definition, readsOf(row), catalogue).length)
        .map((row) => String(row.workflowId)));
}
/**
 * Asked with force ONCE, of what is being saved: a workflow that would read what
 * a role is kept from, or an entry of a role beside a workflow that reads it
 * and does not rest already. No other change is ever refused for it.
 */
export function workflowBesideRoleProblem(definition, saved, restedBefore) {
    if (!saved.workflowIds.length && !saved.roles.length)
        return null;
    const steps = rowsOf(definition, 'workflows').filter((row) => readsOf(row).length);
    if (!steps.length || !roleReadsOf(definition).length)
        return null;
    const catalogue = engineCatalogue(definition);
    for (const row of steps) {
        const id = String(row.workflowId);
        const itself = saved.workflowIds.includes(id);
        if (!itself && restedBefore.has(id))
            continue;
        const found = keptThrough(definition, readsOf(row), catalogue).find(({ entry }) => itself ||
            saved.roles.some(({ roleKey, entity }) => roleKey === entry.roleKey && entity === entry.entityId));
        if (found)
            return {
                subject: found.entry.entityId,
                rule: itself
                    ? `What this workflow reads may tell ${found.tells}, and it could pass that on. Give that role back what is kept from it, or let the workflow read something else.`
                    : found.refused(partName(definition, {
                        section: 'workflows',
                        row,
                        path: 'workflows[].grants.reads[]',
                    })),
            };
    }
    return null;
}
const ownRefused = (part, type, role) => `“${role}” cannot be kept to its own records of ${type}: ${part} would still show, or use, those of others. Take that part off first, or give the role all records.`;
const ownRefusal = (definition, mention, type, role) => ownRefused(partName(definition, mention), type, role);
/** The types that tell this field: its own, and each with a value worked out
 * from it that this role would not see either. */
function toldWith(definition, { roleKey, entityId }, fieldId) {
    const typeOf = typesOfFields(definition);
    return new Set([...roleSees(definition, roleKey, [fieldId]).hidden].map((id) => typeOf.get(id) ?? entityId));
}
/** JOB-GAPS-276: the first amount a fill copies `fieldId` into, by somebody
 * who sees it, and that this role would then read. */
const copiedInto = (definition, fieldId, hidden) => rowsOf(definition, 'lineFills')
    .flatMap((fill) => rowsOf(fill, 'amounts'))
    .filter(({ from, to }) => from === fieldId && !hidden.has(String(to)))
    .map(({ to }) => String(to))[0];
function hidingProblem(definition, entry, fieldId, label, role) {
    const { roleKey, entityId } = entry;
    const refused = (why) => `“${label}” cannot be hidden from “${role}”: ${why}`;
    const names = fieldLabels(definition);
    const titles = takenTitles(definition);
    for (const id of roleSees(definition, roleKey, [fieldId]).hidden) {
        const copy = copiedInto(definition, id, roleSees(definition, roleKey).hidden);
        if (copy !== undefined) {
            const type = typesOfFields(definition).get(copy) ?? '';
            return refused(`lines filled from a list copy it into “${names.get(copy) ?? copy}” of ${labels(definition, 'entities', 'entityId').get(type) ?? type}, which this role would still see. Hide that from the role first, or leave “${label}” visible.`);
        }
        for (const mention of [
            ...mentions(definition, new Set([id])),
            // A text such a part chooses by itself: no list of paths has it.
            ...titles
                .filter((one) => one.fieldId === id)
                .map((one) => ({ ...one, path: `${one.section}[].(title)` })),
        ]) {
            if (WITHHELD.some((path) => path.test(mention.path)))
                continue;
            // What starts from it is hidden with it, and the server alone reads it.
            if (isStart(mention))
                continue;
            if (mention.section === 'documentTemplateRevisions' &&
                printsOwn(mention.row, id))
                continue;
            if (WORKED_OUT.includes(mention.section) &&
                mention.row.fieldId !== id)
                continue;
            const from = id === fieldId
                ? 'it'
                : `“${names.get(id) ?? id}”, which is worked out from it`;
            return refused(`${partName(definition, mention)} would still show ${from}, or tell something of it. Take it out of that part first, or leave “${label}” visible.`);
        }
    }
    // An automatic step works with rights of its own and may write what it read
    // anywhere, or send it: one that may read the record, or another one with a
    // value worked out from the field, is refused beside it.
    const told = toldWith(definition, entry, fieldId);
    const placed = refusedByPlace(definition, told, 'hide');
    if (placed)
        return refused(`${partName(definition, placed)} may still show it. Take it off first, or leave “${label}” visible.`);
    for (const type of told)
        if (!recordReadQuery(definition, type))
            return refused(`nothing says which roles read ${labels(definition, 'entities', 'entityId').get(type) ?? type}. Leave “${label}” visible.`);
    const shows = new Set(rowsOf(definition, 'queries')
        .filter((query) => active(query) && told.has(target(query.sourceEntity)))
        .map((query) => String(query.queryId)));
    const automatic = mentions(definition, shows).find(({ section }) => section === 'workflows');
    if (automatic)
        return refused(`${partName(definition, automatic)} may read it and pass it on. Take that step off first, or leave “${label}” visible.`);
    const field = rowsOf(definition, 'fields').find((row) => row.fieldId === fieldId);
    const permissions = rowsOf(definition, 'staffRoles').find((row) => row.roleKey === roleKey)?.applicationPermissions;
    const adds = rowsOf(definition, 'operations').some((operation) => active(operation) &&
        isObject(operation.effect) &&
        operation.effect.kind === 'createRecordEffect' &&
        target(operation.effect.entity) === entityId &&
        permissions.includes(target(operation.permission)));
    if (field?.presence === 'required' && adds)
        return refused(`it must be filled in when a record is added, and this role may add one. Make it optional, take that right from the role, or leave it visible.`);
    return null;
}
/** What stands for a figure the company keeps from the person's role. */
export const NOT_SHOWN_FOR_ROLE = 'not shown for your role';
/** SHARED-LISTS-2: what stands where a linked record's name may not be read.
 * Never the record's ID, and never a dash: a dash says there is no link. */
export const NAME_NOT_SHOWN = 'not shown to you';
/** What stands where a link leads to a record that is not the person's own. */
export const NOT_VISIBLE_TO_YOU = 'not visible to you';
/** The line tables of a type: children that live in it, one level. */
export function lineTypesOf(definition, entityId) {
    return rowsOf(definition, 'relations')
        .filter((relation) => active(relation) &&
        relation.ownership === 'parentScopedChild' &&
        target(relation.targetEntity) === entityId)
        .map((relation) => ({
        entityId: target(relation.sourceEntity),
        parentRelationId: String(relation.relationId),
    }))
        .sort((a, b) => (a.entityId < b.entityId ? -1 : 1));
}
/** The type each field, total and calculation stands on. */
const typesOfFields = (definition) => new Map([
    ...rowsOf(definition, 'fields'),
    ...WORKED_OUT.flatMap((section) => rowsOf(definition, section)),
].map((row) => [
    String(row.fieldId),
    target(row.entity) || String(row.entityId),
]));
/** Every field, total and link that is there, and the stage of each type: of
 * the whole design, or of one type. */
export function fieldsThere(definition, entityId) {
    const of = (type) => entityId === undefined || type === entityId;
    return new Set([
        ...['fields', ...WORKED_OUT].flatMap((section) => rowsOf(definition, section)
            .filter((row) => active(row) && of(target(row.entity) || String(row.entityId)))
            .map((row) => String(row.fieldId))),
        ...rowsOf(definition, 'relations')
            .filter((row) => active(row) && of(target(row.sourceEntity)))
            .map((row) => String(row.relationId)),
        ...rowsOf(definition, 'stateMachines')
            .filter((row) => active(row) && of(target(row.entity)))
            .map((row) => derivedStateFieldId(String(row.machineId))),
    ]);
}
export function compiledRoleReads(definition) {
    const declared = roleReadsOf(definition);
    if (declared.length === 0)
        return null;
    const typeOf = typesOfFields(definition);
    const reached = new Map();
    const at = (roleKey, entityId) => {
        const key = `${roleKey} ${entityId}`;
        const found = reached.get(key) ?? {
            roleKey,
            entityId,
            hidden: new Set(),
            shown: [],
            own: null,
        };
        reached.set(key, found);
        return found;
    };
    for (const one of declared) {
        const { roleKey, entityId, hiddenFieldIds = [], ownRelationId } = one;
        for (const id of roleSees(definition, roleKey, hiddenFieldIds).hidden)
            at(roleKey, typeOf.get(id) ?? entityId).hidden.add(id);
        if (one.shownFieldIds)
            at(roleKey, entityId).shown = one.shownFieldIds;
        if (ownRelationId === undefined)
            continue;
        const plan = { kind: 'ownRecordsPlan', relationId: ownRelationId };
        at(roleKey, entityId).own = { ...plan, entityId };
        for (const line of lineTypesOf(definition, entityId))
            at(roleKey, line.entityId).own = { ...plan, ...line };
    }
    return [...reached.entries()]
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([, { hidden, shown, ...one }]) => ({
        ...one,
        hiddenFieldIds: [...hidden].sort(),
        ...(shown.length && { shownFieldIds: [...shown].sort() }),
    }));
}
/**
 * Asked of the policy under a type's own read permission: which live roles let
 * this person read it, and in which companies? It allows nothing.
 */
export const ROLE_READS_POLICY_INPUT_KIND = 'registeredRoleReadsPolicyInput';
/**
 * The company's own key of a stored role, which carries its version:
 * `staff-business:<key>:<version>` (migration 0118). Any other key is no role
 * of the company's list, and nothing can be kept from it.
 */
export function companyRoleKey(storedKey) {
    return (/^staff-business:([a-z][a-z0-9-]*):[0-9a-f-]{36}$/u.exec(storedKey)?.[1] ??
        storedKey);
}
