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
import {
  COMPANY_CODE_LIMITS,
  COMPANY_QUERY_SOURCE,
  type GivenValue,
  type LooksUp,
  type LooksUpColumn,
  type LooksUpRead,
} from './company-code.js';
import { sourceTitleFieldId } from './due-again-title.js';
import {
  type EngineColumnDeclaration,
  type EngineSourceDeclaration,
  type EngineSourceProvider,
  type EngineValue,
} from './engine-sources.js';
import type { LogicBlockDefinition, LogicBlockPort } from './logic-block.js';
import { inspectPredicateForExecution } from './predicate-kernel.js';
import { active, rows, target, type Json } from './record-fact.js';

export const COMPANY_QUERY_PROVIDER = 'northstar.company-query';

/** `idleDays` as a part of a canonical ID: `idle_days`. */
const slug = (key: string) =>
  key.replace(/[A-Z]/gu, (letter) => `_${letter.toLowerCase()}`);
export const companyQuerySourceId = (logicBlockId: string) =>
  `${COMPANY_QUERY_SOURCE}${logicBlockId}`;
export const companyQueryColumnId = (logicBlockId: string, key: string) =>
  `company.query:column.${logicBlockId}.${slug(key)}`;
export const companyQueryTitleId = (logicBlockId: string, key: string) =>
  `company.query:title.${logicBlockId}.${slug(key)}`;

export type LookingBlock = LogicBlockDefinition & { readonly looksUp: LooksUp };

/** One column of a read, resolved against the design. */
export interface PlannedLink {
  readonly relationId: string;
  readonly typeId: string;
  /** The list of the linked type: its right says who may see the link. */
  readonly queryId: string;
  readonly titleFieldId: string;
}
export interface PlannedColumn {
  readonly key: string;
  readonly said: 'value' | NonNullable<LooksUpColumn['as']>;
  /** The record itself, a field of it, or a link. */
  readonly of:
    | { readonly kind: 'itself' }
    | { readonly kind: 'field'; readonly fieldId: string }
    | ({ readonly kind: 'link' } & PlannedLink);
}
export interface PlannedRead {
  readonly port: string;
  readonly queryId: string;
  readonly typeId: string;
  /** What a record of the type is called; without one it has no title. */
  readonly titleFieldId: string | undefined;
  readonly columns: readonly PlannedColumn[];
  /** Every link it names, for a column or to narrow. */
  readonly links: readonly PlannedLink[];
  /** Every field of its own that it names, or that says a currency or name. */
  readonly named: readonly string[];
  readonly only: NonNullable<LooksUpRead['only']>;
  readonly most: number;
  readonly onlyOwn: boolean;
}
export interface CompanyQueryPlan {
  readonly block: LookingBlock;
  readonly reads: readonly PlannedRead[];
  readonly rests: {
    readonly queryIds: readonly string[];
    readonly fieldIds: readonly string[];
    /** Lists whose every record counts: whoever is kept to their own is given
     * no answer. All but those of a read that says `onlyOwn`. */
    readonly wholeQueryIds: readonly string[];
  };
  /** The options of every choice its answer gives, by the field. */
  readonly options: ReadonlyMap<string, readonly string[]>;
}

interface Design {
  readonly entities: ReadonlyMap<string, Json>;
  readonly fields: ReadonlyMap<string, Json>;
  readonly relations: ReadonlyMap<string, Json>;
  readonly queries: ReadonlyMap<string, Json>;
  readonly listOf: ReadonlyMap<string, Json>;
  readonly fieldsOf: ReadonlyMap<string, readonly Json[]>;
}
const byId = (definition: unknown, section: string, id: string) =>
  new Map(
    rows(definition, section)
      .filter(active)
      .map((row) => [String(row[id]), row] as const),
  );
/** An ordinary list of a type: what a page of it reads, nothing special. */
const ordinary = (query: Json) =>
  query.tier === 'q0' &&
  query.queryType === 'list' &&
  !query.readModel &&
  (query.filter === undefined ||
    inspectPredicateForExecution(query.filter).outcome === 'accepted');

/** A type's stage is a choice of its stages, though no field declares it. */
const stageField = (machine: Json): Json => ({
  fieldId: derivedStateFieldId(String(machine.machineId)),
  label: String(machine.label ?? 'Stage'),
  entity: machine.entity,
  fieldType: {
    kind: 'enumFieldType',
    options: ((machine.states as Json[] | undefined) ?? []).map(
      ({ stateId, label }) => ({ optionId: stateId, label }),
    ),
  },
});
const allFields = (definition: unknown): ReadonlyMap<string, Json> =>
  new Map([
    ...byId(definition, 'fields', 'fieldId'),
    ...rows(definition, 'stateMachines')
      .filter(active)
      .map(stageField)
      .map((field) => [String(field.fieldId), field] as const),
  ]);

/** A list of every record: a stored design writes "no filter" as true. */
const unfiltered = ({ filter }: Json) =>
  filter === undefined ||
  ((filter as Json).kind === 'booleanPredicate' &&
    (filter as Json).value === true);

function design(definition: unknown): Design {
  const fields = allFields(definition);
  const queries = byId(definition, 'queries', 'queryId');
  const fieldsOf = new Map<string, Json[]>();
  for (const field of fields.values()) {
    const typeId = target(field.entity);
    const known = fieldsOf.get(typeId);
    if (known) known.push(field);
    else fieldsOf.set(typeId, [field]);
  }
  const listOf = new Map<string, Json>();
  for (const query of queries.values()) {
    const typeId = target(query.sourceEntity);
    if (ordinary(query) && unfiltered(query) && !listOf.has(typeId))
      listOf.set(typeId, query);
  }
  return {
    entities: byId(definition, 'entities', 'entityId'),
    fields,
    relations: byId(definition, 'relations', 'relationId'),
    queries,
    listOf,
    fieldsOf,
  };
}

const kindOf = (field: Json) =>
  String((field.fieldType as Json | undefined)?.kind);
/** Which input a field may fill, as it is stored. */
const FILLS: Readonly<Record<string, readonly LogicBlockPort['type'][]>> = {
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

const amountOf = (types: Design, field: Json) =>
  (
    (types.entities.get(target(field.entity))?.reportSource as Json | undefined)
      ?.amounts as Json[] | undefined
  )?.find(({ fieldId }) => fieldId === field.fieldId);

/** The read against the design, or why it cannot stand, in words. */
function planRead(
  types: Design,
  block: LookingBlock,
  read: LooksUpRead,
): { readonly plan: PlannedRead; readonly rests: Set<string>[] } | string {
  const { port, from } = read;
  if (from.kind !== 'records') return `${port} is read from no list`;
  const query = types.queries.get(from.queryId);
  if (!query || !ordinary(query))
    return `${port} reads a list that is not there`;
  const typeId = target(query.sourceEntity);
  const label = String(types.entities.get(typeId)?.label ?? typeId);
  const selected = new Set(selectedFieldIds(query));
  const declared = block.inputs.find(({ key }) => key === port);
  const ports = declared?.type === 'rows' ? declared.columns : [];
  const queries = new Set([from.queryId]);
  const fields = new Set<string>();
  const own = new Set<string>();
  const links = new Map<string, PlannedLink>();
  const link = (relationId: string) => {
    const relation = types.relations.get(relationId);
    if (
      !relation ||
      target(relation.sourceEntity) !== typeId ||
      !['manyToOne', 'oneToOne'].includes(String(relation.cardinality))
    )
      return null;
    const to = target(relation.targetEntity);
    const list = types.listOf.get(to);
    const titleFieldId = sourceTitleFieldId(types.fieldsOf.get(to) ?? [], to);
    if (
      !list ||
      !titleFieldId ||
      !selectedFieldIds(list).includes(titleFieldId)
    )
      return null;
    return {
      kind: 'link' as const,
      relationId,
      typeId: to,
      queryId: String(list.queryId),
      titleFieldId,
    };
  };
  const titleFieldId = sourceTitleFieldId(
    types.fieldsOf.get(typeId) ?? [],
    typeId,
  );
  const title =
    titleFieldId && selected.has(titleFieldId) ? titleFieldId : undefined;
  const columns: PlannedColumn[] = [];
  for (const column of read.columns) {
    const { key } = column;
    const type = ports.find((one) => one.key === key)!.type;
    const said = column.as ?? 'value';
    if ('itself' in column) {
      if (said === 'title' && !title) return `a ${label} has no name to read`;
      columns.push({ key, said, of: { kind: 'itself' } });
      continue;
    }
    const field = types.fields.get(column.of);
    if (field && target(field.entity) === typeId && selected.has(column.of)) {
      const kind = kindOf(field);
      const name = String(field.label);
      const fits =
        said === 'value'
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
      if (!fits) return `${key} cannot be read from “${name}” that way`;
      const places = (field.fieldType as Json).scale;
      if (
        type === 'integer' &&
        typeof places === 'number' &&
        (column.decimals ?? 0) < places
      )
        return `${key} reads “${name}”, which has ${String(places)} decimal places; say so, or a value could not be read whole`;
      fields.add(column.of);
      own.add(column.of);
      columns.push({ key, said, of: { kind: 'field', fieldId: column.of } });
      // The currency an amount stands in rests on the field that says it.
      const currency = amountOf(types, field)?.currency as Json | undefined;
      if (currency?.kind === 'stored') {
        if (
          currency.via !== undefined ||
          !selected.has(String(currency.fieldId))
        )
          return `${key} reads “${name}”, whose currency this list does not show`;
        fields.add(String(currency.fieldId));
        own.add(String(currency.fieldId));
        if (
          said === 'value' &&
          !read.columns.some(
            (one) =>
              'of' in one && one.of === column.of && one.as === 'currency',
          )
        )
          return `${key} reads “${name}”, whose currency can differ from record to record; read its currency beside it`;
      }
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
      const options = (field.fieldType as Json).options as Json[] | undefined;
      if (kindOf(field) !== 'enumFieldType')
        return `${port} can be narrowed by a choice or a link, not by “${String(field.label)}”`;
      if (
        'value' in one &&
        !options?.some(({ optionId }) => optionId === one.value)
      )
        return `“${String(field.label)}” has no such choice`;
      fields.add(one.of);
      own.add(one.of);
      continue;
    }
    const to = link(one.of);
    if (!to) return `${port} is narrowed by what “${label}” does not show`;
    if ('value' in one)
      return `${port} is narrowed by a record; a record is always asked for`;
    const ask = block.looksUp.asks?.find((a) => a.port === one.ask);
    if (ask?.recordOf !== to.typeId)
      return `${one.ask} does not ask for the kind of record ${port} links to`;
    if (narrowed) return `${port} is narrowed by one link at most`;
    narrowed = true;
    queries.add(to.queryId);
    fields.add(to.relationId).add(to.titleFieldId);
    links.set(to.relationId, to);
  }
  if (title) {
    fields.add(title);
    own.add(title);
  }
  return {
    plan: {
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
    },
    rests: [queries, fields],
  };
}

function planOf(types: Design, block: LookingBlock): CompanyQueryPlan | string {
  const reads: PlannedRead[] = [];
  const queries = new Set<string>();
  const fields = new Set<string>();
  for (const read of block.looksUp.reads) {
    const planned = planRead(types, block, read);
    if (typeof planned === 'string') return planned;
    reads.push(planned.plan);
    planned.rests[0]!.forEach((id) => queries.add(id));
    planned.rests[1]!.forEach((id) => fields.add(id));
  }
  // A handle can only be one that was handed in.
  const handed = new Set(
    reads.flatMap(({ typeId, columns }) =>
      columns.flatMap(({ said, of }) =>
        said !== 'value' || of.kind === 'field'
          ? []
          : [of.kind === 'link' ? of.typeId : typeId],
      ),
    ),
  );
  for (const { key, value } of block.looksUp.gives.columns) {
    if (value.kind === 'record' && !handed.has(value.typeId))
      return `${key} is a record of a kind that nothing hands in`;
    if (
      value.kind === 'choice' &&
      kindOf(types.fields.get(value.fieldId) ?? {}) !== 'enumFieldType'
    )
      return `${key} is a choice of a field that is not there`;
  }
  for (const { port, recordOf } of block.looksUp.asks ?? [])
    if (recordOf !== undefined && !types.listOf.has(recordOf))
      return `${port} asks for a record of a kind that is not there`;
  return {
    block,
    reads,
    rests: {
      queryIds: [...queries].sort(),
      fieldIds: [...fields].sort(),
      wholeQueryIds: [
        ...new Set(
          reads
            .filter(({ onlyOwn }) => !onlyOwn)
            .flatMap(({ queryId, links }) => [
              queryId,
              ...links.map((link) => link.queryId),
            ]),
        ),
      ].sort(),
    },
    options: new Map(
      block.looksUp.gives.columns.flatMap(({ value }) =>
        value.kind === 'choice'
          ? [
              [
                value.fieldId,
                (
                  ((types.fields.get(value.fieldId)?.fieldType as Json)
                    .options as Json[] | undefined) ?? []
                ).map(({ optionId }) => String(optionId)),
              ] as const,
            ]
          : [],
      ),
    ),
  };
}

/** All queries of ONE design, from one walk of it. */
export interface CompanyQueries {
  /** The plan, why it is idle in words, or undefined: no such query. */
  readonly of: (logicBlockId: string) => CompanyQueryPlan | string | undefined;
  readonly ids: readonly string[];
}
const isLooking = (block: LogicBlockDefinition): block is LookingBlock =>
  block.looksUp !== undefined;
export function companyQueries(definition: unknown): CompanyQueries {
  const blocks = (
    rows(definition, 'logicBlocks') as unknown as LogicBlockDefinition[]
  ).filter(isLooking);
  // A design without a query is not walked at all.
  const types = blocks.length ? design(definition) : null;
  const plans = new Map(
    blocks.map((block) => [block.logicBlockId, planOf(types!, block)] as const),
  );
  return { of: (id) => plans.get(id), ids: [...plans.keys()] };
}

/** A list a query can read, as the assistant is told of it: names, kinds and
 * choices of the design, and no value of any record. */
export interface CompanyQueryOffer {
  readonly list: string;
  readonly type: string;
  readonly label: string;
  readonly fields: readonly {
    readonly of: string;
    readonly label: string;
    /** The input it fills. */
    readonly fills: LogicBlockPort['type'];
    readonly decimals?: number;
    /** An amount: always this currency, or read its own beside it. */
    readonly currency?: string;
    readonly choices?: readonly {
      readonly value: string;
      readonly label: string;
    }[];
  }[];
  readonly links: readonly {
    readonly of: string;
    readonly label: string;
    readonly to: string;
  }[];
}
export function companyQueryOffers(
  definition: unknown,
  /** A link's name stands on the pages that show it. */
  linkLabel: (relationId: string) => string,
): readonly CompanyQueryOffer[] {
  const types = design(definition);
  const linksOf = new Map<string, Json[]>();
  for (const relation of types.relations.values()) {
    const typeId = target(relation.sourceEntity);
    linksOf.set(typeId, [...(linksOf.get(typeId) ?? []), relation]);
  }
  return [...types.listOf].flatMap(([typeId, list]) => {
    const entity = types.entities.get(typeId);
    if (!entity) return [];
    const fields = selectedFieldIds(list).flatMap((fieldId) => {
      const field = types.fields.get(fieldId);
      const fills = field && FILLS[kindOf(field)]?.[0];
      if (!field || !fills) return [];
      const type = field.fieldType as Json;
      const currency = amountOf(types, field)?.currency as Json | undefined;
      return [
        {
          of: fieldId,
          label: String(field.label),
          fills,
          ...(typeof type.scale === 'number' && { decimals: type.scale }),
          ...(currency && {
            currency:
              currency.kind === 'fixed'
                ? String(currency.currencyCode)
                : 'read it beside the amount with as "currency"',
          }),
          ...(type.options !== undefined && {
            choices: (type.options as Json[]).map(({ optionId, label }) => ({
              value: String(optionId),
              label: String(label),
            })),
          }),
        },
      ];
    });
    return fields.length
      ? [
          {
            list: String(list.queryId),
            type: typeId,
            label: String(entity.label),
            fields,
            links: (linksOf.get(typeId) ?? []).flatMap((relation) =>
              types.listOf.has(target(relation.targetEntity))
                ? [
                    {
                      of: String(relation.relationId),
                      label: linkLabel(String(relation.relationId)),
                      to: target(relation.targetEntity),
                    },
                  ]
                : [],
            ),
          },
        ]
      : [];
  });
}

/** What a list, link, choice or stage that a query names is called. */
export function companyQueryLabel(
  definition: unknown,
  id: string,
  linkLabel?: (relationId: string) => string,
): string | undefined {
  const found = (section: string, key: string, one = id) =>
    rows(definition, section).find((row) => row[key] === one);
  const list = found('queries', 'queryId');
  const label =
    (list
      ? found('entities', 'entityId', target(list.sourceEntity))
      : undefined
    )?.label ??
    (found('relations', 'relationId') ? linkLabel?.(id) : undefined) ??
    [...allFields(definition).values()]
      .flatMap((field) =>
        field.fieldId === id
          ? [field]
          : (((field.fieldType as Json).options as Json[] | undefined) ?? []),
      )
      .find((one) => one.fieldId === id || one.optionId === id)?.label;
  return typeof label === 'string' ? label : undefined;
}
/** One query that does not stand in the design yet, against it: what a form
 * shows real rows of before anything is drafted. */
export const plannedCompanyQuery = (
  definition: unknown,
  block: LogicBlockDefinition,
): CompanyQueryPlan | string =>
  isLooking(block)
    ? planOf(design(definition), block)
    : 'it does not say what it looks up';

/** Why this block cannot be a query of this design, or null. */
export function companyQueryProblem(
  definition: unknown,
  block: LogicBlockDefinition,
): string | null {
  if (!isLooking(block)) return null;
  const plan = planOf(design(definition), block);
  return typeof plan === 'string' ? plan : null;
}

function valueOf(
  types: ReadonlyMap<string, Json>,
  columnId: (key: string) => string,
  value: GivenValue,
): EngineValue {
  switch (value.kind) {
    case 'moment':
      return { kind: 'instant' };
    case 'choice':
      return {
        kind: 'choice',
        options: (
          ((types.get(value.fieldId)?.fieldType as Json | undefined)
            ?.options as Json[] | undefined) ?? []
        ).map(({ optionId, label }) => ({
          optionId: String(optionId),
          label: String(label),
        })),
      };
    case 'quantity':
      return {
        kind: 'quantity',
        unit:
          typeof value.unit === 'string'
            ? value.unit
            : { columnId: columnId(value.unit.column) },
      };
    case 'money':
      return {
        kind: 'money',
        currency:
          typeof value.currency === 'string'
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
export function companyQuerySource(
  definition: unknown,
  { block, rests }: CompanyQueryPlan,
  fields: ReadonlyMap<string, Json> = allFields(definition),
): EngineSourceDeclaration {
  const { logicBlockId, label, outputs, looksUp } = block;
  const { gives } = looksUp;
  const columnId = (key: string) => companyQueryColumnId(logicBlockId, key);
  const [output] = outputs;
  const declared = output?.type === 'rows' ? output.columns : [];
  const columns = gives.columns.flatMap(
    ({ key, value }): EngineColumnDeclaration[] => {
      const port = declared.find((one) => one.key === key)!;
      const shown = valueOf(fields, columnId, value);
      const own = {
        columnId: columnId(key),
        label: port.label,
        value: shown,
        ...(port.optional && { empty: true as const }),
        ...(['money', 'quantity', 'count'].includes(value.kind) && {
          adds: true as const,
        }),
      };
      if (shown.kind !== 'record') return [own];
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
    },
  );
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
    // The rows stand as the program gave them.
    order: [],
    limits: { rows: COMPANY_CODE_LIMITS.rowsGiven },
  };
}

/**
 * The declaring half. It is registered together with the reading half, so that
 * no list or report can choose a query that nothing could answer yet.
 */
export const companyQueryProvider: EngineSourceProvider = {
  provider: COMPANY_QUERY_PROVIDER,
  sources(definition) {
    const queries = companyQueries(definition);
    if (!queries.ids.length) return [];
    const fields = allFields(definition);
    return queries.ids.flatMap((id) => {
      const plan = queries.of(id);
      return plan === undefined || typeof plan === 'string'
        ? []
        : [companyQuerySource(definition, plan, fields)];
    });
  },
};
