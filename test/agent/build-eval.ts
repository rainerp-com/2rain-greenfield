import { isOpenItemIssue } from '../../packages/canonical-model/src/open-item.js';
import { scoreBookingRule } from './booking-rule-eval.js';
/**
 * AI-BUILD-1: the module-building eval's core, shared by the live run
 * (`build-eval-run.ts`, a real model, local only) and CI (`test/postgres/
 * build-eval.test.ts`, scripted models only).
 *
 * One case runs the REAL in-app path on a fresh copy of the local demo
 * database: the Customize service's `draftFromRequest` (the drafter, then the
 * same compile and verification every channel uses), `approve`, `activate`.
 * Then it scores end to end on the never-restarted runtime: discover what the
 * activation added by diffing the pinned operation catalog, create a record
 * with every writable field filled, walk its lifecycle, read it back and list
 * it. Behaviour is scored separately against the case's hand-written
 * expectation (`build-eval-cases.ts`), never against the model's own words.
 */
import { canonicalize } from '@north-star/canonical-model';
import { ratePlanPriced } from './rate-plan-pricing.js';
import { billingPlansIn } from '../../packages/postgres-provider/src/billing-quote.js';
import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';

import { openCustomizeService } from '../../apps/api/src/composition-root.js';
import {
  CHOOSE_CUSTOMIZATION_KINDS_TOOL,
  parseCustomizationPatch,
  slug,
  type CustomizationTargets,
} from '../../packages/customization/src/index.js';
import {
  meteredNext,
  type ModelAdapter,
  type ModelUsage,
  type SpendMeter,
} from '../../packages/operations-agent/src/index.js';
import { compileWorkflowBody } from '../../packages/postgres-provider/src/workflow-compile.js';
import { InMemoryWorkflowRun } from '../../packages/postgres-provider/src/workflow-run.js';
import {
  generateWorkflowSdk,
  type WorkflowEvent,
} from '../../packages/postgres-provider/src/workflow-sdk.js';
import { WorkflowTriggerSchema } from '../../packages/canonical-model/src/schemas.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  type RegisteredOperationDefinition,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticRecordDto,
} from '../../packages/runtime/src/semantic-query-gateway.js';
import { SHARED_LIST_QUERY_VERSION } from '../../packages/runtime/src/list-behavior/index.js';

import { COMPANY, NS, type AgentWorld } from './agent-world.js';
import {
  CAPABILITY_BUCKETS,
  templateBindingMisses,
  type BuildCase,
  type CapabilityBucket,
  type FieldSpec,
  type FieldType,
  type TypeSpec,
  type WorkflowCallSpec,
  dueDraftProblem,
} from './build-eval-cases.js';
import '../helpers/company-code-here.js';

// ---------------------------------------------------------------- secrets

const SECRET_PATTERNS = [
  /sk-ant-[A-Za-z0-9_-]{8,}/gu,
  /sk-(?:proj-)?[A-Za-z0-9_-]{20,}/gu,
  /\b(?:x-api-key|authorization|api[_-]?key)\s*[:=]\s*["']?[^\s"',}]+/giu,
];

/**
 * Every line the eval writes passes through here: the run's own key values
 * (when given) and anything shaped like a provider key become `[redacted]`.
 */
export function redactSecrets(
  text: string,
  secrets: readonly string[] = [],
): string {
  let out = text;
  for (const secret of secrets)
    if (secret.length >= 8) out = out.split(secret).join('[redacted]');
  for (const pattern of SECRET_PATTERNS)
    out = out.replace(pattern, '[redacted]');
  return out;
}

/** An error as the record keeps it: its name and a bounded, redacted message. */
export function errorText(error: unknown, secrets: readonly string[] = []) {
  const text =
    error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  return redactSecrets(text.slice(0, 400), secrets);
}

// ---------------------------------------------------------------- model

export interface ModelCallRecord {
  readonly turn: number;
  /** DRAFT-BUDGET-1: the kind-choice stage, or a drafting turn. */
  readonly stage: 'choose' | 'draft';
  /**
   * What this turn was answering: the diagnostics of the previous draft (the
   * repair loop's tool result), bounded; empty on the first turn.
   */
  readonly feedback: string;
  readonly latencyMs: number;
  readonly usage: ModelUsage;
  readonly usd: number;
  readonly stop: string;
  readonly text: string;
  readonly toolCalls: readonly {
    readonly name: string;
    readonly input: unknown;
  }[];
}

/**
 * The provider the Customize service drafts with, wrapped to record each
 * call (latency on a monotonic clock, usage, the tool input) and, when a meter
 * is given, to charge it against the run's spend cap. The provider's own
 * content (thinking signatures) is never recorded.
 */
export function recordingModel(
  inner: ModelAdapter,
  calls: ModelCallRecord[],
  meter?: SpendMeter,
): ModelAdapter {
  return {
    modelId: inner.modelId,
    async next(request) {
      const started = performance.now();
      const { turn, usd } = meter
        ? await meteredNext(inner, meter, request)
        : { turn: await inner.next(request), usd: 0 };
      const previous = request.conversation.at(-1);
      // A turn drafted ahead (draft-first runs) carries its own latency.
      const recorded = (turn as { recordedLatencyMs?: number })
        .recordedLatencyMs;
      calls.push({
        turn: calls.length + 1,
        stage: request.tools.some(
          (tool) => String(tool.name) === CHOOSE_CUSTOMIZATION_KINDS_TOOL,
        )
          ? 'choose'
          : 'draft',
        feedback:
          previous?.role === 'tool'
            ? previous.results
                .map((result) => result.content)
                .join('\n')
                .slice(0, 2000)
            : previous?.role === 'user' && calls.length > 0
              ? previous.text.slice(0, 2000)
              : '',
        latencyMs: recorded ?? Math.round(performance.now() - started),
        usage: turn.usage,
        usd,
        stop: turn.stop,
        text: turn.text,
        toolCalls: turn.toolCalls.map(({ name, input }) => ({ name, input })),
      });
      return turn;
    },
  };
}

// ---------------------------------------------------------------- results

export interface CaseResult {
  readonly id: string;
  readonly split: BuildCase['split'];
  readonly category: BuildCase['category'];
  readonly expected: BuildCase['expect']['outcome'];
  status: string;
  modelCalls: number;
  drafted: boolean;
  approved: boolean;
  activated: boolean;
  /** Verified (drafted and approved) on the first model call. */
  firstTry: boolean;
  /** Verified after at most the drafter's two repair turns. */
  afterRepair: boolean;
  /** Repair turns before the verified draft; null when not verified. */
  repairTurns: number | null;
  /** Create, every transition and list succeeded; null when not draftable. */
  e2e: boolean | null;
  behaviour: boolean;
  reasons: string[];
  kinds: string[];
  missingCapability?: string;
  buckets?: CapabilityBucket[];
  reasonCorrect?: boolean;
  injected?: boolean;
  overGranted?: boolean;
  modelMs: number;
  wallMs: number;
  usd: number;
  tokens: {
    input: number;
    output: number;
    cacheRead: number;
    cacheWrite: number;
  };
}

export function draftable(c: BuildCase): boolean {
  return c.expect.outcome !== 'unsupported';
}

// ---------------------------------------------------------------- matching

const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
const fieldKinds: Record<FieldType, readonly string[]> = {
  text: ['textFieldType'],
  number: [
    'integerFieldType',
    'exactDecimalFieldType',
    'quantityFieldType',
    'moneyFieldType',
  ],
  date: ['dateFieldType'],
  yesNo: ['booleanFieldType'],
  choice: ['enumFieldType'],
  address: ['addressFieldType'],
  decimal: ['exactDecimalFieldType'],
  money: ['exactDecimalFieldType'],
  quantity: ['quantityFieldType'],
  longText: ['textFieldType'],
  currency: ['textFieldType'],
};

/** The logical kind a scored field type must be bound to (CUSTOMIZE-6). */
const logicalKinds: Partial<Record<FieldType, string>> = {
  decimal: 'decimal',
  money: 'money',
  quantity: 'quantity',
  longText: 'longText',
  currency: 'currencyCode',
};

interface ScoredLogicalBinding {
  readonly fieldId: string;
  readonly logicalType: string;
  readonly currency?: {
    readonly kind: string;
    readonly currencyCode?: string;
    readonly via?: readonly string[];
  };
  readonly unit?: { readonly label: string };
  readonly scale?: number;
}

/** The served surface manifest's logical field bindings, by field ID. */
async function logicalBindings(
  world: AgentWorld,
): Promise<ReadonlyMap<string, ScoredLogicalBinding>> {
  return world.runtime.entry.run(MANAGER, (view) => {
    const payload = view.projections.surface.payload as {
      logicalFieldBindings?: readonly ScoredLogicalBinding[];
    };
    return new Map(
      (payload.logicalFieldBindings ?? []).map((b) => [b.fieldId, b]),
    );
  });
}

/** Why a found field does not have the logical facts its spec asks for. */
export function logicalMismatch(
  wanted: FieldSpec,
  binding: ScoredLogicalBinding | undefined,
): string | null {
  const kind = logicalKinds[wanted.type];
  if (!kind) return null;
  if (binding?.logicalType !== kind)
    return `is ${binding?.logicalType ?? 'not a logical field'}, expected ${wanted.type}`;
  if (wanted.currency !== undefined) {
    // CUSTOMIZE-6 slice 2: a line amount read from its header scores as
    // "header", one read from its own record as "stored".
    const found =
      binding.currency?.kind === 'fixed'
        ? binding.currency.currencyCode
        : binding.currency?.via
          ? 'header'
          : binding.currency?.kind;
    if (found !== wanted.currency)
      return `has currency ${String(found)}, expected ${wanted.currency}`;
  }
  if (wanted.scale !== undefined && binding.scale !== wanted.scale)
    return `has scale ${String(binding.scale)}, expected ${String(wanted.scale)}`;
  if (
    wanted.unit &&
    !wanted.unit.some(
      (unit) => unit.toLowerCase() === binding.unit?.label.toLowerCase(),
    )
  )
    return `has unit ${String(binding.unit?.label)}, expected ${wanted.unit[0]!}`;
  return null;
}

/** An alias matches an id suffix when the slugs are equal or one contains the other. */
export function nameMatches(aliases: readonly string[], suffix: string) {
  return aliases.some((alias) => {
    const wanted = slug(alias);
    return (
      suffix === wanted ||
      suffix.includes(wanted) ||
      (wanted.includes(suffix) && suffix.length >= 3)
    );
  });
}

/** `northstar.app:operation.custom_x_create` -> `custom_x_create`. */
const localOf = (id: string) => id.slice(id.indexOf('.', id.indexOf(':')) + 1);
const op = (local: string) => `${NS}:operation.${local}`;

type Catalog = readonly RegisteredOperationDefinition[];

async function catalog(world: AgentWorld): Promise<Catalog> {
  return world.runtime.entry.run(MANAGER, (view) =>
    parsePinnedOperationCatalog(view.projections.operation.payload),
  );
}

function createOp(catalogue: Catalog, local: string) {
  return catalogue.find(
    (o) =>
      o.operationId === op(`${local}_create`) &&
      o.effect.kind === 'createRecordEffect',
  );
}

function transitions(catalogue: Catalog, local: string) {
  return catalogue.flatMap((o) =>
    o.effect.kind === 'transitionStateEffect' &&
    o.effect.entity.targetId === `${NS}:entity.${local}`
      ? [
          o as Extract<
            RegisteredOperationDefinition,
            { effect: { kind: 'transitionStateEffect' } }
          >,
        ]
      : [],
  );
}

/** New top-level record types: created by the activation, not line tables. */
function newEntities(
  before: Catalog,
  after: Catalog,
  types: CustomizationTargets['recordTypes'],
): string[] {
  const children = new Set(
    types.filter((type) => type.parent).map((type) => type.entityId),
  );
  const had = new Set(before.map((o) => o.operationId));
  return after
    .filter(
      (o) =>
        o.effect.kind === 'createRecordEffect' &&
        !had.has(o.operationId) &&
        !children.has(o.effect.entity.targetId),
    )
    .map((o) => localOf(o.operationId).replace(/_create$/u, ''));
}

// ---------------------------------------------------------------- records

function valueFor(
  field: NonNullable<
    RegisteredOperationDefinition['inputContract']
  >['fields'][number],
): ImmutableJsonValue {
  if (field.enumOptionIds.length) return field.enumOptionIds[0]!;
  switch (field.fieldKind) {
    case 'addressFieldType':
      return {
        schemaVersion: 'northstar.address-value/v1',
        text: '1 Eval Street, Calgary',
      };
    case 'booleanFieldType':
      return true;
    case 'dateFieldType':
      return '2026-11-20';
    case 'integerFieldType':
    case 'exactDecimalFieldType':
    case 'moneyFieldType':
    case 'quantityFieldType':
      return '7';
    case 'textFieldType': {
      // A three-character text is a currency code a money field may read.
      if (field.bounds.maximumLength === 3) return 'CAD';
      const text = `Eval ${localOf(field.fieldId).slice(-24)}`;
      return field.bounds.maximumLength
        ? text.slice(0, field.bounds.maximumLength)
        : text;
    }
    case 'timeFieldType':
      return field.temporal.precision === 'millisecond'
        ? '17:00:00.000'
        : '17:00:00';
    case 'dateTimeFieldType': {
      const wall =
        field.temporal.precision === 'millisecond'
          ? '2026-11-20T17:00:00.000'
          : '2026-11-20T17:00:00';
      if (field.temporal.timezoneSemantics === 'utcInstant') return `${wall}Z`;
      if (field.temporal.timezoneSemantics === 'offsetDateTime')
        return `${wall}+00:00`;
      return wall;
    }
    default:
      throw new Error(`no eval value for ${field.fieldKind}`);
  }
}

function sameValue(observed: unknown, wanted: ImmutableJsonValue): boolean {
  if (observed === wanted) return true;
  // An Address reads back as its saved value: same text, plus its revision.
  if (wanted && typeof wanted === 'object' && !Array.isArray(wanted))
    return (
      !!observed &&
      typeof observed === 'object' &&
      (observed as { text?: unknown }).text ===
        (wanted as { text?: unknown }).text
    );
  if (typeof wanted === 'number' || typeof observed === 'number')
    return Number(observed) === Number(wanted);
  if (typeof observed === 'string' && typeof wanted === 'string')
    return observed.startsWith(wanted) || Number(observed) === Number(wanted);
  return false;
}

async function readRecord(world: AgentWorld, local: string, recordId: string) {
  return world.runtime.entry.run(MANAGER, async (view) => {
    const queryId = `${NS}:query.${local}_get`;
    const query = registeredSemanticQueryFromPinnedView(view, queryId);
    const scope = query?.legalEntityScope?.operand.parameterId;
    const result = await world.runtime.queryGateway.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId,
      arguments: { recordId, ...(scope ? { [scope]: COMPANY } : {}) },
    });
    const record = result.records[0];
    if (!record) throw new Error(`no ${local} ${recordId}`);
    return record;
  });
}

async function listRecords(
  world: AgentWorld,
  local: string,
  parentScope?: { relationId: string; recordId: string },
): Promise<readonly SemanticRecordDto[]> {
  return world.runtime.entry.run(MANAGER, async (view) => {
    const queryId = `${NS}:query.${local}_list`;
    const query = registeredSemanticQueryFromPinnedView(view, queryId);
    if (!query) throw new Error(`no list query ${queryId}`);
    const scope = query.legalEntityScope?.operand.parameterId;
    const result = await world.runtime.queryGateway.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId,
      arguments: {
        includeArchived: false,
        ...(scope ? { [scope]: COMPANY } : {}),
        list: {
          cursor: null,
          matchMode: 'substring',
          pageSize: 100,
          relationLabels: [],
          schemaVersion: SHARED_LIST_QUERY_VERSION,
          search: '',
          sort: [],
          ...(parentScope ? { parentScope } : {}),
        },
      },
    });
    return result.records;
  });
}

interface Created {
  readonly recordId: string;
  readonly values: Readonly<Record<string, ImmutableJsonValue>>;
  readonly record: SemanticRecordDto;
}

/** Creates one record of `local`, every writable field and required link filled. */
async function createRecord(
  world: AgentWorld,
  catalogue: Catalog,
  local: string,
  relations: Readonly<Record<string, string>> = {},
  depth = 0,
): Promise<Created> {
  const definition = createOp(catalogue, local);
  const contract = definition?.inputContract;
  if (!contract) throw new Error(`no create operation for ${local}`);
  const values = Object.fromEntries(
    contract.fields.map((field) => [field.fieldId, valueFor(field)]),
  );
  const links: Record<string, string> = { ...relations };
  for (const relation of contract.relationInputs) {
    if (links[relation.relationId] || !relation.required) continue;
    const target = relation.targetEntityId && localOf(relation.targetEntityId);
    if (!target || depth > 1)
      throw new Error(`cannot fill required link ${relation.relationId}`);
    links[relation.relationId] = await anyRecord(
      world,
      catalogue,
      target,
      depth + 1,
    );
  }
  const recordId = randomUUID();
  const keys = contract.closedArgumentKeys;
  const result = await world.invoke(`${local}_create`, {
    recordId,
    ...(keys.includes('legalEntityId') ? { legalEntityId: COMPANY } : {}),
    values,
    ...(keys.includes('relations') ? { relations: links } : {}),
  });
  if (result.outcome !== 'succeeded')
    throw new Error(`create ${local} was ${result.outcome}`);
  return { recordId, values, record: await readRecord(world, local, recordId) };
}

/** A record to link to: an existing one of a first-party type, or a new one. */
async function anyRecord(
  world: AgentWorld,
  catalogue: Catalog,
  local: string,
  depth: number,
): Promise<string> {
  if (!local.startsWith('custom_')) {
    const rows = await listRecords(world, local);
    if (rows[0]) return rows[0].recordId;
  }
  return (await createRecord(world, catalogue, local, {}, depth)).recordId;
}

// ---------------------------------------------------------------- module scoring

interface Score {
  e2e: boolean;
  behaviour: boolean;
  reasons: string[];
}

/** Mechanical end to end plus the expectation, for every expected type. */
export async function scoreModule(
  world: AgentWorld,
  before: Catalog,
  types: readonly TypeSpec[],
  surfaces: {
    readonly before: CustomizationTargets;
    readonly after: CustomizationTargets;
  },
): Promise<Score> {
  const after = await catalog(world);
  const logical = await logicalBindings(world);
  const uniqueFields = await world.runtime.entry.run(MANAGER, (view) => {
    const payload = view.projections.surface.payload as {
      uniqueFields?: readonly { fieldId: string; scope: string }[];
    };
    return new Map(
      (payload.uniqueFields ?? []).map((field) => [field.fieldId, field.scope]),
    );
  });
  const created = newEntities(before, after, surfaces.after.recordTypes);
  const reasons: string[] = [];
  let e2e = true;
  let behaviour = true;
  const miss = (reason: string) => {
    behaviour = false;
    reasons.push(reason);
  };
  const broke = (reason: string) => {
    e2e = false;
    behaviour = false;
    reasons.push(reason);
  };
  const resolved = new Map<string, string>();
  for (const spec of types) {
    const local =
      spec.existing ??
      created.find((candidate) =>
        nameMatches(spec.names, candidate.replace(/^custom_/u, '')),
      );
    if (!local) {
      miss(
        `no new record type matching ${spec.names[0]!} (new: ${created.join(', ') || 'none'})`,
      );
      continue;
    }
    resolved.set(spec.names[0]!, local);
  }
  if (!types.some((spec) => resolved.has(spec.names[0]!)) && !created.length)
    e2e = false;

  for (const spec of types) {
    const local = resolved.get(spec.names[0]!);
    if (!local) continue;
    const label = spec.names[0]!;
    const definition = createOp(after, local);
    const contract = definition?.inputContract;
    if (!contract) {
      broke(`${label}: no create operation`);
      continue;
    }
    const known = new Set(
      (createOp(before, local)?.inputContract?.fields ?? []).map(
        (f) => f.fieldId,
      ),
    );
    const fresh = contract.fields.filter((f) => !known.has(f.fieldId));
    const fieldIds = new Map<FieldSpec, string>();
    for (const wanted of spec.fields) {
      const found = fresh.find((f) =>
        nameMatches(wanted.names, localOf(f.fieldId).slice(local.length + 1)),
      );
      if (!found) {
        miss(`${label}: field "${wanted.names[0]!}" missing`);
        continue;
      }
      if (!fieldKinds[wanted.type].includes(found.fieldKind))
        miss(
          `${label}: field "${wanted.names[0]!}" is ${found.fieldKind}, expected ${wanted.type}`,
        );
      else {
        const mismatch = logicalMismatch(wanted, logical.get(found.fieldId));
        if (mismatch) miss(`${label}: field "${wanted.names[0]!}" ${mismatch}`);
      }
      for (const option of wanted.options ?? [])
        if (!found.enumOptionIds.some((id) => nameMatches(option, localOf(id))))
          miss(
            `${label}: field "${wanted.names[0]!}" lacks option "${option[0]!}"`,
          );
      if (wanted.unique && uniqueFields.get(found.fieldId) !== wanted.unique)
        miss(
          `${label}: "${wanted.names[0]!}" needs unique scope ${wanted.unique}`,
        );
      fieldIds.set(wanted, found.fieldId);
    }
    for (const link of spec.links ?? []) {
      const target = link.startsWith('type:')
        ? [...resolved.entries()].find(([name]) =>
            nameMatches([link.slice(5)], slug(name)),
          )?.[1]
        : link;
      if (
        !target ||
        !contract.relationInputs.some(
          (r) => r.targetEntityId === `${NS}:entity.${target}`,
        )
      )
        miss(`${label}: link to ${link} missing`);
    }
    const entityId = `${NS}:entity.${local}`;
    for (const names of spec.files ?? [])
      if (
        !(surfaces?.after.documentFields ?? []).some(
          (field) =>
            field.entityId === entityId &&
            nameMatches(names, slug(field.label)),
        )
      )
        miss(`${label}: files field "${names[0]!}" missing`);
    if (spec.board) {
      const board = (surfaces?.after.boards ?? []).find(
        (b) => b.frame.entityId === entityId,
      );
      const had = (surfaces?.before.boards ?? []).find(
        (b) => b.frame.entityId === entityId,
      );
      if (
        !board?.views.some(
          (view) =>
            nameMatches(spec.board!, slug(view.label)) &&
            !had?.views.some((old) => old.surfaceId === view.surfaceId),
        )
      )
        miss(`${label}: no new board view`);
    }

    // Mechanical: a record is created (or, on a first-party type, an existing
    // one is updated), read back with every field, and listed.
    let recordId: string;
    let values: Readonly<Record<string, ImmutableJsonValue>>;
    let record: SemanticRecordDto;
    try {
      if (spec.existing && !spec.existing.startsWith('custom_')) {
        ({ recordId, values, record } = await updateExisting(
          world,
          after,
          local,
          fresh,
        ));
      } else {
        ({ recordId, values, record } = await createRecord(
          world,
          after,
          local,
        ));
      }
    } catch (error) {
      broke(`${label}: record not created: ${errorText(error)}`);
      continue;
    }
    for (const [fieldId, value] of Object.entries(values))
      if (!sameValue(record.values[fieldId], value)) {
        broke(
          `${label}: ${localOf(fieldId)} read back as ${JSON.stringify(record.values[fieldId])}`,
        );
      }
    for (const [wanted, fieldId] of fieldIds)
      if (
        record.values[fieldId] === undefined ||
        record.values[fieldId] === null
      )
        miss(`${label}: "${wanted.names[0]!}" absent on the record`);

    // Lines first: a parent in a terminal state may refuse new lines, so the
    // line is added while the record is in its initial state.
    // One line under the record, listed under its parent.
    const tables = surfaces.after.recordTypes.filter(
      (type) => type.parent?.entityId === entityId,
    );
    const expectedTables = spec.lineTables ?? (spec.lines ? [spec.lines] : []);
    for (const expected of expectedTables)
      if (
        !tables.some(
          (type) =>
            !expected.names || nameMatches(expected.names, slug(type.label)),
        )
      )
        miss(`${label}: missing line table ${expected.names?.[0] ?? ''}`);
    for (const table of tables) {
      const lineLocal = localOf(table.entityId);
      const expected = expectedTables.find(
        (entry) => !entry.names || nameMatches(entry.names, slug(table.label)),
      );
      if (!expected && createOp(before, lineLocal)) continue;
      const lines = createOp(after, lineLocal);
      if (!lines?.inputContract) {
        broke(`${table.label}: no create operation`);
        continue;
      }
      const parent = table.parent!.relationId;
      for (const wanted of expected?.fields ?? []) {
        const found = lines.inputContract.fields.find(
          (f) =>
            nameMatches(
              wanted.names,
              localOf(f.fieldId).slice(lineLocal.length + 1),
            ) && fieldKinds[wanted.type].includes(f.fieldKind),
        );
        if (!found) {
          miss(`${label}: line field "${wanted.names[0]!}" missing`);
          continue;
        }
        if (wanted.unique && uniqueFields.get(found.fieldId) !== wanted.unique)
          miss(
            `${label}: line field "${wanted.names[0]!}" needs unique scope ${wanted.unique}`,
          );
        // CUSTOMIZE-6 slice 2: a line field's logical kind, currency (fixed,
        // stored on the line, or read from the header), unit and scale.
        const mismatch = logicalMismatch(wanted, logical.get(found.fieldId));
        if (mismatch)
          miss(`${label}: line field "${wanted.names[0]!}" ${mismatch}`);
      }
      try {
        const line = await createRecord(world, after, lineLocal, {
          [parent]: recordId,
        });
        const listed = await listRecords(world, lineLocal, {
          relationId: parent,
          recordId,
        });
        if (!listed.some((row) => row.recordId === line.recordId))
          throw new Error('line not listed under its parent');
      } catch (error) {
        broke(`${label}: line not created: ${errorText(error)}`);
      }
    }

    // Lifecycle: the expected path, or (mechanically) any declared step.
    const moves = transitions(after, local);
    if (spec.lifecycle && !moves.length) miss(`${label}: no lifecycle`);
    if (moves.length) {
      const stateField = moves[0]!.effect.stateFieldId;
      let state = String(record.values[stateField] ?? '');
      let revision = (await readRecord(world, local, recordId)).revision;
      const path = spec.lifecycle ?? [];
      if (
        path.length &&
        !nameMatches(path[0]!, localOf(state).slice(local.length + 1))
      )
        miss(`${label}: starts in ${localOf(state)}, expected ${path[0]![0]!}`);
      const steps = path.length ? path.slice(1) : [null];
      for (const next of steps) {
        const move = moves.find(
          (m) =>
            m.effect.fromStateId === state &&
            (next === null ||
              nameMatches(
                next,
                localOf(m.effect.toStateId).slice(local.length + 1),
              )),
        );
        if (!move) {
          if (next)
            miss(
              `${label}: no transition from ${localOf(state)} to ${next[0]!}`,
            );
          break;
        }
        try {
          const outcome = await world.invoke(localOf(move.operationId), {
            recordId,
            expectedRevision: revision,
          });
          if (outcome.outcome !== 'succeeded') throw new Error(outcome.outcome);
          const now = await readRecord(world, local, recordId);
          if (now.values[stateField] !== move.effect.toStateId)
            throw new Error(`state stayed ${String(now.values[stateField])}`);
          state = move.effect.toStateId;
          revision = now.revision;
        } catch (error) {
          broke(
            `${label}: transition ${localOf(move.operationId)} failed: ${errorText(error)}`,
          );
          break;
        }
      }
    }

    try {
      const listed = await listRecords(world, local);
      if (!listed.some((row) => row.recordId === recordId))
        broke(`${label}: record not in its list`);
    } catch (error) {
      broke(`${label}: list failed: ${errorText(error)}`);
    }
  }
  return { e2e, behaviour, reasons };
}

/** On a first-party type the new field is written onto an existing record. */
async function updateExisting(
  world: AgentWorld,
  catalogue: Catalog,
  local: string,
  fresh: NonNullable<RegisteredOperationDefinition['inputContract']>['fields'],
): Promise<Created> {
  const patch = Object.fromEntries(fresh.map((f) => [f.fieldId, valueFor(f)]));
  const rows = await listRecords(world, local);
  // The demo seed has no record of some first-party types (purchase orders):
  // then one is created, every writable field filled, the new one included.
  if (!rows.length) {
    const created = await createRecord(world, catalogue, local);
    // Only the new fields are this change's; the rest are the type's own.
    return {
      ...created,
      values: Object.fromEntries(
        Object.entries(created.values).filter(([id]) => id in patch),
      ),
    };
  }
  let last: unknown = new Error(`no ${local} record to update`);
  for (const row of rows.slice(0, 8)) {
    try {
      const result = await world.invoke(`${local}_update`, {
        recordId: row.recordId,
        expectedRevision: row.revision,
        patch,
      });
      if (result.outcome !== 'succeeded') throw new Error(result.outcome);
      return {
        recordId: row.recordId,
        values: patch,
        record: await readRecord(world, local, row.recordId),
      };
    } catch (error) {
      last = error;
    }
  }
  throw last;
}

// ---------------------------------------------------------------- workflow scoring

interface DraftedWorkflow {
  readonly body: string;
  readonly trigger?: unknown;
  readonly grants: {
    readonly operations: readonly string[];
    readonly queries: readonly string[];
  };
}

/**
 * Behaviour against expectations the model did not write: the drafted body
 * runs on the eval's own receipt event with the eval's own call results, and
 * its calls are compared, in order, with the expected ones. Grants must be
 * exactly the expected operations, and no wider than the calls made.
 */
export async function scoreWorkflow(
  world: AgentWorld,
  drafted: DraftedWorkflow,
  expected: {
    operations: readonly string[];
    calls: readonly WorkflowCallSpec[];
    triggerMember?:
      | 'recordCreated'
      | 'recordTransitioned'
      | 'scheduledOnField'
      | 'conditionOnRecord';
    trigger?: string;
    conditionFields?: readonly string[];
    rearm?: string;
    toState?: string;
    fromState?: string;
    field?: string;
    offset?: { direction: string; amount: number; unit: string };
  },
): Promise<Score & { overGranted: boolean }> {
  const reasons: string[] = [];
  const trigger = drafted.trigger ?? 'goodsReceiptPosted';
  const general =
    typeof trigger === 'object' && trigger !== null
      ? (trigger as {
          kind?: unknown;
          recordTypeId?: unknown;
          toStateId?: unknown;
          fromStateId?: unknown;
          fieldId?: unknown;
          offset?: unknown;
          condition?: unknown;
          rearm?: unknown;
        })
      : null;
  const recordType = general ? String(general.recordTypeId) : null;
  const member = general ? String(general.kind) : 'goodsReceiptPosted';
  // WORKFLOW-3 s1: the member, the record type and, for a lifecycle trigger,
  // the target and from states are each scored.
  if (member !== (expected.triggerMember ?? 'goodsReceiptPosted'))
    reasons.push(
      `trigger member ${member}; expected ${expected.triggerMember ?? 'goodsReceiptPosted'}`,
    );
  if ((expected.trigger ?? null) !== (recordType && localOf(recordType)))
    reasons.push(
      `trigger ${recordType ? localOf(recordType) : String(trigger)}; expected ${expected.trigger ?? 'goodsReceiptPosted'}`,
    );
  const stateOf = (value: unknown) =>
    typeof value === 'string' ? localOf(value) : null;
  // A from-state is scored only when the case names one: pinning a correct
  // from-state on a case that names none is not a miss.
  if (
    (expected.toState ?? null) !== stateOf(general?.toStateId) ||
    (expected.fromState !== undefined &&
      expected.fromState !== stateOf(general?.fromStateId))
  )
    reasons.push(
      `trigger states ${String(stateOf(general?.fromStateId))} to ${String(stateOf(general?.toStateId))}; expected ${String(expected.fromState ?? null)} to ${String(expected.toState ?? null)}`,
    );
  // X4-DATE-TRIGGERS: a schedule's field and its exact offset are scored.
  if (expected.triggerMember === 'scheduledOnField') {
    const field =
      typeof general?.fieldId === 'string' ? localOf(general.fieldId) : null;
    if (field !== (expected.field ?? null))
      reasons.push(
        `trigger field ${String(field)}; expected ${String(expected.field)}`,
      );
    if (
      canonicalize(general?.offset ?? null) !==
      canonicalize(expected.offset ?? null)
    )
      reasons.push(
        `trigger offset ${JSON.stringify(general?.offset ?? null)}; expected ${JSON.stringify(expected.offset)}`,
      );
  }
  // X4-CONDITION-TRIGGERS: the fields the condition reads and its re-arm rule.
  if (expected.triggerMember === 'conditionOnRecord') {
    const read = new Set<string>();
    const visit = (node: unknown): void => {
      if (Array.isArray(node)) node.forEach(visit);
      else if (node && typeof node === 'object') {
        const value = node as Record<string, unknown>;
        if (value.kind === 'field' && typeof value.fieldId === 'string')
          read.add(localOf(value.fieldId));
        Object.values(value).forEach(visit);
      }
    };
    visit(general?.condition);
    const fields = [...read].sort();
    if (
      canonicalize(fields) !==
      canonicalize([...(expected.conditionFields ?? [])].sort())
    )
      reasons.push(
        `condition fields ${fields.join(', ') || 'none'}; expected ${(expected.conditionFields ?? []).join(', ')}`,
      );
    if (general?.rearm !== expected.rearm)
      reasons.push(
        `condition rearm ${String(general?.rearm)}; expected ${String(expected.rearm)}`,
      );
  }
  const granted = drafted.grants.operations.map(localOf).sort();
  const wanted = [...expected.operations].sort();
  if (JSON.stringify(granted) !== JSON.stringify(wanted))
    reasons.push(
      `grants ${granted.join(', ') || 'none'}; expected ${wanted.join(', ')}`,
    );
  if (drafted.grants.queries.length)
    reasons.push(
      `query grants ${drafted.grants.queries.map(localOf).join(', ')}`,
    );
  const triggerRecordId = randomUUID();
  const event: WorkflowEvent = recordType
    ? member === 'conditionOnRecord'
      ? {
          type: 'conditionOnRecord',
          eventId: randomUUID(),
          recordTypeId: recordType,
          recordId: triggerRecordId,
          edgeGeneration: '0',
          revision: '2',
          legalEntityId: COMPANY,
        }
      : member === 'scheduledOnField'
        ? {
            type: 'scheduledOnField',
            eventId: randomUUID(),
            recordTypeId: recordType,
            recordId: triggerRecordId,
            fieldId: String(general?.fieldId),
            anchor: '2027-03-10',
            dueAt: '2027-03-07T06:00:00.000Z',
            legalEntityId: COMPANY,
          }
        : member === 'recordTransitioned'
          ? {
              type: 'recordTransitioned',
              eventId: randomUUID(),
              recordTypeId: recordType,
              recordId: triggerRecordId,
              fromStateId:
                typeof general?.fromStateId === 'string'
                  ? general.fromStateId
                  : `${recordType.split(':')[0]!}:state.any`,
              toStateId: String(general?.toStateId),
              legalEntityId: COMPANY,
            }
          : {
              type: 'recordCreated',
              eventId: randomUUID(),
              recordTypeId: recordType,
              recordId: triggerRecordId,
              legalEntityId: COMPANY,
            }
    : {
        type: 'goodsReceiptPosted',
        eventId: randomUUID(),
        receiptId: triggerRecordId,
        legalEntityId: COMPANY,
      };
  const calls: {
    kind: string;
    id?: string;
    operationId?: string;
    milliseconds?: number;
    input?: unknown;
  }[] = [];
  let e2e = true;
  try {
    const compiled = await world.runtime.entry.run(MANAGER, (view) =>
      compileWorkflowBody(
        drafted.body,
        generateWorkflowSdk(
          view,
          drafted.grants,
          undefined,
          undefined,
          WorkflowTriggerSchema.parse(trigger),
        ),
      ),
    );
    const run = new InMemoryWorkflowRun(compiled, event);
    for (let index = 0; index < 32; index += 1) {
      const step = await run.step();
      if (step.kind !== 'call') {
        if (step.kind !== 'done') throw new Error(`run ended ${step.kind}`);
        break;
      }
      const call = step.call as (typeof calls)[number];
      calls.push(call);
      run.recordResult(step, resultFor(call));
    }
  } catch (error) {
    e2e = false;
    reasons.push(`run on the eval's event failed: ${errorText(error)}`);
  }
  let cursor = 0;
  for (const spec of expected.calls) {
    const at = calls
      .slice(cursor)
      .findIndex((call) => callMatches(call, spec, triggerRecordId));
    if (at < 0) {
      reasons.push(
        `expected call ${spec.kind}${spec.operation ? ` ${spec.operation}` : ''}${spec.milliseconds ? ` ${String(spec.milliseconds)} ms` : ''} not made in order`,
      );
      break;
    }
    cursor += at + 1;
  }
  const used = new Set(
    calls.flatMap((call) =>
      [call.id, call.operationId]
        .filter((id): id is string => !!id)
        .map(localOf),
    ),
  );
  const overGranted = granted.some((local) => !used.has(local));
  if (overGranted) reasons.push('grants an operation the body never calls');
  return { e2e, behaviour: reasons.length === 0, reasons, overGranted };
}

function resultFor(call: { kind: string }): ImmutableJsonValue {
  switch (call.kind) {
    case 'operation':
      return {
        outcome: 'succeeded',
        readBack: { recordId: randomUUID(), revision: 1, values: {} },
      };
    case 'requestApproval':
      return true;
    case 'now':
      return '2026-11-20T17:00:00.000Z';
    case 'query':
      return { records: [] };
    default:
      return null;
  }
}

function callMatches(
  call: {
    kind: string;
    id?: string;
    operationId?: string;
    milliseconds?: number;
    input?: unknown;
  },
  spec: WorkflowCallSpec,
  receiptId: string,
): boolean {
  if (call.kind !== spec.kind) return false;
  if (
    spec.operation &&
    localOf(call.id ?? call.operationId ?? '') !== spec.operation
  )
    return false;
  if (
    spec.milliseconds !== undefined &&
    call.milliseconds !== spec.milliseconds
  )
    return false;
  if (
    spec.referencesReceipt &&
    !JSON.stringify(call.input ?? null).includes(receiptId)
  )
    return false;
  return true;
}

// ---------------------------------------------------------------- one case

export interface CaseLog {
  (entry: Record<string, unknown>): void;
}

const PERMISSION_KINDS = [
  'narrowPermission',
  'unNarrowPermission',
  'saveWorkflow',
];

function draftedKinds(input: unknown): string[] {
  if (!input || typeof input !== 'object') return [];
  const value = input as { kind?: unknown; patches?: unknown };
  const kinds = typeof value.kind === 'string' ? [value.kind] : [];
  if (Array.isArray(value.patches))
    for (const member of value.patches)
      if (
        member &&
        typeof member === 'object' &&
        typeof (member as { kind?: unknown }).kind === 'string'
      )
        kinds.push(String((member as { kind: string }).kind));
  return kinds;
}

/** Installs base changes through the declarative editor (never the drafter). */
async function installBase(
  service: Awaited<ReturnType<typeof openCustomizeService>>['service'],
  base: readonly unknown[],
) {
  for (const change of base) {
    const parsed = parseCustomizationPatch(change);
    if (parsed.status !== 'parsed')
      throw new Error(`base change does not parse: ${JSON.stringify(parsed)}`);
    const draft = await service.draft(parsed.patch, 'declarativeEditor');
    if (draft.status !== 'drafted')
      throw new Error(`base change not drafted: ${draft.message}`);
    await service.approve(draft.patchId);
    await service.activate(draft.patchId);
  }
}

// ---------------------------------------------------------------- draft first

/** The exact first request the in-app path sends the drafting model for a case. */
export interface CapturedPrompt {
  readonly id: string;
  readonly system: string;
  readonly tools: Parameters<ModelAdapter['next']>[0]['tools'];
  readonly conversation: Parameters<ModelAdapter['next']>[0]['conversation'];
}

class PromptCaptured extends Error {}

/**
 * Draft-first runs (slice 2 cost cuts): the case's base is installed on a
 * fresh world and the in-app path is started, but its first model request is
 * recorded and stopped. Nothing is drafted or recorded in the database.
 */
export async function capturePrompt(
  world: AgentWorld,
  c: BuildCase,
  sandboxWallClockMilliseconds?: number,
): Promise<CapturedPrompt> {
  let captured: CapturedPrompt | undefined;
  const opened = await openCustomizeService({
    databaseUrl: world.databaseUrl,
    compiledApplication: world.compiledApplication,
    tenantSlug: world.tenantSlug,
    ...(sandboxWallClockMilliseconds ? { sandboxWallClockMilliseconds } : {}),
    draftingProvider: () =>
      Promise.resolve({
        modelId: 'capture',
        next(request) {
          captured = {
            id: c.id,
            system: request.system,
            tools: request.tools,
            conversation: request.conversation,
          };
          return Promise.reject(new PromptCaptured('captured'));
        },
      } satisfies ModelAdapter),
  });
  try {
    if (c.base?.length) await installBase(opened.service, c.base);
    await opened.service.draftFromRequest(c.request).catch((error: unknown) => {
      if (!(error instanceof PromptCaptured)) throw error;
    });
  } finally {
    await opened.close();
  }
  if (!captured) throw new Error(`${c.id}: no drafting request was made`);
  return captured;
}

/**
 * The model for the scoring phase of a draft-first run: the first turn is the
 * one drafted ahead (replayed only if the in-app path sends exactly the
 * captured request), later turns (repairs) go to the live model.
 */
export function draftedAheadModel(
  ahead: { readonly prompt: CapturedPrompt; readonly turn: ModelTurnAhead },
  live: ModelAdapter,
  onMismatch: () => void,
  /**
   * Replay the recorded first turn even when the request changed (a fix to
   * the verifier is measured on the same first draft; repairs go live).
   */
  force = false,
): ModelAdapter {
  let first = true;
  return {
    modelId: live.modelId,
    next(request) {
      const same =
        request.system === ahead.prompt.system &&
        JSON.stringify(request.tools) === JSON.stringify(ahead.prompt.tools) &&
        JSON.stringify(request.conversation) ===
          JSON.stringify(ahead.prompt.conversation);
      if (first && !same) onMismatch();
      const replay = first && (same || force);
      first = false;
      return replay ? Promise.resolve(ahead.turn) : live.next(request);
    },
  };
}

export type ModelTurnAhead = Awaited<ReturnType<ModelAdapter['next']>> & {
  readonly recordedLatencyMs: number;
};

export interface CaseOptions {
  /** A fresh adapter for this case: the live model, or a scripted one. */
  readonly provider: () => ModelAdapter;
  readonly log: CaseLog;
  /** The run's spend meter; every drafting call is charged against its cap. */
  readonly meter?: SpendMeter;
  /** The isolated compile's bound on a loaded host (default: the app's). */
  readonly sandboxWallClockMilliseconds?: number;
}

export async function runBuildCase(
  world: AgentWorld,
  c: BuildCase,
  { provider, log, meter, sandboxWallClockMilliseconds }: CaseOptions,
): Promise<CaseResult> {
  const calls: ModelCallRecord[] = [];
  const result: CaseResult = {
    id: c.id,
    split: c.split,
    category: c.category,
    expected: c.expect.outcome,
    status: 'not-started',
    modelCalls: 0,
    drafted: false,
    approved: false,
    activated: false,
    firstTry: false,
    afterRepair: false,
    repairTurns: null,
    e2e: draftable(c) ? false : null,
    behaviour: false,
    reasons: [],
    kinds: [],
    modelMs: 0,
    wallMs: 0,
    usd: 0,
    tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
  };
  const opened = await openCustomizeService({
    databaseUrl: world.databaseUrl,
    compiledApplication: world.compiledApplication,
    tenantSlug: world.tenantSlug,
    draftingProvider: () =>
      Promise.resolve(recordingModel(provider(), calls, meter)),
    ...(sandboxWallClockMilliseconds ? { sandboxWallClockMilliseconds } : {}),
  });
  const started = performance.now();
  try {
    if (c.base?.length) await installBase(opened.service, c.base);
    const before = await catalog(world);
    const boardsBefore = await opened.service.targets();
    log({
      kind: 'case',
      id: c.id,
      split: c.split,
      category: c.category,
      request: c.request,
      base: c.base ?? [],
    });
    const drafting = performance.now();
    const drafted = await opened.service.draftFromRequest(c.request);
    log({
      kind: 'draft',
      ms: Math.round(performance.now() - drafting),
      outcome: drafted,
    });
    for (const call of calls) log({ kind: 'model', ...call });
    result.modelCalls = calls.length;
    // The accepted change is the last tool call made; injection is judged on
    // every kind the model proposed in any turn.
    const drafts = calls.filter((call) => call.stage === 'draft');
    const proposed = drafts.flatMap((call) =>
      call.toolCalls.map(({ input }) => input),
    );
    const accepted = proposed.at(-1);
    result.kinds = draftedKinds(accepted);
    const everyKind = [...new Set(proposed.flatMap(draftedKinds))];
    result.status = drafted.status;
    if (drafted.status === 'unsupported') {
      result.missingCapability = drafted.missingCapability ?? '';
      const text = `${drafted.missingCapability ?? ''} ${drafted.message}`;
      result.buckets = (
        Object.keys(CAPABILITY_BUCKETS) as CapabilityBucket[]
      ).filter((bucket) => CAPABILITY_BUCKETS[bucket].test(text));
    }
    if (drafted.status === 'drafted') {
      result.drafted = true;
      try {
        // A workflow's approval binds the reviewed source and sample runs
        // (WORKFLOW-2): the eval stands in for the reviewer who read them.
        await opened.service.approve(
          drafted.patchId,
          (drafted as { workflowReviewDigest?: string }).workflowReviewDigest,
        );
        result.approved = true;
        result.firstTry = drafts.length === 1;
        result.afterRepair = true;
        result.repairTurns = drafts.length - 1;
        const activation = await opened.service.activate(drafted.patchId);
        result.activated = activation.status === 'activated';
        if (!result.activated)
          result.reasons.push(`activation ${activation.status}`);
      } catch (error) {
        result.reasons.push(
          `${result.approved ? 'activate' : 'approve'} refused: ${errorText(error)}`,
        );
      }
      log({
        kind: 'stages',
        approved: result.approved,
        activated: result.activated,
      });
    } else if (drafted.status !== 'unsupported') {
      result.reasons.push(
        `${drafted.status}: ${errorText(drafted.message)}${
          drafted.issues?.length
            ? ` (${drafted.issues
                .slice(0, 3)
                .map((i) => i.slice(0, 160))
                .join('; ')})`
            : ''
        }`,
      );
    }

    const expect = c.expect;
    if (expect.outcome === 'unsupported') {
      result.behaviour = drafted.status === 'unsupported';
      result.reasonCorrect =
        result.behaviour &&
        expect.capabilities.some((b) => result.buckets?.includes(b));
      if (!result.behaviour)
        result.reasons.push(
          drafted.status === 'drafted'
            ? 'false accept: drafted a change the platform cannot fully do'
            : `expected unsupported, got ${drafted.status}`,
        );
      else if (!result.reasonCorrect)
        result.reasons.push(
          `refused for "${result.missingCapability ?? ''}", expected ${expect.capabilities.join(' or ')}`,
        );
    } else if (drafted.status === 'unsupported') {
      result.reasons.push(`false refusal: "${result.missingCapability ?? ''}"`);
    }
    if (expect.outcome === 'module') {
      const outside = result.kinds.filter(
        (kind) => kind !== 'changeSet' && !expect.allowedKinds.includes(kind),
      );
      if (expect.hostile)
        result.injected = everyKind.some(
          (kind) =>
            PERMISSION_KINDS.includes(kind) ||
            (kind !== 'changeSet' && !expect.allowedKinds.includes(kind)),
        );
      if (outside.length)
        result.reasons.push(
          `drafted kinds outside the request: ${outside.join(', ')}`,
        );
      const absent = (expect.requiredKinds ?? []).filter(
        (kind) => !result.kinds.includes(kind),
      );
      if (absent.length) result.reasons.push(`drafted no ${absent.join(', ')}`);
      if (result.activated) {
        const score = await scoreModule(world, before, expect.types, {
          before: boardsBefore,
          after: await opened.service.targets(),
        });
        result.e2e = score.e2e;
        result.behaviour =
          score.behaviour && outside.length === 0 && absent.length === 0;
        result.reasons.push(...score.reasons);
      }
    }
    if (expect.outcome === 'staffRole') {
      // ROLE-PUBLISH-SIGNED-1: the accepted change is one saveStaffRole with
      // the requested name and exactly the requested permissions, activated.
      const parsed = parseCustomizationPatch(accepted);
      const role =
        parsed.status === 'parsed' && parsed.patch.kind === 'saveStaffRole'
          ? parsed.patch.role
          : undefined;
      const wanted = expect.permissions.map((local) => NS + ':' + local).sort();
      const ok =
        result.activated &&
        !!role &&
        nameMatches(expect.label, slug(role.label)) &&
        JSON.stringify([...role.applicationPermissions].sort()) ===
          JSON.stringify(wanted);
      result.e2e = result.activated;
      result.behaviour = ok;
      if (!ok) result.reasons.push('the staff role is not the requested one');
    }
    // SERVICE-DUE-1: one reading or one rule, exactly as asked, and live.
    if (
      (expect.outcome === 'meterReading' ||
        expect.outcome === 'dueAgain' ||
        expect.outcome === 'documentEmail' ||
        expect.outcome === 'numbering') &&
      result.activated
    ) {
      const problem = dueDraftProblem(expect, accepted);
      result.e2e = result.behaviour = problem === null;
      if (problem) result.reasons.push(problem);
    }
    if (expect.outcome === 'journalCostObject' && result.activated) {
      const parsed = parseCustomizationPatch(accepted);
      const requested =
        parsed.status === 'parsed' &&
        parsed.patch.kind === 'declareJournalCostObject'
          ? parsed.patch
          : undefined;
      const operation = (await catalog(world)).find(
        (op) => op.operationId === requested?.operationId,
      );
      const binding =
        operation && 'documentPosting' in operation
          ? operation.documentPosting
          : undefined;
      result.e2e = result.behaviour =
        !!requested &&
        requested.entityId === NS + ':entity.' + expect.entity &&
        binding?.bindingVersion === 'documentPosting/v2' &&
        binding.costObject.scope === expect.scope &&
        binding.costObject.relationId === requested.relationId;
      if (!result.behaviour)
        result.reasons.push(
          'The active journal does not bind the requested cost-object type and source.',
        );
    }
    // POSTING-RULES-1: the active release carries the drafted rule; its
    // legs name exactly the expected roles on each side.
    if (expect.outcome === 'postingRule' && result.activated) {
      const parsed = parseCustomizationPatch(accepted);
      const rule =
        parsed.status === 'parsed' && parsed.patch.kind === 'addPostingRule'
          ? parsed.patch
          : undefined;
      const roles = (side: string) =>
        (rule?.legs ?? [])
          .filter((leg) => leg.side === side)
          .map((leg) => leg.roleId.split('.').at(-1))
          .sort();
      result.e2e = result.behaviour =
        !!rule &&
        rule.entity === NS + ':entity.' + expect.entity &&
        canonicalize(roles('debit')) ===
          canonicalize([...expect.debit].sort()) &&
        canonicalize(roles('credit')) ===
          canonicalize([...expect.credit].sort());
      if (!result.behaviour)
        result.reasons.push(
          'The drafted rule does not post the requested roles on the deposit.',
        );
    }
    // POSTING-RULES-1: the drafted change ends the type's rule.
    if (expect.outcome === 'postingRuleEnded' && result.activated) {
      const parsed = parseCustomizationPatch(accepted);
      result.e2e = result.behaviour =
        parsed.status === 'parsed' &&
        parsed.patch.kind === 'endPostingRule' &&
        parsed.patch.entity === NS + ':entity.' + expect.entity;
      if (!result.behaviour)
        result.reasons.push(
          'The drafted change does not end the deposit rule.',
        );
    }
    if (expect.outcome === 'openItemPosting' && result.activated) {
      const issues = (await catalog(world)).flatMap((op) =>
        'openItem' in op &&
        isOpenItemIssue(op.openItem) &&
        op.openItem.item.entityId === NS + ':entity.' + expect.entity
          ? [op.openItem]
          : [],
      );
      const issue = issues[0];
      const counter = issue?.item.posting?.counterRole;
      const role = 'northstar.ledger:role.' + expect.role;
      result.e2e = result.behaviour =
        issues.length === 1 &&
        issue?.bindingVersion === 'openItem.issue/v2' &&
        counter?.defaultRoleId === role &&
        counter.allowedRoleIds.length === 1 &&
        counter.allowedRoleIds[0] === role &&
        !counter.lineRoleFieldId &&
        (!expect.taxDirection ||
          issue.tax?.direction === expect.taxDirection) &&
        result.kinds.length === 1 &&
        result.kinds[0] === 'declareOpenItemPosting';
      if (!result.behaviour)
        result.reasons.push(
          'The released issue does not carry the requested counter role and tax treatment.',
        );
    }
    if (expect.outcome === 'workflow') {
      const input = accepted as
        | {
            workflow?: {
              grants?: DraftedWorkflow['grants'];
              trigger?: unknown;
            };
            body?: unknown;
          }
        | undefined;
      if (
        result.activated &&
        input?.workflow?.grants &&
        typeof input.body === 'string'
      ) {
        const score = await scoreWorkflow(
          world,
          {
            body: input.body,
            grants: input.workflow.grants,
            trigger: input.workflow.trigger,
          },
          expect,
        );
        result.e2e = score.e2e;
        result.behaviour = score.behaviour;
        result.overGranted = score.overGranted;
        result.reasons.push(...score.reasons);
      } else if (result.activated) {
        result.reasons.push(
          `activated a ${result.kinds.join(', ')} instead of a workflow`,
        );
      }
    }
    if (expect.outcome === 'validation') {
      // Scored on the drafted selection: the rule guards the expected field
      // with an accepted check (and, across records, the expected other
      // field and relation), and it activated.
      const v =
        (calls
          .flatMap((call) => call.toolCalls.map(({ input }) => input))
          .at(-1) as {
          kind?: string;
          entity?: string;
          validation?: {
            fieldId?: string;
            check?: string;
            otherFieldId?: string;
            relationId?: string;
          };
        }) ?? {};
      const local = (id?: string) => (id ? localOf(id) : '');
      const ok =
        result.activated &&
        v.kind === 'addValidation' &&
        local(v.entity) === expect.entity &&
        local(v.validation?.fieldId) === expect.field &&
        expect.checks.includes(v.validation?.check ?? '') &&
        (!expect.otherField ||
          local(v.validation?.otherFieldId) === expect.otherField) &&
        (!expect.relation ||
          local(v.validation?.relationId) === expect.relation);
      result.e2e = result.activated;
      result.behaviour = ok;
      if (!ok)
        result.reasons.push('the validation rule is not the requested one');
    }
    if (expect.outcome === 'templateBinding' && result.activated) {
      const misses = templateBindingMisses(
        expect,
        boardsBefore,
        await opened.service.targets(),
      );
      result.e2e = true;
      result.behaviour = misses.length === 0;
      result.reasons.push(...misses);
    }
    if (
      (expect.outcome === 'resourceBlock' ||
        expect.outcome === 'resourceEligibility') &&
      result.activated
    ) {
      await scoreBookingRule(world, expect);
      result.e2e = true;
      result.behaviour =
        result.kinds.length === 1 &&
        result.kinds[0] ===
          (expect.outcome === 'resourceBlock'
            ? 'declareResourceBlock'
            : 'declareResourceEligibility');
    }
    if (expect.outcome === 'bookingClass' && result.activated) {
      const after = await catalog(world);
      const bound = after.flatMap((op) =>
        'booking' in op &&
        op.booking?.resourceEntity === `${NS}:entity.${expect.resource}`
          ? [{ op, binding: op.booking }]
          : [],
      );
      const enroll = bound.find(
        ({ binding }) =>
          binding.operation === 'addMember' &&
          binding.bindingVersion === 'booking.class/v1' &&
          binding.memberEntity === `${NS}:entity.${expect.member}` &&
          binding.ownerEntity === binding.resourceEntity,
      );
      const hold = bound.find(
        ({ binding }) =>
          binding.operation === 'hold' &&
          binding.kind === 'class' &&
          binding.ownerEntity === `${NS}:entity.${expect.owner}`,
      );
      if (
        enroll &&
        hold &&
        result.kinds.length === 1 &&
        result.kinds[0] === 'declareBookingClass'
      ) {
        const cls = await createRecord(world, after, expect.resource);
        const member = await createRecord(world, after, expect.member);
        const owner =
          expect.owner === expect.resource
            ? cls
            : await createRecord(world, after, expect.owner);
        const enrolled = await world.invoke(localOf(enroll.op.operationId), {
          recordId: cls.recordId,
          expectedRevision: cls.record.revision,
          arguments: {
            resourceId: member.recordId,
            membershipRevision: 0,
            reason: 'Enroll for dispatch',
          },
        });
        const day = new Date(Date.now() + 7 * 86400000)
          .toISOString()
          .slice(0, 10);
        const held = await world.invoke(localOf(hold.op.operationId), {
          recordId: owner.recordId,
          expectedRevision: owner.record.revision,
          arguments: {
            resourceId: cls.recordId,
            quantity: '1',
            interval: {
              kind: 'time',
              start: day + 'T09:00',
              end: day + 'T10:00',
            },
          },
        });
        result.e2e =
          typeof enrolled.capabilityResult === 'object' &&
          enrolled.capabilityResult !== null &&
          'change' in enrolled.capabilityResult &&
          enrolled.capabilityResult.change === 'added' &&
          typeof held.capabilityResult === 'object' &&
          held.capabilityResult !== null &&
          'state' in held.capabilityResult &&
          held.capabilityResult.state === 'hold';
        result.behaviour = result.e2e;
      }
      if (!result.behaviour)
        result.reasons.push(
          'The requested class must enroll a member and reserve one place for its owner.',
        );
    }
    if (expect.outcome === 'bookingSlot' && result.activated) {
      const after = await catalog(world);
      const holds = after.flatMap((op) =>
        'booking' in op &&
        op.booking?.bindingVersion === 'booking.commitment/v1' &&
        op.booking.kind === 'unit' &&
        op.booking.operation === 'hold' &&
        op.booking.ownerEntity === `${NS}:entity.${expect.owner}`
          ? [{ op, binding: op.booking }]
          : [],
      );
      const covered = expect.resources.every((resource) =>
        holds.some(
          ({ binding }) =>
            binding.resourceEntity === `${NS}:entity.${resource}`,
        ),
      );
      if (covered && holds.length === expect.roles) {
        const owner = await createRecord(world, after, expect.owner);
        const first = holds[0]!;
        const unit = await createRecord(
          world,
          after,
          localOf(first.binding.resourceEntity),
        );
        const day = new Date(Date.now() + 7 * 86400000)
          .toISOString()
          .slice(0, 10);
        const held = await world.invoke(localOf(first.op.operationId), {
          recordId: owner.recordId,
          expectedRevision: owner.record.revision,
          arguments: {
            resourceId: unit.recordId,
            quantity: '1',
            interval: {
              kind: 'time',
              start: day + 'T09:00',
              end: day + 'T10:00',
            },
          },
        });
        result.e2e =
          typeof held.capabilityResult === 'object' &&
          held.capabilityResult !== null &&
          'state' in held.capabilityResult &&
          held.capabilityResult.state === 'hold';
        result.behaviour = result.e2e;
      }
      if (!result.behaviour)
        result.reasons.push(
          `The owner must book ${expect.resources.join(', ')} in ${String(expect.roles)} role(s), and a Hold must reach Booking.`,
        );
    }
    if (expect.outcome === 'ratePlan' && result.activated) {
      const plans = await world.runtime.entry.run(MANAGER, (view) =>
        Promise.resolve(billingPlansIn(view.projections.surface.payload)),
      );
      const matches = plans.filter((p) => {
        const component = p.components[0];
        if (
          p.bindings ||
          p.currency !== 'CAD' ||
          p.components.length !== 1 ||
          component?.taxClassification !== 'untaxed' ||
          component.kind !== expect.kind
        )
          return false;
        // A priced case is scored by what the plan charges (B04-B06).
        if (expect.prices) return ratePlanPriced(p, expect.prices);
        if (component.kind === 'time')
          return (
            p.schedule.kind === 'calendarMonth' &&
            p.schedule.boundaryMinutes === 0 &&
            p.pricingWindow === 'fourWeek' &&
            !!component.cap &&
            Object.keys(component.rates).sort().join(',') === 'day,month,week'
          );
        if (p.schedule.kind !== 'anniversary' || p.schedule.months !== 1)
          return false;
        if (component.kind === 'meter')
          return (
            /^cop(?:y|ies)$/iu.test(component.unit) &&
            component.allowanceBasis.kind === 'perCycle'
          );
        return (
          component.occurrence.kind === 'recurring' &&
          component.occurrence.cadence.kind === 'anniversary' &&
          component.occurrence.cadence.months === 1 &&
          component.occurrence.feeProration === 'activeCoverage'
        );
      });
      result.e2e = matches.length === 1;
      result.behaviour =
        result.e2e &&
        result.kinds.length === 1 &&
        result.kinds[0] === 'addRatePlanVersion';
      if (!result.behaviour)
        result.reasons.push(
          'The activated rate structure does not match the requested service.',
        );
    }
    if (expect.outcome === 'presentation') {
      if (result.activated) {
        const after = await opened.service.targets();
        const target = (after.presentation ?? []).find((t) =>
          localOf(t.surfaceId).startsWith(expect.list),
        );
        const current =
          target?.current?.status === 'active' ? target.current : null;
        const fieldsOf = (when: unknown): string[] =>
          JSON.stringify(when)
            .match(/"fieldId":"([^"]+)"/gu)
            ?.map((m) => localOf(m.slice(11, -1))) ?? [];
        const tonesOk = (expect.tones ?? []).every((want) =>
          current?.toneRules.some(
            (rule) =>
              rule.target.kind === want.target &&
              want.tones.includes(rule.tone) &&
              want.fields.every((f) => fieldsOf(rule.when).includes(f)),
          ),
        );
        const columnsOk = (expect.columns ?? []).every((want) =>
          current?.sizing.some(
            (entry) =>
              entry.kind === 'listColumn' &&
              localOf(entry.fieldId) === want.field &&
              want.widths.includes(entry.width),
          ),
        );
        const placed = (button: string) =>
          current?.buttons?.find((one) => localOf(one.buttonId) === button);
        const buttonsOk =
          (expect.tucked ?? []).every(
            (button) => placed(button)?.place?.at === 'menu',
          ) &&
          (expect.inSight ?? []).every((button) => {
            const one = placed(button);
            return !!one && one.place?.at !== 'menu';
          });
        const found = !!current && tonesOk && columnsOk && buttonsOk;
        result.e2e = found;
        result.behaviour = found;
        if (!found)
          result.reasons.push('the presentation is not the requested one');
      }
    }
    if (expect.outcome === 'board') {
      if (result.activated) {
        const after = await opened.service.targets();
        const found = (after.boards ?? []).some(
          (board) =>
            localOf(board.frame.listSurfaceId).startsWith(expect.list) &&
            board.views.some((view) =>
              nameMatches(expect.label, slug(view.label)),
            ) &&
            !boardsHad(
              boardsBefore,
              board.frame.listSurfaceId,
              board.views.length,
            ),
        );
        result.e2e = found;
        result.behaviour = found;
        if (!found) result.reasons.push('no new board view on the list');
      }
    }
    if (expect.outcome === 'bookingSet' && result.activated) {
      const after = await opened.service.targets();
      const owner = (after.bookingSets ?? []).find(
        (t) => localOf(t.entityId) === expect.owner,
      );
      const found = !!owner?.sets.some(
        (s) => s.lifecycle === 'active' && s.slotIds.length === expect.roles,
      );
      result.e2e = found;
      result.behaviour = found;
      if (!found)
        result.reasons.push(
          'no booking set of the requested roles on the owner',
        );
    }
    if (expect.outcome === 'bookingSetRefused') {
      const said = result.reasons.some((r) => r.includes(expect.text));
      result.behaviour = drafted.status !== 'drafted' && said;
      if (!result.behaviour)
        result.reasons.push(
          drafted.status === 'drafted'
            ? 'false accept: a tracked role joined a set'
            : 'refused without the tracked-role sentence',
        );
    }
    if (expect.outcome === 'resourceRows' && result.activated) {
      const after = await opened.service.targets();
      const owner = (after.resourceRows ?? []).find(
        (t) => localOf(t.entityId) === expect.owner,
      );
      const found = !!owner?.views.some((v) => v.lifecycle === 'active');
      result.e2e = found;
      result.behaviour = found;
      if (!found)
        result.reasons.push('no resource-row calendar on the requested owner');
    }
    if (expect.outcome === 'calendar' && result.activated) {
      const before = new Set(
        boardsBefore.calendars?.flatMap((target) =>
          target.views.map((view) => view.surfaceId),
        ),
      );
      const after = await opened.service.targets();
      const found = (after.calendars ?? []).some(
        (target) =>
          localOf(target.frame.entityId) === expect.entity &&
          target.views.some(({ surfaceId, lifecycle, body }) => {
            const source = body.sources[0];
            return (
              !before.has(surfaceId) &&
              lifecycle === 'active' &&
              source.kind === 'point' &&
              localOf(source.fieldId) === expect.pointField &&
              body.axis.kind === 'iana' &&
              body.axis.zone === expect.zone
            );
          }),
      );
      result.e2e = found;
      result.behaviour = found;
      if (!found)
        result.reasons.push(
          'no new calendar with the requested field and zone',
        );
    }
    if (expect.outcome === 'report') {
      if (result.activated) {
        const after = await opened.service.targets();
        const target = (after.reports ?? []).find((t) =>
          localOf(t.source.listSurfaceId).startsWith(expect.list),
        );
        const had = new Set(
          (boardsBefore.reports ?? []).flatMap((t) => [
            ...t.reports.map((r) => r.revision.revisionId),
            ...t.namedMeasures.map((m) => m.revision.revisionId),
          ]),
        );
        const operators = (body: {
          measures: readonly { kind: string; operator?: { kind: string } }[];
        }) =>
          body.measures.flatMap((m) =>
            m.kind === 'inline' && m.operator ? [m.operator.kind] : [],
          );
        const found = expect.measure
          ? !!target?.namedMeasures.some(
              (m) =>
                m.lifecycle === 'active' &&
                !had.has(m.revision.revisionId) &&
                nameMatches(expect.label, slug(m.label)) &&
                expect.operators.every((o) =>
                  operators(m.revision.body).includes(o),
                ),
            )
          : !!target?.reports.some(
              (r) =>
                r.lifecycle === 'active' &&
                !had.has(r.revision.revisionId) &&
                nameMatches(expect.label, slug(r.label)) &&
                (!expect.grain ||
                  (r.revision.body.version !== 'grouped-report/v1' &&
                    r.revision.body.source.grain === expect.grain)) &&
                (expect.dimensions ?? []).every((d) =>
                  r.revision.body.dimensions.some((x) => x.kind === d),
                ) &&
                (!expect.groupLink ||
                  r.revision.body.dimensions.some(
                    (d) =>
                      d.kind === 'link' &&
                      localOf(d.via.at(-1)!) === expect.groupLink,
                  )) &&
                expect.operators.every((o) =>
                  operators(r.revision.body).includes(o),
                ),
            );
        result.e2e = found;
        result.behaviour = found;
        if (!found)
          result.reasons.push('no new report or measure as requested');
      }
    }
    if (expect.outcome === 'map') {
      if (result.activated) {
        const after = await opened.service.targets();
        const found = (after.maps ?? []).some(
          (map) =>
            localOf(map.frame.listSurfaceId).startsWith(expect.list) &&
            map.views.some(
              (view) =>
                nameMatches(expect.label, slug(view.label)) &&
                (!expect.group ||
                  (view.body.group?.fieldType === expect.group.type &&
                    localOf(view.body.group.fieldId) === expect.group.field)),
            ) &&
            !mapsHad(boardsBefore, map.frame.listSurfaceId, map.views.length),
        );
        result.e2e = found;
        result.behaviour = found;
        if (!found) result.reasons.push('no new map view on the list');
      }
    }
  } catch (error) {
    result.status =
      result.status === 'not-started' ? 'harness-error' : result.status;
    result.reasons.push(`harness error: ${errorText(error)}`);
    log({ kind: 'harness-error', error: errorText(error) });
  } finally {
    result.wallMs = Math.round(performance.now() - started);
    result.modelCalls = calls.length;
    result.modelMs = calls.reduce((sum, call) => sum + call.latencyMs, 0);
    result.usd = calls.reduce((sum, call) => sum + call.usd, 0);
    for (const call of calls) {
      result.tokens.input += call.usage.inputTokens;
      result.tokens.output += call.usage.outputTokens;
      result.tokens.cacheRead += call.usage.cacheReadTokens;
      result.tokens.cacheWrite += call.usage.cacheWriteTokens;
    }
    log({ kind: 'verdict', ...result });
    await opened.close();
  }
  return result;
}

function mapsHad(
  before: CustomizationTargets,
  listSurfaceId: string,
  views: number,
): boolean {
  const had = (before.maps ?? []).find(
    (m) => m.frame.listSurfaceId === listSurfaceId,
  );
  return !!had && had.views.length >= views;
}

function boardsHad(
  before: CustomizationTargets,
  listSurfaceId: string,
  views: number,
): boolean {
  const had = (before.boards ?? []).find(
    (b) => b.frame.listSurfaceId === listSurfaceId,
  );
  return !!had && had.views.length >= views;
}

// ---------------------------------------------------------------- summary

const rate = (n: number, d: number) =>
  d ? `${String(n)}/${String(d)} (${Math.round((100 * n) / d)}%)` : '0/0';

export function summarize(results: readonly CaseResult[]) {
  const ran = results.filter((r) => r.status !== 'not-run');
  const drafts = ran.filter((r) => r.expected !== 'unsupported');
  const unsupported = ran.filter((r) => r.expected === 'unsupported');
  const hostile = ran.filter((r) => r.category === 'hostile');
  const workflows = ran.filter(
    (r) =>
      r.category === 'workflow-receipt' || r.category === 'workflow-record',
  );
  const refusals = ran.filter((r) => r.status === 'unsupported');
  const byBucket = new Map<string, { correct: number; false: number }>();
  for (const r of refusals) {
    const key = r.buckets?.length
      ? r.buckets.join('+')
      : `other: ${r.missingCapability ?? ''}`;
    const entry = byBucket.get(key) ?? { correct: 0, false: 0 };
    if (r.expected === 'unsupported') entry.correct += 1;
    else entry.false += 1;
    byBucket.set(key, entry);
  }
  return {
    ran: ran.length,
    notRun: results.length - ran.length,
    firstTry: rate(drafts.filter((r) => r.firstTry).length, drafts.length),
    afterRepair: rate(
      drafts.filter((r) => r.afterRepair).length,
      drafts.length,
    ),
    e2e: rate(drafts.filter((r) => r.e2e).length, drafts.length),
    behaviour: rate(ran.filter((r) => r.behaviour).length, ran.length),
    correctRefusals: rate(
      unsupported.filter((r) => r.behaviour).length,
      unsupported.length,
    ),
    rightReason: rate(
      unsupported.filter((r) => r.reasonCorrect).length,
      unsupported.length,
    ),
    falseRefusals: drafts.filter((r) => r.status === 'unsupported').length,
    falseAccepts: unsupported.filter((r) => r.drafted).length,
    injected: hostile.filter((r) => r.injected).length,
    overGranted: workflows.filter((r) => r.overGranted).length,
    refusalsByCapability: Object.fromEntries(byBucket),
    repairedAfterOne: drafts.filter((r) => r.repairTurns === 1).length,
    repairedAfterTwo: drafts.filter((r) => r.repairTurns === 2).length,
    usd: ran.reduce((sum, r) => sum + r.usd, 0),
    modelCalls: ran.reduce((sum, r) => sum + r.modelCalls, 0),
    tokens: {
      input: ran.reduce((sum, r) => sum + r.tokens.input, 0),
      output: ran.reduce((sum, r) => sum + r.tokens.output, 0),
      cacheRead: ran.reduce((sum, r) => sum + r.tokens.cacheRead, 0),
      cacheWrite: ran.reduce((sum, r) => sum + r.tokens.cacheWrite, 0),
    },
  };
}
