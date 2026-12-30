/**
 * ROLE-CHOICES-1: what a company ticks on a role of its own, beside the
 * permissions the role names: whole records of the lists every company
 * shares, stock taken without seeing its cost, files, and figures in reports.
 *
 * Every tick is off until the company sets it. A tick becomes ordinary grants
 * of the role's version (migration 0301, `staff_choice_grants`; the function
 * `roleChoiceGrants` below is its twin, compared by a test), so it is held in
 * one company, given by an assignment and lost at the go-live that takes it
 * away, as every permission is.
 *
 * This file is the one list of what a shared record shows. A field that is not
 * listed stays hidden: an item's standard costs, and every field the company
 * added itself, which could hold a bank account.
 */
import { compareCodeUnits } from './diagnostics.js';
import { documentPaperPermission, documentSendPermission, } from './documents.js';
import costInputs from './stock-cost-inputs.json' with { type: 'json' };
import { isItemEntity, standardCostFieldIds } from './item-costs.js';
/** What a company may tick. */
export const ROLE_CHOICES = [
    'addFiles',
    'addParties',
    'customers',
    'items',
    'locations',
    'makePapers',
    'openFiles',
    'ownResult',
    'prepareMonth',
    'reportFigures',
    'sendPapers',
    'takeStock',
];
/** An older runtime would drop the ticks from the roles it shows and reviews. */
export const ROLE_CHOICES_OPERATION_READER = 226;
/** ROLE-PDF-1: nor would one below this rung know the tick for papers. */
export const ROLE_PAPERS_OPERATION_READER = 268;
/** ROLE-SEND-1: nor the tick for sending them to customers. */
export const ROLE_SENDS_OPERATION_READER = 273;
const MARK = 'northstar.roles:permission.';
/** Stock at cost, taken and put back by a person who is not shown the cost. */
export const STOCK_COST_UNSEEN_PERMISSION_ID = `${MARK}stock_cost_unseen`;
export const STOCK_COST_UNSEEN_RESOURCE_ID = 'northstar.roles:scope.stock-cost';
/** ONE-SHOP-ROLE-1: the result of the one shop, department or place that names
 * this person, and nothing else of the books. */
export const OWN_RESULT_GRANT = [
    'northstar.ledger:permission.own_result_read',
    'northstar.ledger:capability.own_result',
];
/** What the company's own page shows to who prepares its month. */
const OWN_COMPANY_FIELDS = [
    'legal_entity_code',
    'legal_entity_name',
    'legal_entity_status',
];
export const isCompanyEntity = (entityId) => entityId.split(':entity.')[1] === 'legal_entity';
/** An older runtime would drop these ticks from a role it reviews. */
export const PRESS_TICKS_OPERATION_READER = 272;
/** ROLE-SHARED-2: nor would one below this rung know the tick that adds
 * contacts. Provisional; renumbered at integration. */
export const ROLE_PARTIES_OPERATION_READER = 282;
const COST_SOURCES = new Set(Object.values(costInputs.sources).map((source) => source.family));
/** A type whose read is asked only to work out what taken stock cost. */
export const isStockCostSource = (entityId) => COST_SOURCES.has(entityId.split(':entity.')[1] ?? '');
/** Whether a read of a stock action is asked because it says what goods cost: of
 * a built-in record, or of the company's own that bring goods in at a cost. */
export const readsStockCost = (read) => read.resourceId !== null &&
    (read.costSource === true || isStockCostSource(read.resourceId));
/** The record types a list tick opens, each with the fields it shows. */
const SHARED_LISTS = {
    customers: {
        party: [
            'party_number',
            'party_name',
            'party_contact_summary',
            'party_default_currency',
            'party_payment_terms',
            'party_default_salesperson_party_id',
            'party_default_ship_to_address_id',
            'party_default_tax_code_id',
            'party_credit_limit',
            'party_credit_hold',
        ],
        party_address: [
            'party_address_label',
            'party_address_recipient',
            'party_address_street',
            'party_address_city',
            'party_address_region',
            'party_address_postal_code',
            'party_address_country',
        ],
        party_role: ['party_role_kind', 'party_role_status'],
    },
    items: {
        item: [
            'item_sku',
            'item_name',
            'item_description',
            'item_base_unit',
            'item_price_cad',
            'item_price_usd',
            'item_price_eur',
            'item_reorder_point',
            'item_reorder_up_to',
            'item_preferred_location_id',
            'item_lead_time_days',
            'item_preferred_supplier_id',
            'item_inventory_policy',
            'item_tracking',
            'item_reorder_rule',
        ],
        item_alias: ['item_alias_value', 'item_alias_kind'],
    },
    locations: {
        location: [
            'location_code',
            'location_name',
            'location_type',
            'location_status',
            'location_status_reason',
            'location_status_changed_at',
        ],
    },
};
const plain = (fields) => Object.fromEntries(fields.map((field) => [field, true]));
/** The owner's yes of 26 December 2026: customers and suppliers. Never the
 * kind of a worker (a sign-in can be linked to one) or of a salesperson.
 * `role_press_list` holds the same for the database, and a test compares. */
export const CONTACT_PRESS_LIST = Object.freeze({
    party: {
        create: plain(['party_number', 'party_name', 'party_contact_summary']),
        update: plain(['party_name', 'party_contact_summary']),
    },
    party_role: {
        within: 'party_role_party',
        create: {
            party_role_kind: ['customer', 'supplier'],
            party_role_status: ['active'],
        },
    },
    party_address: {
        within: 'party_address_party',
        create: plain(SHARED_LISTS.customers.party_address),
        update: plain(SHARED_LISTS.customers.party_address),
    },
});
/**
 * ROLE-SHARED-1: a role is held in one company, and the policy asks which
 * company a press is for. A press on a record every company shares, or on the
 * company itself, names none, so it is denied to such a role. These are the
 * only presses a tick opens: of the ledger each by its operation, of a shared
 * record by its type and by what is done to it. The database holds the same and
 * asks again in the transaction that writes. Whatever is not here stays denied.
 */
const PRESS_TICKS = {
    addParties: {
        mark: 'adds_parties',
        presses: [],
    },
    prepareMonth: {
        mark: 'prepares_month',
        // These write no field: their arguments are the ledger's to judge.
        presses: [
            'bookkeeping_recognition_run',
            'bookkeeping_bank_statement',
            'bookkeeping_bank_match',
        ],
    },
};
export const PRESS_TICK_NAMES = Object.freeze(Object.keys(PRESS_TICKS));
/** The right a press tick brings: held in one company, on nothing else. */
export const pressTickGrant = (tick) => [
    `${MARK}${PRESS_TICKS[tick].mark}`,
    `northstar.roles:scope.${PRESS_TICKS[tick].mark}`,
];
/** Read from the operation's own effect, authored or compiled. A move, an
 * archive or a link set later is neither adding nor correcting. */
export function pressOfOperation(operation) {
    const effect = operation.effect;
    const verb = effect?.kind === 'createRecordEffect'
        ? 'create'
        : effect?.kind === 'updateRecordEffect'
            ? 'update'
            : undefined;
    return {
        operationId: String(operation.operationId),
        ...(verb && { entityId: String(effect?.entity?.targetId ?? ''), verb }),
    };
}
const listedPress = (press, list) => {
    const type = split(press.entityId ?? '')?.local;
    const found = type !== undefined && Object.hasOwn(list, type) ? list[type] : null;
    const fields = press.verb === 'create' || press.verb === 'update'
        ? found?.[press.verb]
        : undefined;
    return found && fields ? { within: found.within, fields } : null;
};
/** ROLE-SHARED-2: what a page may ask for in such a press; null: a press of a
 * shared record that no tick opens. */
export function tickedFieldsOf(press, list = CONTACT_PRESS_LIST) {
    const listed = listedPress(press, list);
    if (!listed)
        return null;
    const { namespace } = split(press.entityId);
    return {
        fields: new Map(Object.entries(listed.fields).map(([local, may]) => [
            `${namespace}:field.${local}`,
            may === true ? may : may.map((one) => `${namespace}:option.${one}`),
        ])),
        relationId: listed.within !== undefined && press.verb === 'create'
            ? `${namespace}:relation.${listed.within}`
            : null,
        part: listed.within !== undefined,
    };
}
/** The tick that opens this very press; null: none does. */
export function pressTickOf(press, list = CONTACT_PRESS_LIST) {
    const local = press.operationId.split(':operation.')[1] ?? '';
    return (PRESS_TICK_NAMES.find((tick) => PRESS_TICKS[tick].presses.includes(local)) ?? (listedPress(press, list) ? 'addParties' : null));
}
/**
 * Whether the input of such a press holds only what its tick may write: the
 * listed fields, of a choice the listed options, and the link to the record it
 * is a part of. Everything not listed is refused, a field the company added
 * with it.
 */
export function pressTickAllows(press, input, list = CONTACT_PRESS_LIST) {
    if (pressTickOf(press, list) === null)
        return false;
    const listed = listedPress(press, list);
    // The arguments of a ledger's press are the ledger's to judge.
    if (!listed)
        return true;
    const record = (value) => value === undefined
        ? {}
        : typeof value === 'object' && value !== null && !Array.isArray(value)
            ? value
            : null;
    const given = record(input);
    const values = given && record(given.values);
    const patch = given && record(given.patch);
    const links = given && record(given.relations);
    if (!given || !values || !patch || !links)
        return false;
    const known = [
        'recordId',
        'expectedRevision',
        'values',
        'patch',
        'relations',
    ];
    return (Object.keys(given).every((key) => known.includes(key)) &&
        [...Object.entries(values), ...Object.entries(patch)].every(([id, value]) => {
            const field = id.split(':field.')[1] ?? '';
            const may = Object.hasOwn(listed.fields, field)
                ? listed.fields[field]
                : null;
            return (may === true ||
                (may !== null && may.includes(String(value).split(':option.')[1])));
        }) &&
        Object.keys(links).every((id) => press.verb === 'create' &&
            listed.within !== undefined &&
            id.split(':relation.')[1] === listed.within));
}
const LISTS = Object.keys(SHARED_LISTS);
export const isListChoice = (choice) => LISTS.includes(choice);
const split = (entityId) => {
    const at = entityId.indexOf(':entity.');
    return at < 1
        ? null
        : { namespace: entityId.slice(0, at), local: entityId.slice(at + 8) };
};
function listed(entityId) {
    const entity = split(entityId);
    if (!entity)
        return null;
    for (const choice of LISTS) {
        const types = SHARED_LISTS[choice];
        if (Object.hasOwn(types, entity.local))
            return {
                choice,
                fieldIds: types[entity.local].map((field) => `${entity.namespace}:field.${field}`),
            };
    }
    return null;
}
/** The mark that opens this record type; null: no tick opens it. */
export function sharedRecordPermissionId(entityId) {
    // One for each type: a role holds a permission on one resource only.
    return listed(entityId) && `${MARK}sees_${split(entityId).local}`;
}
/** The tick that brought such a mark; null for any other permission. */
export function choiceOfRecordMark(permissionId) {
    const local = permissionId.split(`${MARK}sees_`)[1];
    return local === undefined
        ? null
        : (listed(`northstar.roles:entity.${local}`)?.choice ?? null);
}
/** The only fields such a record shows. Empty: no tick opens the type. */
export function sharedRecordFieldIds(entityId) {
    // ROLE-SHARED-1: the company's own record, only ever the one asked for.
    if (isCompanyEntity(entityId))
        return new Set(OWN_COMPANY_FIELDS.map((field) => `${entityId.split(':entity.')[0]}:field.${field}`));
    return new Set(listed(entityId)?.fieldIds ?? []);
}
/** The links the release itself put on these types, which a tick shows. */
const SHARED_LINKS = {
    item_alias: ['item_alias_item'],
    location: ['location_parent'],
    party_address: ['party_address_party'],
    party_role: ['party_role_party'],
};
/** The only links such a record shows. A link the company added is not one:
 * like its own fields, it could say anything. */
export function sharedRecordRelationIds(entityId) {
    const entity = listed(entityId) && split(entityId);
    return new Set(entity
        ? (Object.hasOwn(SHARED_LINKS, entity.local)
            ? SHARED_LINKS[entity.local]
            : []).map((link) => `${entity.namespace}:relation.${link}`)
        : []);
}
const rows = (value, key) => {
    const list = typeof value === 'object' && value !== null
        ? value[key]
        : undefined;
    return Array.isArray(list)
        ? list.filter((row) => typeof row === 'object' && row !== null)
        : [];
};
const target = (value) => String(value?.targetId ?? '');
const live = (row) => row.lifecycle !== 'retired';
/** True when any staff role of the package has a tick. */
export function declaresRoleChoices(definition) {
    return rows(definition, 'staffRoles').some((role) => role.choices !== undefined);
}
/** ROLE-PDF-1: true when any staff role may make and open papers by a tick. */
export function declaresRolePapers(definition) {
    return rows(definition, 'staffRoles').some((role) => Array.isArray(role.choices) && role.choices.includes('makePapers'));
}
/** True when any staff role of the package has one of the press ticks. */
export function declaresPressTicks(definition) {
    return rows(definition, 'staffRoles').some(({ choices }) => Array.isArray(choices) &&
        PRESS_TICK_NAMES.some((tick) => choices.includes(tick)));
}
/** ROLE-SHARED-2: true when any staff role may add contacts by a tick. */
export function declaresPartiesAdd(definition) {
    return rows(definition, 'staffRoles').some(({ choices }) => Array.isArray(choices) && choices.includes('addParties'));
}
/** ROLE-SEND-1: true when any staff role may send papers by a tick. */
export function declaresRoleSends(definition) {
    return rows(definition, 'staffRoles').some((role) => Array.isArray(role.choices) && role.choices.includes('sendPapers'));
}
/** The record types whose own read permission is among `permissionIds`. */
function typesRead(definition, permissionIds) {
    const chosen = new Set(permissionIds);
    return new Set(rows(definition, 'permissions')
        .filter((permission) => permission.action === 'read' &&
        live(permission) &&
        chosen.has(String(permission.permissionId)))
        .map((permission) => target(permission.resource)));
}
/** Released reports and named totals: their own right, and what each reads. */
function released(definition) {
    return rows(definition, 'surfaces')
        .filter(live)
        .flatMap((surface) => {
        const report = surface.report;
        const measure = surface.measure;
        const one = report ?? measure;
        const body = one?.body;
        return one
            ? [
                {
                    id: String(one.reportId ?? one.measureId),
                    reads: String(body?.source?.entityId),
                },
            ]
            : [];
    });
}
const DOCUMENTS = 'northstar.documents:resource.attachments';
/**
 * The grants the ticks of one role bring, from the live design and the reads
 * the SAME role names; sorted as the role's version sorts them.
 */
export function roleChoiceGrants(definition, role) {
    const { applicationPermissions, choices = [] } = role;
    if (applicationPermissions === 'all' || choices.length === 0)
        return [];
    const active = new Set(rows(definition, 'entities')
        .filter(live)
        .map((entity) => String(entity.entityId)));
    const reads = new Set([...typesRead(definition, applicationPermissions)].filter((entityId) => active.has(entityId)));
    const has = (choice) => choices.includes(choice);
    const grants = [];
    const opened = [...active].filter((entityId) => {
        const found = listed(entityId);
        return found !== null && has(found.choice);
    });
    for (const entityId of opened)
        grants.push([sharedRecordPermissionId(entityId), entityId]);
    if (has('takeStock'))
        grants.push([
            STOCK_COST_UNSEEN_PERMISSION_ID,
            STOCK_COST_UNSEEN_RESOURCE_ID,
        ]);
    if (has('ownResult'))
        grants.push(OWN_RESULT_GRANT);
    // A role that may not see contacts whole adds none.
    for (const tick of PRESS_TICK_NAMES)
        if (has(tick) && (tick !== 'addParties' || has('customers')))
            grants.push(pressTickGrant(tick));
    if (has('openFiles'))
        for (const action of ['view', 'download'])
            grants.push([`northstar.documents:permission.${action}`, DOCUMENTS]);
    if (has('addFiles')) {
        grants.push(['northstar.documents:permission.upload', DOCUMENTS]);
        for (const entityId of reads)
            grants.push([
                entityId.replace(':entity.', ':permission.document_attach_'),
                entityId,
            ]);
    }
    if (has('makePapers'))
        for (const entityId of reads)
            grants.push([documentPaperPermission(entityId), entityId]);
    if (has('sendPapers'))
        for (const entityId of reads)
            grants.push([documentSendPermission(entityId), entityId]);
    if (has('reportFigures')) {
        const shown = new Set(opened.flatMap((entityId) => [...sharedRecordFieldIds(entityId)]));
        for (const field of rows(definition, 'fields').filter(live)) {
            const fieldId = String(field.fieldId);
            const entityId = target(field.entity);
            if (shown.has(fieldId) ||
                (reads.has(entityId) &&
                    !(isItemEntity(entityId) &&
                        standardCostFieldIds(entityId).includes(fieldId))))
                grants.push([
                    fieldId.replace(':field.', ':permission.custom_report_field_'),
                    fieldId,
                ]);
        }
        for (const report of released(definition))
            if (reads.has(report.reads) || opened.includes(report.reads))
                grants.push([
                    report.id
                        .replace(':report.custom_', ':query.custom_report_')
                        .replace(':measure.custom_', ':query.custom_measure_'),
                    report.id,
                ]);
        // A list of what is owed asks for every list it adds up as well.
        for (const surface of rows(definition, 'surfaces').filter(live))
            if (surface.openItemAccount) {
                const surfaceId = String(surface.surfaceId);
                grants.push([
                    surfaceId.replace(':surface.', ':query.open_item_detail_'),
                    surfaceId,
                ]);
            }
    }
    return grants.sort((a, b) => compareCodeUnits(a[0], b[0]) || compareCodeUnits(a[1], b[1]));
}
