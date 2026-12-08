import { createHash } from 'node:crypto';
import {
  CanonicalIdSchema,
  VIEWER_NAME_TOKEN,
  WORK_LOG_BINDING_VERSION,
  WORK_LOG_CAPABILITY,
  WORK_LOG_READ_BINDING,
  WORK_LOG_READ_CAPABILITY,
  WorkLogRulesSchema,
  canonicalize,
  duplicateWorkLogKinds,
} from '@north-star/canonical-model';
import { z } from 'zod';
import { recordComposition } from './apply/editor.js';
import {
  RECORD_ACTION_DISPLAY_LIMIT,
  isTenantId,
  localOf,
  nextOrder,
  slug,
} from './apply/shared.js';
import type { CustomizationPatch, SingleCustomizationPatch } from './patch.js';

/**
 * WORK-LOG slice 1 (docs/design-notes/WORK-LOG.md §5.1, §6.2): the Customize
 * member that puts a work log on a company-owned record type built in
 * Customize. `addWorkLog` writes the block: the add operation (with the
 * business's rules on its binding, amendment 13), the write permission, the
 * log read and its permission, and the Add log entry Task. IDs are derived
 * once at draft and recorded in choices, so replay never re-derives them.
 * Slice 1 has no correct or withdraw and no photos: those choices are null
 * and nothing is stored that nobody chose (amendment 1).
 */
const id: z.ZodType<string, string> = CanonicalIdSchema;

const workLogChoices = z.strictObject({
  /** The section heading. */
  label: z.string().min(1).max(40),
  operationIds: z.strictObject({ add: id, correct: id.nullable() }),
  taskIds: z.strictObject({
    add: id,
    correct: id.nullable(),
    withdraw: id.nullable(),
  }),
  entries: z.strictObject({ queryId: id, readPermission: id }),
  permissions: z.strictObject({ write: id, correct: id.nullable() }),
  /** Always explicit; there is no default in code. */
  rules: WorkLogRulesSchema,
});
export type WorkLogChoices = z.infer<typeof workLogChoices>;

export const WorkLogPatch = z.strictObject({
  kind: z.literal('addWorkLog'),
  entityId: id,
  /** `ns:worklog.<own>`; permanent. */
  blockId: id,
  /** `ns:revision.wl_<sha256(['worklog.block/v1', blockId, choices])>`. */
  revision: id,
  choices: workLogChoices,
});
export type WorkLogPatch = z.infer<typeof WorkLogPatch>;

/**
 * What the Customize form offers before the owner answers (Q1, Q2): a
 * suggestion held in the form, never stored until the owner saves.
 */
export const SUGGESTED_WORK_LOG_CHOICES = Object.freeze({
  categories: {
    required: false,
    labels: ['Found', 'Did', 'Next'],
  },
  writers: 'permitted',
} as const);

export interface WorkLogDraftInput {
  readonly entityId: string;
  readonly label?: string | undefined;
  /** null: entries have no kind. */
  readonly categories: {
    readonly required: boolean;
    readonly labels: readonly string[];
  } | null;
  readonly writers: 'permitted' | 'permittedLinkedWorkers';
}

/** The plain refusal sentences (§5.1), with the type's label filled in. */
export const WORK_LOG_SENTENCES = {
  notOffered: 'A work log needs a company-owned record type you built.',
  declared: '{Type} already has a work log.',
  pageFull:
    'The {Type} page already shows {count} actions; a work log needs 1 more.',
  stale:
    'This change was drafted against an older version of {Type}; draft it again.',
  taken: '{Type} already has a work log this change did not create.',
  later: 'Corrections and photos are not available in the work log yet.',
  capability:
    'This app already declares a work log in a way this change cannot reuse.',
  categories:
    'Work log kinds must be one to eight different names of up to 24 characters.',
  sameKind:
    'The kinds "{A}" and "{B}" would be stored the same way. Give them different names.',
} as const;
export type WorkLogRefusal = keyof typeof WORK_LOG_SENTENCES;
export function workLogMessage(
  cause: WorkLogRefusal,
  words: Readonly<Record<string, string>> = {},
): string {
  let text: string = WORK_LOG_SENTENCES[cause];
  for (const [key, value] of Object.entries(words))
    text = text.replaceAll('{' + key + '}', value);
  return text;
}

type Row = Record<string, unknown>;
type Catalog = {
  entities: readonly Row[];
  queries: readonly Row[];
  permissions?: readonly Row[] | undefined;
  operations?: readonly Row[] | undefined;
  surfaces?: readonly Row[] | undefined;
  relations?: readonly Row[] | undefined;
};
const active = (row: Row) => row.lifecycle !== 'retired';
const ref = (kind: string, targetId: string) => ({
  kind,
  targetId,
  schemaVersion: 'v6',
});
const target = (value: unknown) =>
  typeof value === 'object' && value !== null
    ? (value as Row).targetId
    : undefined;
function digest(value: unknown) {
  return createHash('sha256').update(canonicalize(value)).digest('hex');
}
const ns = (entityId: string) => entityId.split(':')[0]!;

/** Every ID a block on `entityId` uses. */
export function workLogIds(entityId: string) {
  const own = localOf(entityId);
  const at = (kind: string, suffix = '') =>
    ns(entityId) + ':' + kind + '.' + own + suffix;
  return {
    blockId: at('worklog'),
    operationIds: { add: at('operation', '_log_add'), correct: null },
    taskIds: { add: at('action', '_log_add'), correct: null, withdraw: null },
    entries: {
      queryId: at('query', '_work_log'),
      readPermission: at('permission', '_work_log'),
    },
    permissions: { write: at('permission', '_log_write'), correct: null },
    /** Not recorded in choices: fixed by the query ID. */
    metricId: at('metric', '_work_log'),
    steps: { add: at('step', '_log_add') },
    bodyInput: at('input', '_log_body'),
    kindInput: at('input', '_log_kind'),
    categoryId: (label: string) => at('category', '_' + slug(label)),
    /** The type's own Customize-built members the block reads. */
    get: at('query', '_get'),
    read: at('permission', '_read'),
    update: at('permission', '_update'),
    page: at('surface', '_detail'),
  };
}

export function workLogRevision(blockId: string, choices: WorkLogChoices) {
  return (
    ns(blockId) +
    ':revision.wl_' +
    digest(['worklog.block/v1', blockId, choices])
  );
}

const labelOf = (source: Catalog, entityId: string) =>
  String(
    source.entities.find((e) => e.entityId === entityId)?.label ?? entityId,
  );

/** The pieces a block needs on its record type, or null when not offered. */
function blockHost(source: Catalog, entityId: string) {
  const entity = source.entities.find(
    (e) => e.entityId === entityId && active(e),
  );
  const ids = workLogIds(entityId);
  const isLine = (source.relations ?? []).some(
    (r) =>
      r.ownership === 'parentScopedChild' &&
      target(r.sourceEntity) === entityId,
  );
  const get = source.queries.find(
    (q) =>
      q.queryId === ids.get &&
      active(q) &&
      q.queryType === 'get' &&
      q.tier === 'q0' &&
      !q.readModel,
  );
  const permission = (permissionId: string, action: string) =>
    (source.permissions ?? []).find(
      (p) =>
        p.permissionId === permissionId &&
        active(p) &&
        p.action === action &&
        target(p.resource) === entityId,
    );
  const read = permission(ids.read, 'read');
  const update = permission(ids.update, 'update');
  const page = (source.surfaces ?? []).find(
    (s) => s.surfaceId === ids.page && s.surfaceRole === 'record' && active(s),
  );
  if (
    !entity ||
    !isTenantId(entityId) ||
    entity.companyOwnership !== 'entityOwned' ||
    isLine ||
    !get ||
    target(get.permission) !== ids.read ||
    !read ||
    !update ||
    !page
  )
    return null;
  return { entity, get, read, update, page, ids };
}

/** Whether a record type already carries a work-log block. */
function hasBlock(source: Catalog, entityId: string) {
  return (source.operations ?? []).some(
    (op) =>
      active(op) &&
      typeof op.workLog === 'object' &&
      op.workLog !== null &&
      (op.workLog as Row).entityId === entityId,
  );
}

/** Record types offered for "Add to this record type: Work log". */
export function workLogTargets(source: Catalog) {
  return source.entities.flatMap((entity) => {
    const entityId = String(entity.entityId);
    if (!blockHost(source, entityId)) return [];
    return [
      {
        entityId,
        label: String(entity.label),
        declared: hasBlock(source, entityId),
      },
    ];
  });
}
export type WorkLogTarget = ReturnType<typeof workLogTargets>[number];

const members = (chain: readonly CustomizationPatch[]) =>
  chain.flatMap((change) =>
    change.kind === 'changeSet' ? change.patches : [change],
  );

/** The rules an owner's answers draft (categories get permanent ids). */
export function workLogRulesFor(
  entityId: string,
  input: Pick<WorkLogDraftInput, 'categories' | 'writers'>,
) {
  const ids = workLogIds(entityId);
  const categories = input.categories
    ? {
        required: input.categories.required,
        options: input.categories.labels.map((label) => ({
          categoryId: ids.categoryId(label.trim()),
          label: label.trim(),
          retired: false,
        })),
      }
    : null;
  return {
    categories,
    writers: input.writers,
    corrections: null,
    photos: null,
  };
}

export function draftWorkLog(
  source: Catalog,
  input: WorkLogDraftInput,
  previousChain: readonly CustomizationPatch[] = [],
): WorkLogPatch {
  const { entityId } = input;
  if (!blockHost(source, entityId))
    throw new Error(WORK_LOG_SENTENCES.notOffered + ' (' + entityId + ')');
  const words = { Type: labelOf(source, entityId) };
  if (
    hasBlock(source, entityId) ||
    members(previousChain).some(
      (p) => p.kind === 'addWorkLog' && p.entityId === entityId,
    )
  )
    throw new Error(workLogMessage('declared', words));
  const ids = workLogIds(entityId);
  const rules = workLogRulesFor(entityId, input);
  const same = duplicateWorkLogKinds(rules.categories?.options ?? []);
  if (same)
    throw new Error(workLogMessage('sameKind', { A: same[0], B: same[1] }));
  const choices = workLogChoices.parse({
    label: input.label ?? 'Work log',
    operationIds: ids.operationIds,
    taskIds: ids.taskIds,
    entries: ids.entries,
    permissions: ids.permissions,
    rules,
  });
  return {
    kind: 'addWorkLog',
    entityId,
    blockId: ids.blockId,
    revision: workLogRevision(ids.blockId, choices),
    choices,
  };
}

export interface WorkLogProblem {
  readonly cause: WorkLogRefusal;
  readonly subject: string;
  readonly words?: Readonly<Record<string, string>>;
}

const CAPABILITIES = [
  [WORK_LOG_CAPABILITY, 'recordMutation'],
  [WORK_LOG_READ_CAPABILITY, 'read'],
] as const;

export function applyWorkLog(
  authored: Row,
  patch: WorkLogPatch,
  previous: readonly SingleCustomizationPatch[],
): WorkLogProblem | null {
  const source = authored as unknown as Catalog;
  const { entityId, choices: c } = patch;
  const words = { Type: labelOf(source, entityId) };
  const host = blockHost(source, entityId);
  if (!host) return { cause: 'notOffered', subject: entityId, words };
  if (
    hasBlock(source, entityId) ||
    previous.some((p) => p.kind === 'addWorkLog' && p.entityId === entityId)
  )
    return { cause: 'declared', subject: entityId, words };
  if (workLogRevision(patch.blockId, c) !== patch.revision)
    return { cause: 'stale', subject: patch.revision, words };
  if (
    c.rules.corrections !== null ||
    c.rules.photos !== null ||
    c.operationIds.correct !== null ||
    c.taskIds.correct !== null ||
    c.taskIds.withdraw !== null ||
    c.permissions.correct !== null
  )
    return { cause: 'later', subject: patch.blockId, words };
  const options = c.rules.categories?.options ?? [];
  if (
    c.rules.categories &&
    (new Set(options.map((o) => o.label.toLowerCase())).size !==
      options.length ||
      options.some((o) => o.label.trim() !== o.label || o.retired))
  )
    return { cause: 'categories', subject: patch.blockId, words };
  const same = duplicateWorkLogKinds(options);
  if (same)
    return {
      cause: 'sameKind',
      subject: patch.blockId,
      words: { ...words, A: same[0], B: same[1] },
    };
  const ids = host.ids;
  if (
    patch.blockId !== ids.blockId ||
    canonicalize({
      operationIds: c.operationIds,
      taskIds: c.taskIds,
      entries: c.entries,
      permissions: c.permissions,
    }) !==
      canonicalize({
        operationIds: ids.operationIds,
        taskIds: ids.taskIds,
        entries: ids.entries,
        permissions: ids.permissions,
      }) ||
    options.some((o) => o.categoryId !== ids.categoryId(o.label))
  )
    return { cause: 'stale', subject: patch.blockId, words };
  const permissions = authored.permissions as Row[];
  const queries = authored.queries as Row[];
  const operations = authored.operations as Row[];
  const taken =
    [c.permissions.write, c.entries.readPermission].find((pid) =>
      permissions.some((p) => p.permissionId === pid),
    ) ??
    (queries.some((q) => q.queryId === c.entries.queryId)
      ? c.entries.queryId
      : undefined) ??
    (operations.some((o) => o.operationId === c.operationIds.add)
      ? c.operationIds.add
      : undefined);
  if (taken) return { cause: 'taken', subject: taken, words };
  const composition = recordComposition(authored, host.page, entityId);
  const actions = composition.actions as Row[];
  if (actions.some((a) => a.actionId === c.taskIds.add))
    return { cause: 'taken', subject: c.taskIds.add, words };
  if (actions.length + 1 > RECORD_ACTION_DISPLAY_LIMIT)
    return {
      cause: 'pageFull',
      subject: ids.page,
      words: { ...words, count: String(actions.length) },
    };
  const requirements = authored.capabilityRequirements as Row[];
  for (const [capabilityId, effect] of CAPABILITIES) {
    const existing = requirements.find(
      (row) => row.capabilityId === capabilityId,
    );
    if (
      existing &&
      (!active(existing) ||
        existing.capabilityVersion !== 1 ||
        existing.supportStatus !== 'supported' ||
        !(existing.declaredEffects as string[]).includes(effect))
    )
      return { cause: 'capability', subject: capabilityId, words };
  }
  for (const [capabilityId, effect] of CAPABILITIES)
    if (!requirements.some((row) => row.capabilityId === capabilityId))
      requirements.push({
        kind: 'capabilityRequirement',
        schemaVersion: 'v6',
        capabilityId,
        capabilityVersion: 1,
        supportStatus: 'supported',
        declaredEffects: [effect],
        requiredProjections: ['operation', 'policy', 'query', 'storage'],
      });
  // The write permission is the type's edit permission under its own ID; the
  // log read is the type's read permission under its own ID. Publishing
  // grants neither; roles that hold every permission receive both.
  permissions.push(
    {
      ...host.update,
      permissionId: c.permissions.write,
      label: 'Add to ' + words.Type + ' work logs',
    },
    {
      ...host.read,
      permissionId: c.entries.readPermission,
      label: 'See ' + words.Type + ' work logs',
    },
  );
  queries.push({
    ...host.get,
    tier: 'q2',
    queryId: c.entries.queryId,
    permission: ref('permissionReference', c.entries.readPermission),
    selections: ((host.get.selections as Row[] | undefined) ?? []).map(
      (sel, i) => ({
        ...sel,
        selectionId:
          ns(entityId) +
          ':selection.' +
          localOf(entityId) +
          '_work_log_' +
          String(i),
      }),
    ),
    readModel: {
      capability: ref('capabilityReference', WORK_LOG_READ_CAPABILITY),
      binding: WORK_LOG_READ_BINDING,
      queries: { owner: ref('queryReference', ids.get) },
      resultFields: { entries: ids.metricId },
    },
  });
  operations.push({
    kind: 'operationDefinition',
    schemaVersion: 'v6',
    // The gateway requires o1 of every registered capability effect.
    tier: 'o1',
    operationId: c.operationIds.add,
    label: 'Add log entry',
    module: host.entity.module,
    permission: ref('permissionReference', c.permissions.write),
    // The read-back is the record's own get (a single record, amendment 8);
    // the log read's permission is checked in SQL and by the log read itself.
    readBack: ref('queryReference', ids.get),
    confirmation: 'none',
    effect: {
      kind: 'registeredCapabilityEffect',
      schemaVersion: 'v6',
      capability: ref('capabilityReference', WORK_LOG_CAPABILITY),
    },
    workLog: {
      bindingVersion: WORK_LOG_BINDING_VERSION,
      operation: 'add',
      blockId: patch.blockId,
      entityId,
      recordReadPermission: ids.read,
      logReadPermission: c.entries.readPermission,
      rules: c.rules,
      sectionLabel: c.label,
    },
  });
  // §6.2: the Add log entry Task. No expectedRevision: adding to the log
  // changes no record field, so two technicians never collide.
  const inputs: Row[] = [];
  const bindings: Row[] = [
    {
      path: ['recordId'],
      value: { source: 'record', field: 'recordId' },
    },
  ];
  if (c.rules.categories) {
    inputs.push({
      inputId: ids.kindInput,
      label: 'Kind',
      orderKey: 1,
      type: 'text',
      required: c.rules.categories.required,
      presentation: {
        kind: 'choice',
        options: options.map((o) => ({ value: o.categoryId, label: o.label })),
      },
    });
    bindings.push({
      path: ['arguments', 'categoryId'],
      value: { source: 'input', inputId: ids.kindInput },
    });
  }
  inputs.push({
    inputId: ids.bodyInput,
    label: 'Text',
    orderKey: 2,
    type: 'text',
    required: true,
    presentation: { kind: 'multiline' },
  });
  bindings.push({
    path: ['arguments', 'body'],
    value: { source: 'input', inputId: ids.bodyInput },
  });
  actions.push({
    actionId: c.taskIds.add,
    label: 'Add log entry as ' + VIEWER_NAME_TOKEN,
    description:
      'Write what you found, did or will do on this ' +
      words.Type +
      '. Entries are never edited or deleted.',
    orderKey: nextOrder(actions),
    conditions: [],
    inputs,
    steps: [
      {
        stepId: ids.steps.add,
        operation: ref('operationReference', c.operationIds.add),
        bindings,
      },
    ],
  });
  return null;
}

/** The categories in one plain sentence (§5.1 preview). */
function categoriesSentence(rules: z.infer<typeof WorkLogRulesSchema>): string {
  if (!rules.categories) return 'Entries have no category.';
  const names = rules.categories.options.map((o) => o.label);
  const list =
    names.length === 1
      ? names[0]!
      : names.slice(0, -1).join(', ') + ' or ' + names.at(-1)!;
  return rules.categories.required
    ? `Every entry is one of: ${names.join(', ')}.`
    : `An entry may be marked ${list}.`;
}

/** The preview of a new block on `typeLabel` (§5.1, slice 1 only). */
export function workLogSentences(
  typeLabel: string,
  rules: z.infer<typeof WorkLogRulesSchema>,
): readonly string[] {
  return [
    `Adds to the ${typeLabel} page: Add log entry and a Work log, newest first.`,
    'Each entry records the name of the person who adds it and the time it was saved. Entries are never edited or deleted.',
    "Mistakes can't be fixed yet. A wrong entry stays, and a new entry says what was wrong.",
    `New permissions: Add to ${typeLabel} work logs; See ${typeLabel} work logs. Roles with every permission receive them; no other role does.`,
    categoriesSentence(rules),
    rules.writers === 'permittedLinkedWorkers'
      ? 'Only people whose sign-in is linked to a worker can add entries. Link sign-ins on the Staff page.'
      : 'Anyone with the permission can add entries; the worker is shown when their sign-in is linked.',
    'Customers never see the work log.',
  ];
}

/** The change summary's work-log lines: new blocks only. */
export function workLogChangeSentences(
  from: { readonly operations?: readonly Row[] },
  to: {
    readonly operations?: readonly Row[];
    readonly entities: readonly Row[];
  },
): string[] {
  const out: string[] = [];
  for (const operation of to.operations ?? []) {
    const binding = operation.workLog as Row | undefined;
    if (
      binding?.operation !== 'add' ||
      (from.operations ?? []).some(
        (o) => o.operationId === operation.operationId,
      )
    )
      continue;
    const rules = WorkLogRulesSchema.safeParse(binding.rules);
    if (!rules.success) continue;
    const entityId = String(binding.entityId);
    out.push(
      ...workLogSentences(
        String(
          to.entities.find((e) => e.entityId === entityId)?.label ?? entityId,
        ),
        rules.data,
      ),
    );
  }
  return out;
}
