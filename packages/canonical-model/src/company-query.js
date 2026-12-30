/**
 * CODE-READ-1: a company's own query as an entry of the shared catalogue
 * (`engine-sources.ts`), and what stands in its way in a design. The whole
 * design is walked ONCE for all its queries (`companyQueries`); whoever asks
 * for several hands the answer on.
 *
 * What a query rests on is worked out here, from what it says it reads: every
 * list, field and link that it names, for a column, for a title or only to
 * narrow. Nobody writes it down.
 *
 * A query whose list, field or link is gone goes idle ALONE: it is no source any
 * more and says so; no other list of the company is touched.
 */
import { derivedStateFieldId, selectedFieldIds } from './board.js';
import { COMPANY_CODE_LIMITS, COMPANY_QUERY_SOURCE, } from './company-code.js';
import { sourceTitleFieldId } from './due-again-title.js';
import { engineCatalogue, figureReadsWhole, listsTold, readsWhole, registerEngineSourceProvider, restsTogether, } from './engine-sources.js';
import { inspectPredicateForExecution } from './predicate-kernel.js';
import { active, rows, target } from './record-fact.js';
export const COMPANY_QUERY_PROVIDER = 'northstar.company-query';
/** `idleDays` as a part of a canonical ID: `idle_days`. */
const slug = (key) => key.replace(/[A-Z]/gu, (letter) => `_${letter.toLowerCase()}`);
export const companyQuerySourceId = (logicBlockId) => `${COMPANY_QUERY_SOURCE}${logicBlockId}`;
export const companyQueryColumnId = (logicBlockId, key) => `company.query:column.${logicBlockId}.${slug(key)}`;
export const companyQueryTitleId = (logicBlockId, key) => `company.query:title.${logicBlockId}.${slug(key)}`;
const byId = (definition, section, id) => new Map(rows(definition, section)
    .filter(active)
    .map((row) => [String(row[id]), row]));
/** An ordinary list of a type: what a page of it reads, nothing special. */
const ordinary = (query) => query.tier === 'q0' &&
    query.queryType === 'list' &&
    !query.readModel &&
    (query.filter === undefined ||
        inspectPredicateForExecution(query.filter).outcome === 'accepted');
/** A type's stage is a choice of its stages, though no field declares it. */
const stageField = (machine) => ({
    fieldId: derivedStateFieldId(String(machine.machineId)),
    label: String(machine.label ?? 'Stage'),
    entity: machine.entity,
    fieldType: {
        kind: 'enumFieldType',
        options: (machine.states ?? []).map(({ stateId, label }) => ({ optionId: stateId, label })),
    },
});
const allFields = (definition) => new Map([
    ...byId(definition, 'fields', 'fieldId'),
    ...rows(definition, 'stateMachines')
        .filter(active)
        .map(stageField)
        .map((field) => [String(field.fieldId), field]),
]);
/** A list of every record: a stored design writes "no filter" as true. */
const unfiltered = ({ filter }) => filter === undefined ||
    inspectPredicateForExecution(filter).outcome === 'accepted';
function design(definition, asked) {
    const fields = allFields(definition);
    const queries = byId(definition, 'queries', 'queryId');
    const fieldsOf = new Map();
    for (const field of fields.values()) {
        const typeId = target(field.entity);
        const known = fieldsOf.get(typeId);
        if (known)
            known.push(field);
        else
            fieldsOf.set(typeId, [field]);
    }
    const listOf = new Map();
    for (const query of queries.values()) {
        const typeId = target(query.sourceEntity);
        if (ordinary(query) && unfiltered(query) && !listOf.has(typeId))
            listOf.set(typeId, query);
    }
    let engines;
    return {
        engines: () => (engines ??= asked ?? enginesOf(definition)),
        entities: byId(definition, 'entities', 'entityId'),
        fields,
        relations: byId(definition, 'relations', 'relationId'),
        queries,
        listOf,
        fieldsOf,
    };
}
const kindOf = (field) => String(field.fieldType?.kind);
/** Which input a field may fill, as it is stored. */
const FILLS = {
    textFieldType: ['text'],
    enumFieldType: ['text'],
    booleanFieldType: ['boolean'],
    integerFieldType: ['integer'],
    exactDecimalFieldType: ['integer'],
    quantityFieldType: ['integer'],
    dateFieldType: ['date'],
    /** A moment as the company's own day. */
    dateTimeFieldType: ['date'],
};
const amountOf = (types, field) => types.entities.get(target(field.entity))?.reportSource
    ?.amounts?.find(({ fieldId }) => fieldId === field.fieldId);
/** The engines' own entries. A query is one of the catalogue too, and rests on
 * no query: while a query is planned, none is declared. */
let planning = false;
function enginesOf(definition) {
    planning = true;
    try {
        return engineCatalogue(definition);
    }
    finally {
        planning = false;
    }
}
/** Which input a declared value may fill. A kind that is not here is not
 * offered, and refused in words. */
const ENGINE_FILLS = {
    text: 'text',
    choice: 'text',
    record: 'text',
    instant: 'text',
    date: 'date',
    yesNo: 'boolean',
    count: 'integer',
    quantity: 'integer',
    money: 'integer',
};
/** One declared value as a column of a read, or why not. `all` is what stands
 * beside it, by the columns the read names. */
function engineColumn(column, type, { label, value, known }, all) {
    const { key, of } = column;
    const said = column.as ?? 'value';
    if (known === 'shown')
        return `${key} reads “${label}”, which is known for the rows of one page only`;
    const beside = value.kind === 'money'
        ? value.currency
        : value.kind === 'quantity'
            ? value.unit
            : undefined;
    const engine = { kind: 'engine', valueId: of };
    if (said === 'currency' || said === 'unit')
        return (said === 'currency') === (value.kind === 'money') &&
            beside !== undefined &&
            type === 'text'
            ? { key, said, of: engine }
            : `${key} cannot be read from “${label}” that way`;
    if (said === 'label'
        ? value.kind !== 'choice'
        : said === 'moment'
            ? value.kind !== 'instant'
            : said === 'title'
                ? value.kind !== 'record' || !value.title
                : value.kind === 'instant' || ENGINE_FILLS[value.kind] !== type)
        return `${key} cannot be read from “${label}” that way`;
    if (said === 'value' &&
        typeof beside === 'object' &&
        !all.some((one) => 'of' in one &&
            one.of === of &&
            one.as === (value.kind === 'money' ? 'currency' : 'unit')))
        return `${key} reads “${label}”, whose ${value.kind === 'money' ? 'currency' : 'unit'} can differ from row to row; read it beside it`;
    if (value.kind === 'record') {
        const [typeId, ...others] = value.typeIds;
        if (!typeId || others.length)
            return `${key} reads “${label}”, which may be a record of several kinds`;
        return {
            key,
            said,
            of: {
                kind: 'link',
                relationId: of,
                typeId,
                queryId: '',
                titleFieldId: value.title?.columnId ?? '',
            },
        };
    }
    return { key, said, of: engine };
}
/** The columns one column hands on: itself, the currency or unit it stands in,
 * and what its record is called. Whoever may not have one of them may not have
 * it: one place, for the plan and for the questions about rights. */
function columnsHandedOn(columns, columnId) {
    const one = columns.find((column) => column.columnId === columnId);
    if (!one)
        return [];
    const { value } = one;
    const beside = value.kind === 'money'
        ? value.currency
        : value.kind === 'quantity'
            ? value.unit
            : value.kind === 'record'
                ? value.title
                : undefined;
    const id = typeof beside === 'object' ? beside.columnId : undefined;
    return [one, ...columns.filter((column) => column.columnId === id)];
}
export const figureColumns = (figure) => [
    { columnId: figure.figureId, label: figure.label, value: figure.value },
    ...(figure.beside ?? []),
];
/** Everything the engines' part of a read rests on. */
export function engineRestsOf({ source, figures, columns, }) {
    const handed = (from, id) => columnsHandedOn(from, id).flatMap(({ rests }) => rests ?? []);
    return source
        ? [
            ...source.parts.map(({ rests }) => rests),
            ...columns.flatMap(({ of }) => of.kind === 'engine'
                ? handed(source.columns, of.valueId)
                : of.kind === 'link'
                    ? handed(source.columns, of.relationId)
                    : []),
        ]
        : figures.flatMap((figure) => [
            figure.rests,
            ...handed(figureColumns(figure), figure.figureId),
        ]);
}
/** What a query can read of the engines: rows known now, the same for whoever
 * may read them all, on the one snapshot its other reads stand in. */
const queryable = (source) => source.provider !== COMPANY_QUERY_PROVIDER && readsWhole(source);
/** The rows of an engine as a read. */
function planSource(types, block, read, sourceId) {
    const { port } = read;
    const source = types.engines().sources.get(sourceId);
    if (!source)
        return `${port} reads rows that no engine gives`;
    if (!queryable(source))
        return `${port} reads “${source.label}”, which asks for a day, is worked out by itself, or whose rows depend on who asks; a query cannot read it yet`;
    if (read.only)
        return `${port} is read from an engine; let the program choose its rows`;
    const declared = block.inputs.find(({ key }) => key === port);
    const ports = declared?.type === 'rows' ? declared.columns : [];
    const columns = [];
    for (const column of read.columns) {
        if ('itself' in column)
            return `${column.key} is a record itself; name the column of “${source.label}” that holds one`;
        const of = source.columns.find(({ columnId }) => columnId === column.of);
        if (!of)
            return `${column.key} reads what “${source.label}” does not have`;
        const handed = columnsHandedOn(source.columns, of.columnId);
        if (handed.some(({ known }) => known === 'shown'))
            return `${column.key} reads “${of.label}”, which is known for the rows of one page only`;
        const planned = engineColumn(column, ports.find(({ key }) => key === column.key).type, of, read.columns);
        if (typeof planned === 'string')
            return planned;
        columns.push(planned);
    }
    const plan = {
        port,
        queryId: '',
        typeId: '',
        titleFieldId: undefined,
        columns,
        links: [],
        named: [],
        only: [],
        most: read.most,
        onlyOwn: read.onlyOwn === true,
        source,
        figures: [],
    };
    return { plan, rests: engineRestsOf(plan) };
}
/** The read against the design, or why it cannot stand, in words. */
function planRead(types, block, read) {
    const { port, from } = read;
    if (from.kind === 'source')
        return planSource(types, block, read, from.sourceId);
    if (from.kind !== 'records')
        return `${port} is read from no list`;
    const query = types.queries.get(from.queryId);
    if (!query || !ordinary(query))
        return `${port} reads a list that is not there`;
    const typeId = target(query.sourceEntity);
    const label = String(types.entities.get(typeId)?.label ?? typeId);
    const selected = new Set(selectedFieldIds(query));
    const declared = block.inputs.find(({ key }) => key === port);
    const ports = declared?.type === 'rows' ? declared.columns : [];
    const queries = new Set([from.queryId]);
    const fields = new Set();
    const own = new Set();
    const links = new Map();
    const figures = new Map();
    const link = (relationId) => {
        const relation = types.relations.get(relationId);
        if (!relation ||
            target(relation.sourceEntity) !== typeId ||
            !['manyToOne', 'oneToOne'].includes(String(relation.cardinality)))
            return null;
        const to = target(relation.targetEntity);
        const list = types.listOf.get(to);
        const titleFieldId = sourceTitleFieldId(types.fieldsOf.get(to) ?? [], to);
        if (!list ||
            !titleFieldId ||
            !selectedFieldIds(list).includes(titleFieldId))
            return null;
        return {
            kind: 'link',
            relationId,
            typeId: to,
            queryId: String(list.queryId),
            titleFieldId,
        };
    };
    const titleFieldId = sourceTitleFieldId(types.fieldsOf.get(typeId) ?? [], typeId);
    const title = titleFieldId && selected.has(titleFieldId) ? titleFieldId : undefined;
    const columns = [];
    for (const column of read.columns) {
        const { key } = column;
        const type = ports.find((one) => one.key === key).type;
        const said = column.as ?? 'value';
        if ('itself' in column) {
            if (said === 'title' && !title)
                return `a ${label} has no name to read`;
            columns.push({ key, said, of: { kind: 'itself' } });
            continue;
        }
        const field = types.fields.get(column.of);
        if (field && target(field.entity) === typeId && selected.has(column.of)) {
            const kind = kindOf(field);
            const name = String(field.label);
            const fits = said === 'value'
                ? (FILLS[kind]?.includes(type) ?? false)
                : said === 'label'
                    ? kind === 'enumFieldType'
                    : said === 'moment'
                        ? kind === 'dateTimeFieldType'
                        : said === 'unit'
                            ? kind === 'quantityFieldType'
                            : said === 'currency'
                                ? amountOf(types, field) !== undefined
                                : false;
            if (!fits)
                return `${key} cannot be read from “${name}” that way`;
            const places = field.fieldType.scale;
            if (type === 'integer' &&
                typeof places === 'number' &&
                (column.decimals ?? 0) < places)
                return `${key} reads “${name}”, which has ${String(places)} decimal places; say so, or a value could not be read whole`;
            fields.add(column.of);
            own.add(column.of);
            columns.push({ key, said, of: { kind: 'field', fieldId: column.of } });
            // The currency an amount stands in rests on the field that says it.
            const currency = amountOf(types, field)?.currency;
            if (currency?.kind === 'stored') {
                if (currency.via !== undefined ||
                    !selected.has(String(currency.fieldId)))
                    return `${key} reads “${name}”, whose currency this list does not show`;
                fields.add(String(currency.fieldId));
                own.add(String(currency.fieldId));
                if (said === 'value' &&
                    !read.columns.some((one) => 'of' in one && one.of === column.of && one.as === 'currency'))
                    return `${key} reads “${name}”, whose currency can differ from record to record; read its currency beside it`;
            }
            continue;
        }
        const figure = types.engines().figures.get(column.of);
        if (figure?.ofTypeId === typeId) {
            if (!figureReadsWhole(figure))
                return `${key} reads “${figure.label}”, which asks for a day, or is known for the records of one page only; a query cannot read it yet`;
            const planned = engineColumn(column, type, figure, read.columns);
            if (typeof planned === 'string')
                return planned;
            figures.set(figure.figureId, figure);
            columns.push(planned);
            continue;
        }
        const to = link(column.of);
        if (!to)
            return `${key} reads a field or link that “${label}” does not show`;
        if (type !== 'text' || !['value', 'title'].includes(said))
            return `${key} is a link: its record, or what that is called`;
        queries.add(to.queryId);
        fields.add(to.relationId).add(to.titleFieldId);
        links.set(to.relationId, to);
        columns.push({ key, said, of: to });
    }
    let narrowed = false;
    for (const one of read.only ?? []) {
        const field = types.fields.get(one.of);
        if (field && target(field.entity) === typeId && selected.has(one.of)) {
            const options = field.fieldType.options;
            if (kindOf(field) !== 'enumFieldType')
                return `${port} can be narrowed by a choice or a link, not by “${String(field.label)}”`;
            if ('value' in one &&
                !options?.some(({ optionId }) => optionId === one.value))
                return `“${String(field.label)}” has no such choice`;
            fields.add(one.of);
            own.add(one.of);
            continue;
        }
        const to = link(one.of);
        if (!to)
            return `${port} is narrowed by what “${label}” does not show`;
        if ('value' in one)
            return `${port} is narrowed by a record; a record is always asked for`;
        const ask = block.looksUp.asks?.find((a) => a.port === one.ask);
        if (ask?.recordOf !== to.typeId)
            return `${one.ask} does not ask for the kind of record ${port} links to`;
        if (narrowed)
            return `${port} is narrowed by one link at most`;
        narrowed = true;
        queries.add(to.queryId);
        fields.add(to.relationId).add(to.titleFieldId);
        links.set(to.relationId, to);
    }
    if (title) {
        fields.add(title);
        own.add(title);
    }
    const plan = {
        port,
        queryId: from.queryId,
        typeId,
        titleFieldId: title,
        columns,
        links: [...links.values()],
        named: [...own],
        only: read.only ?? [],
        most: read.most,
        onlyOwn: read.onlyOwn === true,
        figures: [...figures.values()],
    };
    return {
        plan,
        rests: [
            { queryIds: [...queries], fieldIds: [...fields] },
            ...engineRestsOf(plan),
        ],
    };
}
function planOf(types, block) {
    const reads = [];
    const all = [];
    for (const read of block.looksUp.reads) {
        const planned = planRead(types, block, read);
        if (typeof planned === 'string')
            return planned;
        reads.push(planned.plan);
        // A name that is kept would be handed on as if the row had none.
        for (const { nameFieldIds = [], ...rests } of planned.rests)
            all.push({
                ...rests,
                fieldIds: [...rests.fieldIds, ...nameFieldIds],
                ...(!read.onlyOwn && { wholeQueryIds: rests.queryIds }),
            });
    }
    // A handle can only be one that was handed in.
    const handed = new Set(reads.flatMap(({ typeId, columns }) => columns.flatMap(({ said, of }) => said !== 'value' || of.kind === 'field' || of.kind === 'engine'
        ? []
        : [of.kind === 'link' ? of.typeId : typeId])));
    for (const { key, value } of block.looksUp.gives.columns) {
        if (value.kind === 'record' && !handed.has(value.typeId))
            return `${key} is a record of a kind that nothing hands in`;
        if (value.kind === 'choice' &&
            kindOf(types.fields.get(value.fieldId) ?? {}) !== 'enumFieldType')
            return `${key} is a choice of a field that is not there`;
    }
    for (const { port, recordOf } of block.looksUp.asks ?? [])
        if (recordOf !== undefined && !types.listOf.has(recordOf))
            return `${port} asks for a record of a kind that is not there`;
    return {
        block,
        reads,
        rests: restsTogether(all),
        options: new Map(block.looksUp.gives.columns.flatMap(({ value }) => value.kind === 'choice'
            ? [
                [
                    value.fieldId,
                    ((types.fields.get(value.fieldId)?.fieldType)
                        .options ?? []).map(({ optionId }) => String(optionId)),
                ],
            ]
            : [])),
    };
}
const isLooking = (block) => block.looksUp !== undefined;
export function companyQueries(definition) {
    const blocks = rows(definition, 'logicBlocks').filter(isLooking);
    // A design without a query is not walked at all.
    const types = blocks.length ? design(definition) : null;
    const plans = new Map(blocks.map((block) => [block.logicBlockId, planOf(types, block)]));
    return { of: (id) => plans.get(id), ids: [...plans.keys()] };
}
/** One declared value as an offer; none when a query cannot read it. */
function engineOffer(of, label, value) {
    const fills = ENGINE_FILLS[value.kind];
    if (!fills)
        return [];
    const beside = value.kind === 'money'
        ? value.currency
        : value.kind === 'quantity'
            ? value.unit
            : undefined;
    return [
        {
            of,
            label,
            fills,
            ...(beside !== undefined && {
                [value.kind === 'money' ? 'currency' : 'unit']: typeof beside === 'string'
                    ? beside
                    : `read it beside it with as "${value.kind === 'money' ? 'currency' : 'unit'}"`,
            }),
            ...(value.kind === 'choice' && {
                choices: value.options.map(({ optionId, label: words }) => ({
                    value: optionId,
                    label: words,
                })),
            }),
        },
    ];
}
export const companyQuerySourceOffers = (
/** What the design's engines declare, asked once by who reads the design. */
engines) => [...engines.sources.values()].flatMap((source) => !queryable(source)
    ? []
    : [
        {
            source: source.sourceId,
            label: source.label,
            row: source.row,
            columns: source.columns
                .filter(({ known }) => known !== 'shown')
                .flatMap(({ columnId, label, value }) => engineOffer(columnId, label, value)),
        },
    ]);
export function companyQueryOffers(definition, 
/** A link's name stands on the pages that show it. */
linkLabel, engines) {
    const types = design(definition, engines);
    const linksOf = new Map();
    for (const relation of types.relations.values()) {
        const typeId = target(relation.sourceEntity);
        linksOf.set(typeId, [...(linksOf.get(typeId) ?? []), relation]);
    }
    return [...types.listOf].flatMap(([typeId, list]) => {
        const entity = types.entities.get(typeId);
        if (!entity)
            return [];
        const fields = selectedFieldIds(list).flatMap((fieldId) => {
            const field = types.fields.get(fieldId);
            const fills = field && FILLS[kindOf(field)]?.[0];
            if (!field || !fills)
                return [];
            const type = field.fieldType;
            const currency = amountOf(types, field)?.currency;
            return [
                {
                    of: fieldId,
                    label: String(field.label),
                    fills,
                    ...(typeof type.scale === 'number' && { decimals: type.scale }),
                    ...(currency && {
                        currency: currency.kind === 'fixed'
                            ? String(currency.currencyCode)
                            : 'read it beside the amount with as "currency"',
                    }),
                    ...(type.options !== undefined && {
                        choices: type.options.map(({ optionId, label }) => ({
                            value: String(optionId),
                            label: String(label),
                        })),
                    }),
                },
            ];
        });
        for (const figure of types.engines().figuresOf.get(typeId) ?? [])
            if (figureReadsWhole(figure))
                fields.push(...engineOffer(figure.figureId, figure.label, figure.value));
        return fields.length
            ? [
                {
                    list: String(list.queryId),
                    type: typeId,
                    label: String(entity.label),
                    fields,
                    links: (linksOf.get(typeId) ?? []).flatMap((relation) => types.listOf.has(target(relation.targetEntity))
                        ? [
                            {
                                of: String(relation.relationId),
                                label: linkLabel(String(relation.relationId)),
                                to: target(relation.targetEntity),
                            },
                        ]
                        : []),
                },
            ]
            : [];
    });
}
/**
 * What each thing a query names is called: a list, link, choice, stage, or what
 * an engine declares. The design is walked once, when the first name is asked.
 */
export function companyQueryLabels(definition, linkLabel) {
    let names;
    const walk = () => {
        const types = design(definition);
        const found = new Map();
        const put = (id, label) => {
            if (typeof label === 'string')
                found.set(String(id), label);
        };
        const { sources, figures } = types.engines();
        for (const source of sources.values()) {
            put(source.sourceId, source.label);
            source.columns.forEach(({ columnId, label }) => put(columnId, label));
        }
        for (const { figureId, label } of figures.values())
            put(figureId, label);
        for (const query of types.queries.values())
            put(query.queryId, types.entities.get(target(query.sourceEntity))?.label);
        for (const id of types.relations.keys())
            put(id, linkLabel(id));
        for (const field of types.fields.values()) {
            put(field.fieldId, field.label);
            for (const one of field.fieldType.options ?? [])
                put(one.optionId, one.label);
        }
        return found;
    };
    return (id) => (names ??= walk()).get(id);
}
/** One query that does not stand in the design yet, against it: what a form
 * shows real rows of before anything is drafted. */
export const plannedCompanyQuery = (definition, block) => isLooking(block)
    ? planOf(design(definition), block)
    : 'it does not say what it looks up';
/** Why this block cannot be a query of this design, or null. */
export function companyQueryProblem(definition, block) {
    if (!isLooking(block))
        return null;
    const plan = planOf(design(definition), block);
    return typeof plan === 'string' ? plan : null;
}
function valueOf(types, columnId, value) {
    switch (value.kind) {
        case 'moment':
            return { kind: 'instant' };
        case 'choice':
            return {
                kind: 'choice',
                options: (types.get(value.fieldId)?.fieldType
                    ?.options ?? []).map(({ optionId, label }) => ({
                    optionId: String(optionId),
                    label: String(label),
                })),
            };
        case 'quantity':
            return {
                kind: 'quantity',
                unit: typeof value.unit === 'string'
                    ? value.unit
                    : { columnId: columnId(value.unit.column) },
            };
        case 'money':
            return {
                kind: 'money',
                currency: typeof value.currency === 'string'
                    ? value.currency
                    : { columnId: columnId(value.currency.column) },
            };
        case 'record':
            return { kind: 'record', typeIds: [value.typeId] };
        default:
            return value;
    }
}
/** A query as every block sees it. */
export function companyQuerySource(definition, { block, rests }, fields = allFields(definition)) {
    const { logicBlockId, label, outputs, looksUp } = block;
    const { gives } = looksUp;
    const columnId = (key) => companyQueryColumnId(logicBlockId, key);
    const [output] = outputs;
    const declared = output?.type === 'rows' ? output.columns : [];
    const columns = gives.columns.flatMap(({ key, value }) => {
        const port = declared.find((one) => one.key === key);
        const shown = valueOf(fields, columnId, value);
        const own = {
            columnId: columnId(key),
            label: port.label,
            value: shown,
            ...(port.optional && { empty: true }),
            ...(['money', 'quantity', 'count'].includes(value.kind) && {
                adds: true,
            }),
        };
        if (shown.kind !== 'record')
            return [own];
        // What it is called stands in a column the platform fills.
        const title = companyQueryTitleId(logicBlockId, key);
        return [
            { ...own, value: { ...shown, title: { columnId: title } } },
            {
                columnId: title,
                label: port.label,
                value: { kind: 'text' },
                empty: true,
            },
        ];
    });
    return {
        sourceId: companyQuerySourceId(logicBlockId),
        label,
        row: gives.row,
        columns,
        ...(gives.standsFor !== undefined && {
            standsFor: { columnId: columnId(gives.standsFor) },
        }),
        parts: [{ partId: `company.query:part.${logicBlockId}`, label, rests }],
        speaksOf: 'now',
        companies: 'one',
        ownStep: true,
        // A list has an order of its own; without one, the rows' own IDs.
        order: [],
        limits: { rows: COMPANY_CODE_LIMITS.rowsGiven },
    };
}
registerEngineSourceProvider({
    provider: COMPANY_QUERY_PROVIDER,
    sources(definition) {
        if (planning)
            return [];
        const queries = companyQueries(definition);
        if (!queries.ids.length)
            return [];
        const fields = allFields(definition);
        return queries.ids.flatMap((id) => {
            const plan = queries.of(id);
            return plan === undefined || typeof plan === 'string'
                ? []
                : [companyQuerySource(definition, plan, fields)];
        });
    },
});
/** CODE-FLOW-1: the lists a company's own query reads, by their names, for who
 * approves a workflow that reads through it; null: the source is no query. */
export function listsBehindQuery(definition, sourceId) {
    const queries = companyQueries(definition);
    const id = queries.ids.find((one) => companyQuerySourceId(one) === sourceId);
    const plan = id === undefined ? undefined : queries.of(id);
    if (!plan || typeof plan === 'string')
        return null;
    const queryIds = listsTold(plan.rests);
    const types = new Set(rows(definition, 'queries')
        .filter(({ queryId }) => queryIds.includes(String(queryId)))
        .map(({ sourceEntity }) => target(sourceEntity)));
    return [
        ...plan.reads.flatMap(({ source }) => (source ? [source.label] : [])),
        ...rows(definition, 'entities')
            .filter(({ entityId }) => types.has(String(entityId)))
            .map(({ label }) => String(label)),
    ];
}
/** What a workflow reads of engines, named; through a query, with its lists. */
export function readName(definition, sourceId, label) {
    const lists = listsBehindQuery(definition, sourceId);
    return lists
        ? `“${label}”, your own query, and through it ${lists.map((one) => `“${one}”`).join(', ')}`
        : `“${label}”`;
}
