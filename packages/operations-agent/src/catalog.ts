/**
 * Bounded, model-facing views of the pinned release's compiled catalogs.
 *
 * Everything here is read from the request-pinned runtime view: the agent
 * discovery projection (ids and list presets), the operation catalog (each
 * operation's confirmation, effect, precondition, read-back and input
 * contract) and the query catalog. The complete registry stays server-side;
 * these functions return compact summaries and, for selected ids only, one
 * compact contract.
 */
import { boxesAway } from '../../runtime/src/part-reads.js';
import {
  isOpenItemIssue,
  isOpenItemTargetIssue,
} from '../../canonical-model/src/open-item.js';
import { openItemListOf } from '../../canonical-model/src/open-item-lists.js';
import type { BoundCondition } from '../../canonical-model/src/condition.js';
import type {
  ImmutableJsonValue,
  RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  parseCalculatedDisplayProjection,
  type CalculatedDisplayProjectionEntry,
} from '../../canonical-model/src/calculated-display-projection.js';
import { parseFormulaValidationBindings } from '../../canonical-model/src/formula-validation-projection.js';
import {
  parseReversibilityDeclaration,
  type OperationReversibility,
} from '../../canonical-model/src/reversibility.js';
import type { FormulaValidationRule } from '../../canonical-model/src/formula-validation-schema.js';
import { readsOfPostingStep } from '../../canonical-model/src/posted-amounts.js';
import { stockBesideMove } from '../../canonical-model/src/stock-beside-move.js';
import { mustFillOf } from '../../canonical-model/src/move-condition.js';
import {
  askedLinksOf,
  letsGoOfOthers,
  parsePinnedOperationCatalog,
  type RegisteredOperationDefinition,
} from '../../runtime/src/semantic-operation-gateway.js';
import type { SurfaceList } from '../../canonical-model/src/index.js';
import { returnedUnitBooking } from '../../canonical-model/src/opened-record.js';
import { askedWhenBooked } from '../../canonical-model/src/booking-making.js';
import { BOOKING_AVAILABILITY_CAPABILITY } from '../../canonical-model/src/booking.js';

export interface QueryCatalogEntry {
  readonly queryId: string;
  readonly queryType: string;
  readonly sourceEntityId: string;
  readonly lifecycle: string;
  readonly maximumResultCount?: number;
  readonly parameters?: readonly {
    readonly parameterId: string;
    readonly parameterType: { readonly kind: string };
  }[];
  readonly legalEntityScope?: {
    readonly operand: { readonly parameterId: string };
  };
  readonly resolveMatchKeys?: readonly {
    readonly fieldId: string;
    readonly authority: string;
  }[];
  readonly selections: readonly { readonly fieldId: string }[];
  /** Present on a Q2 read model; only these are read here. */
  readonly readModel?: {
    readonly capability: { readonly targetId: string };
    readonly queries?: { readonly inquiryOwner?: unknown };
    readonly resultFields?: Readonly<Record<string, string>>;
  };
}

/** A get whose answer is booking availability (BOOKING-2) takes a window. */
export function isAvailabilityQuery(query: QueryCatalogEntry): boolean {
  return (
    query.queryType === 'get' &&
    query.readModel?.capability.targetId === BOOKING_AVAILABILITY_CAPABILITY
  );
}

export interface ListPreset {
  readonly queryId: string;
  readonly surfaceId?: string;
  readonly views?: readonly {
    readonly viewId: string;
    readonly label: string;
    readonly fieldFilters: readonly { fieldId: string; value: string }[];
    readonly columns?: readonly string[];
    readonly open?: true;
    readonly before?: {
      readonly anchor: 'startOfTodayUtc';
      readonly fieldId: string;
    };
    readonly band?: {
      readonly figureId: string;
      readonly values: readonly string[];
    };
    readonly supply?: 'covered' | 'short';
    readonly sort?: readonly {
      readonly fieldId: string;
      readonly direction: 'ascending' | 'descending';
    }[];
  }[];
  /** SMART-LIST-1: an engine gives the rows of this list; the query under it
   * only says in which company. It is never listed as that query's records. */
  readonly source?: string;
  /** How far back its rows go, as the list says it. */
  readonly sourceDays?: number;
  /** Views that go by values, or by such rows: for a Today figure alone. */
  readonly compared?: readonly {
    readonly viewId: string;
    readonly label: string;
    readonly fieldFilters: readonly { fieldId: string; value: string }[];
    readonly conditions?: BoundCondition;
  }[];
  readonly referenceLabels?: readonly {
    readonly fieldId: string;
    readonly queryId: string;
    readonly referenceId: string;
    readonly sourceFieldId: string;
  }[];
  readonly progress?: ImmutableJsonValue;
  readonly figures?: ImmutableJsonValue;
  readonly searchChildren?: ImmutableJsonValue;
  readonly filters?: readonly {
    readonly filterId: string;
    readonly fieldId: string;
    readonly label: string;
    readonly values?: readonly string[];
  }[];
}

export interface MetricCard {
  readonly metricId: string;
  readonly surface: string;
  readonly label: string;
  readonly queryId: string;
  readonly view?: string;
  readonly sumField?: string;
}

interface AgentDiscoveryPayload {
  readonly confirmationRequiredFor?: readonly string[];
  readonly operations: readonly { operationId: string }[];
  readonly queries: readonly { queryId: string; fieldIds: readonly string[] }[];
  readonly listPresets?: readonly ListPreset[];
  readonly metricCards?: readonly MetricCard[];
  readonly toolIds: readonly string[];
}

export interface PinnedCatalog {
  readonly confirmationRequiredFor: ReadonlySet<string>;
  /**
   * The release's reversibility declaration per operation (AI-UNDO-1). An
   * operation missing here, or a release that carries none, is the worst case
   * (`none, outward`) to every reader.
   */
  readonly reversibility: ReadonlyMap<string, OperationReversibility>;
  readonly operations: readonly RegisteredOperationDefinition[];
  readonly queries: readonly QueryCatalogEntry[];
  readonly presets: readonly ListPreset[];
  readonly metricCards?: readonly MetricCard[];
  readonly calculatedDisplays?: readonly CalculatedDisplayProjectionEntry[];
  readonly validationRules?: readonly FormulaValidationRule[];
  operation(operationId: string): RegisteredOperationDefinition | undefined;
  query(queryId: string): QueryCatalogEntry | undefined;
  preset(queryId: string): ListPreset | undefined;
  relationLabels(queryId: string): readonly {
    readonly fieldId: string;
    readonly queryId: string;
    readonly relationId: string;
  }[];
  /** The other links it shows by name, each held by its ID in a field. */
  referenceLabels(queryId: string): NonNullable<ListPreset['referenceLabels']>;
  /** CURRENCY-1: a posting rule books on this step. */
  postsByRule(operation: RegisteredOperationDefinition): boolean;
  /** The entity an operation acts on, read from its declared read-back. */
  operationEntity(operation: RegisteredOperationDefinition): string;
}

interface LinkColumn {
  readonly columnId: string;
  readonly field: string;
  readonly relation?: unknown;
  readonly reference?: {
    readonly query: { readonly targetId: string };
    readonly labelField: { readonly targetId: string };
  };
}

const catalogs = new WeakMap<object, PinnedCatalog>();

/** One parsed catalog per pinned release content, cached by payload identity. */
export function pinnedCatalog(view: RequestRuntimeView): PinnedCatalog {
  const away = boxesNotHere(view);
  // What one company does not have is left out for its own requests alone.
  const key = away.size ? view : view.projections;
  const cached = catalogs.get(key);
  if (cached) return cached;
  const catalog = catalogOf(view, away);
  catalogs.set(key, catalog);
  return catalog;
}

const talks = new WeakMap<object, string>();
/** PARTS-2: the one company an assistant works in for this request. */
export const talksIn = (view: RequestRuntimeView, company: string): void =>
  void talks.set(view, company);
const NONE: ReadonlySet<string> = new Set();
/** The boxes that company does not have: the assistant is not told of them. */
export function boxesNotHere(view: RequestRuntimeView): ReadonlySet<string> {
  const company = talks.get(view);
  return company === undefined ? NONE : boxesAway(view, [company]);
}
/** A declaration without what it says of these boxes, however deep. */
export function withoutBoxes<T>(value: T, away: ReadonlySet<string>): T {
  if (!away.size) return value;
  const gone = (one: unknown): boolean =>
    typeof one === 'string'
      ? away.has(one)
      : isRecord(one) &&
        [one.fieldId, one.relationId, one.field].some(
          (id) => typeof id === 'string' && away.has(id),
        );
  const left = (one: unknown): unknown =>
    Array.isArray(one)
      ? one.filter((each) => !gone(each)).map(left)
      : isRecord(one)
        ? Object.fromEntries(
            Object.entries(one).flatMap(([key, each]) =>
              away.has(key) ? [] : [[key, left(each)]],
            ),
          )
        : one;
  return left(value) as T;
}

function catalogOf(
  view: RequestRuntimeView,
  away: ReadonlySet<string>,
): PinnedCatalog {
  const agent = withoutBoxes(
    view.projections.agent.payload as unknown as AgentDiscoveryPayload,
    away,
  );
  const discovered = new Set(
    agent.operations.map((entry) => entry.operationId),
  );
  const discoveredQueries = new Set(
    agent.queries.map((entry) => entry.queryId),
  );
  const allOperations = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).filter(
    (operation) =>
      operation.lifecycle === 'active' &&
      // MOVE-IN-BOOKS-1: a link of a saved record is changed on its own page,
      // which says what rests on it before the yes; a plan card cannot
      // (LINK-SET-LATER, B3).
      operation.effect.kind !== 'setRelationEffect' &&
      // MARK-SENT-1: known to the assistant exactly when its Issue is.
      discovered.has(
        'documentSend' in operation && operation.documentSend
          ? operation.documentSend.issueOperationId
          : // MONEY-ASKS-1: and "Bill it again" exactly when its Void is.
            'billAgain' in operation && operation.billAgain
            ? operation.billAgain.voidOperationId
            : operation.operationId,
      ),
  );
  const operations = withoutBoxes(allOperations, away);
  const allQueries = (
    (
      view.projections.query.payload as unknown as {
        queries: readonly QueryCatalogEntry[];
      }
    ).queries ?? []
  ).filter(
    (query) =>
      query.lifecycle === 'active' && discoveredQueries.has(query.queryId),
  );
  const queries = withoutBoxes(allQueries, away);
  const operationById = new Map(operations.map((op) => [op.operationId, op]));
  const queryById = new Map(queries.map((query) => [query.queryId, query]));
  const presetById = new Map(
    (agent.listPresets ?? []).flatMap((preset) =>
      preset.source === undefined ? [[preset.queryId, preset] as const] : [],
    ),
  );
  // Older releases have no field declarations. Require confirmation for their setup records.
  const surfaces = withoutBoxes(
    (
      view.projections.surface.payload as unknown as {
        surfaces?: readonly {
          workspace?: { membership?: string };
          dataSourceQueryId?: string;
          surfaceId?: string;
          list?: Pick<SurfaceList, 'columns'>;
          composition?: {
            readonly children?: readonly {
              readonly query: { readonly targetId: string };
              readonly columns: readonly LinkColumn[];
            }[];
          };
        }[];
      }
    ).surfaces ?? [],
    away,
  );
  const confirmationRequiredFor = new Set(
    agent.confirmationRequiredFor ??
      surfaces.flatMap((s) => {
        const entity =
          s.workspace?.membership === 'setup' &&
          queryById.get(s.dataSourceQueryId ?? '')?.sourceEntityId;
        return entity ? [entity] : [];
      }),
  );
  const formulaPayload = view.projections.formulaRule?.payload;
  const declaration = parseReversibilityDeclaration(
    (agent as { reversibility?: unknown }).reversibility,
  );
  /** The columns a person sees: of the list, or of the lines on a record. */
  const columnsOf = (id: string): readonly LinkColumn[] => {
    const surfaceId = presetById.get(id)?.surfaceId;
    if (surfaceId)
      return (surfaces.find((one) => one.surfaceId === surfaceId)?.list
        ?.columns ?? []) as readonly LinkColumn[];
    for (const { composition } of surfaces)
      for (const child of composition?.children ?? [])
        if (child.query.targetId === id) return child.columns;
    return [];
  };
  const listed = (id: string) => queryById.get(id)?.queryType === 'list';
  const catalog: PinnedCatalog = {
    reversibility: new Map(
      (declaration?.operations ?? []).map((entry) => [
        entry.operationId,
        entry,
      ]),
    ),
    ...(isRecord(formulaPayload) &&
    Object.hasOwn(formulaPayload, 'calculatedFields')
      ? { calculatedDisplays: parseCalculatedDisplayProjection(formulaPayload) }
      : {}),
    confirmationRequiredFor,
    operations,
    queries,
    presets: agent.listPresets ?? [],
    ...(agent.metricCards ? { metricCards: agent.metricCards } : {}),
    ...(view.projections.formulaRule
      ? {
          validationRules: parseFormulaValidationBindings(
            view.projections.formulaRule.payload,
          ).map(({ rule }) => rule),
        }
      : {}),
    operation: (id) =>
      operationById.get(id) ??
      operationById.get(matchId(id, operationById.keys()) ?? ''),
    query: (id) =>
      queryById.get(id) ?? queryById.get(matchId(id, queryById.keys()) ?? ''),
    preset: (id) => presetById.get(id),
    relationLabels: (id) =>
      columnsOf(id).flatMap(({ field, reference, relation }) =>
        reference &&
        (relation || (!presetById.has(id) && listed(reference.query.targetId)))
          ? [
              {
                fieldId: reference.labelField.targetId,
                queryId: reference.query.targetId,
                relationId: field,
              },
            ]
          : [],
      ),
    referenceLabels: (id) => {
      const preset = presetById.get(id);
      if (preset) return preset.referenceLabels ?? [];
      return columnsOf(id).flatMap(({ columnId, field, reference }) => {
        if (!reference || listed(reference.query.targetId)) return [];
        // Its page reads each name by itself; a list joins it from the list
        // that shows every record of that type.
        const { labelField, query } = reference;
        const from = queries.find(
          (one) =>
            one.queryType === 'list' &&
            one.sourceEntityId ===
              queryById.get(query.targetId)?.sourceEntityId &&
            !one.legalEntityScope &&
            !one.readModel &&
            one.selections.some(
              ({ fieldId }) => fieldId === labelField.targetId,
            ),
        );
        return from
          ? [
              {
                fieldId: labelField.targetId,
                queryId: from.queryId,
                referenceId: columnId,
                sourceFieldId: field,
              },
            ]
          : [];
      });
    },
    postsByRule: ({ effect }) =>
      effect.kind === 'transitionStateEffect' &&
      readsOfPostingStep(
        view.projections.query.payload,
        effect.entity.targetId,
        effect.transition.targetId,
      ) !== null,
    operationEntity: (operation) =>
      'entity' in operation.effect
        ? operation.effect.entity.targetId
        : (queryById.get(operation.readBackQueryId)?.sourceEntityId ?? ''),
  };
  return catalog;
}

export function effectKind(operation: RegisteredOperationDefinition): string {
  const effect = (operation as unknown as { effect?: { kind?: string } })
    .effect;
  return effect?.kind ?? 'unknown';
}

/** Does the owner want a person warned of something before this move? */
export const warnsBeforeMove = (
  catalog: readonly RegisteredOperationDefinition[],
  operation: RegisteredOperationDefinition,
): boolean =>
  letsGoOfOthers(catalog, operation) ||
  // SELL-HOME-1: which slip its stock still needs.
  stockBesideMove(catalog, operation.effect) !== null ||
  (operation.effect.kind === 'transitionStateEffect' &&
    operation.effect.conditions?.some(
      (c) =>
        c.otherwise === 'warn' ||
        // SELL-HOME-1: who has it is said before the yes, a refusal too.
        (c.kind === 'notBooked' && c.nobodyHas === true) ||
        // OUTSIDE-1-A4: and words that only a person on the page agrees to.
        c.kind === 'wordsAgreed',
    ) === true);

/** Plain words for what an operation does, from its compiled effect. */
export function describeEffect(
  operation: RegisteredOperationDefinition,
  entity: string,
): string {
  const effect = (operation as unknown as { effect?: Record<string, unknown> })
    .effect;
  const name = localName(entity);
  if ('documentSend' in operation && operation.documentSend)
    return operation.documentSend.action === 'sent'
      ? `records that a person has already sent one issued ${name} (it sends nothing and posts nothing)`
      : `takes back the record that one ${name} was sent (it sends nothing and posts nothing)`;
  if ('lineFill' in operation && operation.lineFill)
    return `adds the reviewed template lines to one ${name} record`;
  switch (effect?.kind) {
    case 'createRecordEffect':
      return `creates one ${name} record (a draft unless its state says otherwise)`;
    case 'updateRecordEffect':
      return `changes fields of one ${name} record`;
    case 'archiveRecordEffect':
      return `archives one ${name} record (hidden from lists; never deleted)`;
    case 'restoreRecordEffect':
      return `restores one archived ${name} record`;
    case 'transitionStateEffect':
      return `moves one ${name} from ${localName(String(effect.fromStateId))} to ${localName(String(effect.toStateId))}`;
    case 'registeredCapabilityEffect': {
      const capability = isRecord(effect.capability)
        ? String(effect.capability.targetId)
        : 'a registered capability';
      return `runs ${capability} on one ${name}; it may post stock, money or document state, and it re-checks availability and state itself`;
    }
    default:
      return `acts on one ${name}`;
  }
}

/** Search text for an id: its local words, plus the declared label. */
export function searchableText(id: string, label?: string): string {
  return `${localName(id).replaceAll('_', ' ')} ${label ?? ''}`.toLowerCase();
}

export function localName(id: string): string {
  const afterColon = id.includes(':') ? id.slice(id.indexOf(':') + 1) : id;
  const dot = afterColon.indexOf('.');
  return dot >= 0 ? afterColon.slice(dot + 1) : afterColon;
}

/** The compact, model-facing contract of one operation. */
export function operationContract(
  catalog: PinnedCatalog,
  operation: RegisteredOperationDefinition,
): Record<string, ImmutableJsonValue> {
  const entity = catalog.operationEntity(operation);
  const input = operation.inputContract;
  const argumentKeys = input?.closedArgumentKeys ?? [];
  const booking = 'booking' in operation ? operation.booking : null;
  const assigned = new Set(
    (
      input as { assignedFields?: readonly { fieldId: string }[] } | undefined
    )?.assignedFields?.map((field) => field.fieldId) ?? [],
  );
  const fields = (input?.fields ?? [])
    .filter((field) => field.writable && !assigned.has(field.fieldId))
    .map((field) => compactField(field));
  const relations = (input?.relationInputs ?? []).map((relation) => ({
    relationId: relation.relationId,
    required: relation.required,
    target: relation.targetEntityId ?? null,
    findWith: relation.targetEntityId
      ? findQueryFor(catalog, relation.targetEntityId)
      : null,
  }));
  const usesPatch = argumentKeys.includes('patch');
  const validationRules = catalog.validationRules
    ?.filter((rule) => rule.boundOperationIds.includes(operation.operationId))
    .map((rule) => ({
      ruleId: rule.ruleId,
      predicate: rule.predicate as unknown as ImmutableJsonValue,
      fieldIds: rule.fieldAnchors,
      message: rule.message,
      existingRecords: rule.existingRecords,
    }));
  return {
    operationId: operation.operationId,
    ...(operation.label ? { label: operation.label } : {}),
    entity,
    effect: describeEffect(operation, entity),
    confirmation:
      operation.confirmation === 'humanRequired'
        ? 'the person must approve it (every plan is shown for approval anyway)'
        : 'none beyond plan approval',
    precondition: describePredicate(operation.precondition),
    ...(validationRules?.length ? { validationRules } : {}),
    readBackQueryId: operation.readBackQueryId,
    target: argumentKeys.includes('expectedRevision')
      ? operation.effect.kind === 'restoreRecordEffect'
        ? 'required: the recordId of an archived record; the list query of its type shows those too with arguments {"archived": true}'
        : 'required: the recordId of an existing record (or {"fromStep": n})'
      : 'none: the host mints the new recordId',
    ...(fields.length > 0
      ? { [usesPatch ? 'patchFields' : 'valueFields']: fields }
      : {}),
    ...(relations.length > 0 ? { relations } : {}),
    ...(booking?.bindingVersion === 'booking.exactSet/v1'
      ? {
          bookingSet: {
            operation: booking.operation,
            owner: booking.ownerEntity,
            setRevision: booking.setRevision,
            positions: booking.slots.map((slotId, i) => ({
              slotId,
              operationId: booking.memberOperations[i]!,
            })),
          },
        }
      : {}),
    ...(argumentKeys.includes('arguments') ||
    askedLinksOf(operation.effect).length
      ? {
          arguments: returnedUnitBooking(operation)
            ? 'none: the host reads which unit is out on the record'
            : askedWhenBooked(booking)
              ? askedWhenBooked(booking)!
              : 'documentSend' in operation && operation.documentSend
                ? operation.documentSend.action === 'sent'
                  ? 'required: {"sentOn": "YYYY-MM-DD", "way": "email" | "post" | "byHand" | "other", "sentTo": "to whom, in words"}; ask the person for what they did not say'
                  : 'required: {"reason": "why it was not sent after all"}; the host adds which recorded send is taken back and shows it to the person'
                : openItemArguments(operation),
        }
      : {}),
    ...(assigned.size > 0 ? { assignedByServer: [...assigned] } : {}),
    hostSupplies:
      'recordId for creates, the company (legalEntityId), expectedRevision, the idempotency key and any confirmation grant',
  };
}

/** BOOKS-HANDS-1: what the arguments are, by the kind of act the operation is. */
function openItemArguments(operation: RegisteredOperationDefinition): string {
  // CHANGE-ACT: what a move asks for, and what of it has to be filled in.
  if (operation.effect.kind === 'transitionStateEffect') {
    const must = mustFillOf(operation.effect);
    const links = askedLinksOf(operation.effect);
    const named = (operation.inputContract?.fields ?? [])
      .filter(({ fieldId }) => must.has(fieldId))
      .map(({ fieldId }) => fieldId.split('.').at(-1));
    return [
      'the fields listed here, by their names',
      ...(named.length
        ? [
            `unless the record has it already, ${named.join(', ')} ${named.length > 1 ? 'have' : 'has'} to be filled in: ask the person for what they did not say, never make it up`,
          ]
        : []),
      ...links
        .filter(({ otherwise }) => otherwise === 'refuse')
        .map(
          ({ fieldLabel }) =>
            `“${fieldLabel}” has to be filled in too: a person does that on the page of the record, not you`,
        ),
    ].join('; ');
  }
  const binding = 'openItem' in operation ? operation.openItem : undefined;
  const list = openItemListOf(binding);
  if (list) return `required: ${list.shape}; each record looked up first`;
  if (binding && (isOpenItemIssue(binding) || isOpenItemTargetIssue(binding)))
    return `${
      isOpenItemTargetIssue(binding)
        ? 'required: {"source": "<record id of the credit it uses>"}, and '
        : 'none, or '
    }{"account": "<number or name>"} where money goes through one of several cash or bank accounts; the one the person said, or that a record says. If you propose one yourself, they see it on a card and nothing is booked before their yes. Amounts and accounts are read by the host`;
  return 'operation-specific arguments object (optional)';
}

function compactField(field: {
  fieldId: string;
  fieldKind: string;
  required: boolean;
  enumOptionIds: readonly string[];
  bounds: {
    maximumLength: number | null;
    precision: number | null;
    scale: number | null;
  };
}): Record<string, ImmutableJsonValue> {
  const kind = field.fieldKind.replace(/FieldType$/u, '');
  return {
    fieldId: field.fieldId,
    kind:
      kind === 'exactDecimal'
        ? 'decimal as a string, e.g. "12.5"'
        : kind === 'integer'
          ? 'integer as a string, e.g. "1"'
          : kind === 'date'
            ? 'a day, YYYY-MM-DD'
            : kind === 'dateTime'
              ? 'ISO-8601 UTC instant; a business date is its midnight-UTC instant (see erp_discover context today)'
              : kind === 'text' && field.bounds.maximumLength !== null
                ? `text (max ${String(field.bounds.maximumLength)})`
                : kind,
    required: field.required,
    ...(field.enumOptionIds.length > 0
      ? { options: [...field.enumOptionIds] }
      : {}),
  };
}

export function findQueryFor(
  catalog: PinnedCatalog,
  entityId: string,
): string | null {
  const name = localName(entityId);
  for (const suffix of ['_list', '_resolve', '_search']) {
    const match = catalog.queries.find(
      (query) =>
        query.sourceEntityId === entityId &&
        localName(query.queryId) === `${name}${suffix}`,
    );
    if (match) return match.queryId;
  }
  return null;
}

/** The compact, model-facing contract of one query. */
export function queryContract(
  catalog: PinnedCatalog,
  query: QueryCatalogEntry,
): Record<string, ImmutableJsonValue> {
  const scopeParameter = query.legalEntityScope?.operand.parameterId;
  const preset = catalog.preset(query.queryId);
  const calculatedFields = catalog.calculatedDisplays?.filter(({ readSinks }) =>
    readSinks.some(({ queryId }) => queryId === query.queryId),
  );
  const metrics = catalog.metricCards?.filter(
    (card) => card.queryId === query.queryId,
  );
  const argumentsHelp: Record<string, string> = {
    get: '{"recordId": "<uuid>"}',
    list: metrics?.length
      ? '{"metric": "<Today metric id>"} or {"search"?: text, "view"?: viewId, "filters"?: [{"fieldId", "value"}], "parent"?: {"relationId", "recordId"}}'
      : '{"search"?: text, "view"?: viewId, "filters"?: [{"fieldId", "value"}] (exact match on a selected field, max 4), "parent"?: {"relationId", "recordId"} (rows belonging to that record)}',
    search: '{"text": "<words>"}',
    resolve: '{"text": "<number or name>"}',
    aggregate: '{} (or the declared parameters)',
  };
  return {
    queryId: query.queryId,
    type: query.queryType,
    entity: query.sourceEntityId,
    arguments: isAvailabilityQuery(query)
      ? '{"recordId": "<uuid>", "availability": {"from": "<ISO instant>", "until": "<ISO instant>", "quantity"?: "<decimal, default 1>", "work"?: {"operationId": "<hold operation>", "recordId": "<work record UUID>", "companyId"?: "<work read scope UUID>"}, "among"?: ["<uuid of another record of this type>", ... up to 15]}} — answers which of these records are free, or how much of a pool remains, for [from, until); a snapshot, not a promise. Include work when the slot declares eligibility.'
      : query.readModel?.queries?.inquiryOwner !== undefined
        ? '{"recordId": "<uuid of the company>", "inquiry"?: {"from"?: "2026-05-01", "asOf"?: "2026-05-31" (its last day), "currency"?, "account"?: "<account uuid, in the detail of the ledger>"}} — without inquiry it opens as its page does'
        : (argumentsHelp[query.queryType] ?? '{}'),
    fields: query.selections.map((selection) => selection.fieldId),
    ...(calculatedFields?.length
      ? {
          calculatedDisplayFields: calculatedFields.map(({ declaration }) => ({
            fieldId: declaration.fieldId,
            label: declaration.label,
            currency: declaration.resultType.currency,
            scale: declaration.resultType.scale,
            readOnly: true,
          })),
        }
      : {}),
    ...(metrics?.length
      ? {
          todayMetrics: metrics.map(({ metricId, label, sumField, view }) => ({
            metricId,
            label,
            ...(sumField ? { sumField } : { measure: 'count' as const }),
            ...(view ? { view } : {}),
          })),
        }
      : {}),
    ...(query.resolveMatchKeys && query.resolveMatchKeys.length > 0
      ? {
          matchesOn: query.resolveMatchKeys.map(
            (key) => `${key.fieldId} (${key.authority})`,
          ),
        }
      : {}),
    ...((query.parameters ?? []).some(
      (parameter) => parameter.parameterId !== scopeParameter,
    )
      ? {
          parameters: (query.parameters ?? [])
            .filter((parameter) => parameter.parameterId !== scopeParameter)
            .map((parameter) => parameter.parameterId),
        }
      : {}),
    ...(preset?.views && preset.views.length > 0
      ? {
          views: preset.views.map((view) => ({
            viewId: view.viewId,
            label: view.label,
            ...(view.columns ? { columns: view.columns } : {}),
            ...(view.sort
              ? { sort: view.sort as unknown as ImmutableJsonValue }
              : {}),
            ...(view.fieldFilters.length > 0
              ? { filters: view.fieldFilters as unknown as ImmutableJsonValue }
              : {}),
          })),
        }
      : {}),
    ...(scopeParameter ? { company: 'supplied by the host' } : {}),
  };
}

/** A compiled precondition in short words: `field equals value`. */
export function describePredicate(
  predicate: Readonly<Record<string, ImmutableJsonValue>>,
): string {
  if (predicate.kind === 'booleanPredicate')
    return predicate.value === true ? 'none declared' : 'never holds';
  if (predicate.kind === 'fieldComparisonPredicate') {
    const field = isRecord(predicate.field)
      ? String(predicate.field.targetId)
      : '?';
    const value = isRecord(predicate.value)
      ? String(predicate.value.value)
      : String(predicate.value);
    return `${field} ${String(predicate.operator)} ${value}`;
  }
  return `declared (${String(predicate.kind)})`;
}

export function isRecord(
  value: unknown,
): value is Record<string, ImmutableJsonValue> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * The full id a model-written name stands for, among `candidates`: the id
 * itself, else the one candidate whose local name is the text, else the one
 * whose local name is `<prefix>_<text>` (the business map writes field ids
 * without their record type's prefix). Anything else is undefined: a name
 * that is not exactly one candidate is never guessed.
 */
export function matchId(
  text: string,
  candidates: Iterable<string>,
  prefix?: string,
): string | undefined {
  const all = [...candidates];
  if (all.includes(text)) return text;
  if (text.includes(':')) return undefined;
  for (const wanted of prefix ? [text, `${prefix}_${text}`] : [text]) {
    const found = all.filter((id) => localName(id) === wanted);
    if (found.length === 1) return found[0];
    if (found.length > 1) return undefined;
  }
  return undefined;
}
