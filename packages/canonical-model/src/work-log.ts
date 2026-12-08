import { z } from 'zod';

import type { VersionedNormalizedApplicationPackage } from './schemas.js';

/**
 * WORK-LOG slice 1 (`docs/design-notes/WORK-LOG.md` §4-§8): a work log on a
 * company-owned record type built in Customize. One block per record type
 * mints one capability operation (`add`) carrying the `workLog` binding below,
 * a read of the record's log, and the Add log entry Task. Entries are
 * immutable rows written by one SQL writer; slice 2 (correct, withdraw) and
 * slice 3 (photos) arrive later as a superseding revision of the same block.
 *
 * This file is the contract the writer (`0133_work_log.sql`), the provider,
 * the compiler, Customize and the web renderer share.
 */

/** The writer capability the Add log entry operation runs on. */
export const WORK_LOG_CAPABILITY = 'northstar.worklog:capability.entries';
/** The read model of a record's work log (a q2 copy of the record's get). */
export const WORK_LOG_READ_CAPABILITY =
  'northstar.worklog:capability.entries-read';
/** A read-model binding is a canonical id, so `worklog.entries/v1` is spelled so. */
export const WORK_LOG_READ_BINDING = 'northstar.worklog:protocol.entries_v1';
/** The binding version every work-log operation carries. */
export const WORK_LOG_BINDING_VERSION = 'worklog.entry/v1' as const;

/** Reader rung 105 (operation family): a runtime below it would run an add without its rules. */
export const WORK_LOG_OPERATION_READER = 105;
/** Reader rung 106 (surface family): the generic viewer composition value. */
export const WORK_LOG_SURFACE_READER = 106;

const id = z
  .string()
  .max(180)
  .regex(
    /^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u,
  );

export const WorkLogCategory = z.strictObject({
  categoryId: id,
  label: z.string().min(1).max(24),
  retired: z.boolean(),
});

/**
 * The business's rules for one block (§5.1). Always declared, never defaulted
 * in code. Slice 1 admits `corrections: null` and `photos: null` only
 * (amendment 1): nothing is stored that nobody chose.
 */
export const WorkLogRulesSchema = z.strictObject({
  categories: z
    .strictObject({
      required: z.boolean(),
      options: z.array(WorkLogCategory).min(1).max(8),
    })
    .nullable(),
  writers: z.enum(['permitted', 'permittedLinkedWorkers']),
  corrections: z.enum(['ownOnly', 'ownOrPermitted']).nullable(),
  photos: z
    .strictObject({ fieldId: id, perEntry: z.int().min(1).max(6) })
    .nullable(),
});
export type WorkLogRules = z.infer<typeof WorkLogRulesSchema>;

/**
 * Two kinds that would be stored under the same id (names that differ only in
 * punctuation, case or script, since an id keeps only a-z and 0-9) make an
 * entry take the wrong kind forever. Returns the first such pair, or null.
 */
export function duplicateWorkLogKinds(
  options: readonly { categoryId: string; label: string }[],
): readonly [string, string] | null {
  const seen = new Map<string, string>();
  for (const option of options) {
    const first = seen.get(option.categoryId);
    if (first !== undefined) return [first, option.label];
    seen.set(option.categoryId, option.label);
  }
  return null;
}

/** The plain sentence naming the two kinds that would be stored the same way. */
export function duplicateKindsSentence(
  pair: readonly [string, string],
): string {
  return `The kinds "${pair[0]}" and "${pair[1]}" would be stored the same way. Give them different names.`;
}

export const WorkLogOperationBinding = z.strictObject({
  bindingVersion: z.literal(WORK_LOG_BINDING_VERSION),
  /** Slice 1 knows `add`; `correct` arrives with slice 2. */
  operation: z.enum(['add']),
  /** `ns:worklog.<own>`: the block, permanent. */
  blockId: id,
  /** The record type the block sits on. */
  entityId: id,
  /** The record type's read permission; add checks it in SQL (W21). */
  recordReadPermission: id,
  /** The minted read permission of the log itself; add checks it in SQL (W21). */
  logReadPermission: id,
  /** The rules ride the operation binding next to `blockId` (amendment 13). */
  rules: WorkLogRulesSchema,
  /** The section's heading as the owner wrote it; shown on the record page. */
  sectionLabel: z.string().min(1).max(40),
});
export type WorkLogOperationBinding = z.infer<typeof WorkLogOperationBinding>;

/**
 * The generic viewer composition value (amendment 14): the signed-in person's
 * own display name, resolved on the server, never supplied by a client.
 * Unavailable resolves to no Task offered. TIME-CLOCK's `timeClock.myName`
 * stays as built (it names the clock block); this one needs no block.
 */
export const VIEWER_VALUE_FIELDS = ['displayName'] as const;
export type ViewerValueField = (typeof VIEWER_VALUE_FIELDS)[number];
/** The one label token a Task may carry for the viewer's own name. */
export const VIEWER_NAME_TOKEN = '{viewer.displayName}';

/** Entry text limits (§4.1). */
export const WORK_LOG_BODY_MAX = 4000;
export const WORK_LOG_REASON_MAX = 200;

/**
 * The columns of one entry the read returns, already formatted as text in the
 * entry's stored zone (§6.3), so the web card needs no clock. One `entries`
 * figure: an array of these, newest first by `entryNo`.
 */
export interface WorkLogReadRow {
  entryId: string;
  entryNo: number;
  kind: 'entry' | 'correction' | 'withdrawal';
  categoryId: string | null;
  /** The label as written at that moment. */
  categoryLabel: string | null;
  body: string | null;
  authorName: string;
  /** The linked worker's name when it differs from the author's, else null. */
  workerName: string | null;
  workerLinked: boolean;
  channel: 'person' | 'assistant';
  /** Formatted in the stored zone: "Tue 8 Dec, 09:14". */
  whenText: string;
  recordedAt: string;
  zone: string;
}

/** The slice-1 compiler sentences (§5.1). */
export const WORK_LOG_COMPILER_SENTENCES = {
  block:
    'A work log needs one add operation on a company-owned record type you built.',
  rules: 'Work log rules are missing. Add them in Customize.',
  slice1: 'Corrections and photos are not available in this work log yet.',
  entries: 'The work log of a record type must be the one Customize wrote.',
} as const;

type Row = Record<string, unknown>;
const record = (v: unknown): v is Row =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const rows = (value: unknown, key: string): Row[] =>
  record(value) && Array.isArray(value[key]) ? value[key].filter(record) : [];
const target = (value: unknown): string | undefined =>
  record(value) && typeof value.targetId === 'string'
    ? value.targetId
    : undefined;

/** Any operation of a definition or catalog that carries the binding. */
export function hasWorkLog(value: unknown): boolean {
  return rows(value, 'operations').some((operation) =>
    Object.hasOwn(operation, 'workLog'),
  );
}

/** The record types that carry an active work-log block. */
export function workLogEntities(value: unknown): ReadonlySet<string> {
  return new Set(
    rows(value, 'operations').flatMap((operation) => {
      if (
        !Object.hasOwn(operation, 'workLog') ||
        operation.lifecycle === 'retired'
      )
        return [];
      const parsed = WorkLogOperationBinding.safeParse(operation.workLog);
      return parsed.success ? [parsed.data.entityId] : [];
    }),
  );
}

/** Whether a composition reads the generic viewer value. */
export function readsViewer(composition: unknown): boolean {
  return rows(composition, 'actions').some(
    (action) =>
      (typeof action.label === 'string' && action.label.includes('{viewer.')) ||
      [
        ...rows(action, 'conditions').map((c) => c.value),
        ...rows(action, 'steps').flatMap((step) =>
          rows(step, 'bindings').map((b) => b.value),
        ),
      ].some((value) => record(value) && value.source === 'viewer'),
  );
}

export interface WorkLogProblem {
  readonly subject: string;
  readonly rule: string;
}

/** Whether a query is the work-log read the block mints. */
export function isWorkLogRead(query: unknown): boolean {
  return (
    record(query) &&
    record(query.readModel) &&
    target(query.readModel.capability) === WORK_LOG_READ_CAPABILITY
  );
}

/**
 * The declaration check the compiler runs: every active work-log operation is
 * well-formed, one `add` per block and one block per record type, on a
 * company-owned type, with a log read and rules slice 1 implements. Null when
 * the release declares no work log, or declares it well.
 */
export function workLogDeclarationProblem(
  pkg: VersionedNormalizedApplicationPackage,
): WorkLogProblem | null {
  if (pkg.languageVersion !== 'v6') return null;
  const fail = (subject: string, rule: string): WorkLogProblem => ({
    subject,
    rule,
  });
  const readProblem = workLogReadProblem(pkg);
  if (readProblem) return readProblem;
  const operations = pkg.operations.filter(
    (op) => op.lifecycle === 'active' && Object.hasOwn(op, 'workLog'),
  );
  if (!operations.length) return null;
  const requirement = pkg.capabilityRequirements.find(
    (c) => c.capabilityId === WORK_LOG_CAPABILITY,
  );
  if (
    !requirement ||
    requirement.lifecycle !== 'active' ||
    requirement.supportStatus !== 'supported' ||
    requirement.capabilityVersion !== 1 ||
    !requirement.declaredEffects.includes('recordMutation')
  )
    return fail(WORK_LOG_CAPABILITY, WORK_LOG_COMPILER_SENTENCES.block);
  const blocks = new Map<string, { entityId: string; add: number }>();
  for (const op of operations) {
    const parsed = WorkLogOperationBinding.safeParse(
      (op as { workLog?: unknown }).workLog,
    );
    if (!parsed.success)
      return fail(op.operationId, WORK_LOG_COMPILER_SENTENCES.block);
    const b = parsed.data;
    if (b.rules.corrections !== null || b.rules.photos !== null)
      return fail(op.operationId, WORK_LOG_COMPILER_SENTENCES.slice1);
    const same = duplicateWorkLogKinds(b.rules.categories?.options ?? []);
    if (same) return fail(op.operationId, duplicateKindsSentence(same));
    const entity = pkg.entities.find(
      (e) => e.entityId === b.entityId && e.lifecycle === 'active',
    );
    const readBack = pkg.queries.find(
      (q) => q.queryId === op.readBack.targetId,
    );
    const permitted = (permissionId: string) =>
      pkg.permissions.some(
        (p) =>
          p.permissionId === permissionId &&
          p.lifecycle === 'active' &&
          p.resource.targetId === b.entityId,
      );
    if (
      op.effect.kind !== 'registeredCapabilityEffect' ||
      op.effect.capability.targetId !== WORK_LOG_CAPABILITY ||
      op.tier !== 'o1' ||
      op.confirmation !== 'none' ||
      !entity ||
      !('companyOwnership' in entity) ||
      entity.companyOwnership !== 'entityOwned' ||
      // The read-back is the record's own get, one record (amendment 8); the
      // block's log read must exist beside it under the declared permission.
      readBack?.sourceEntity.targetId !== b.entityId ||
      !pkg.queries.some(
        (q) =>
          isWorkLogRead(q) &&
          q.lifecycle === 'active' &&
          q.sourceEntity.targetId === b.entityId &&
          q.permission.targetId === b.logReadPermission,
      ) ||
      !permitted(b.recordReadPermission) ||
      !permitted(b.logReadPermission) ||
      !permitted(op.permission.targetId)
    )
      return fail(op.operationId, WORK_LOG_COMPILER_SENTENCES.block);
    const seen = blocks.get(b.blockId) ?? { entityId: b.entityId, add: 0 };
    if (seen.entityId !== b.entityId)
      return fail(b.blockId, WORK_LOG_COMPILER_SENTENCES.block);
    seen.add += 1;
    blocks.set(b.blockId, seen);
  }
  const perEntity = new Set<string>();
  for (const [blockId, seen] of blocks) {
    if (seen.add !== 1 || perEntity.has(seen.entityId))
      return fail(blockId, WORK_LOG_COMPILER_SENTENCES.block);
    perEntity.add(seen.entityId);
  }
  return null;
}

/**
 * The log read is a q2 get over the record's own q0 get, under its own read
 * permission, returning one `entries` figure (as the Time list does).
 */
function workLogReadProblem(
  pkg: Extract<
    VersionedNormalizedApplicationPackage,
    { languageVersion: 'v6' }
  >,
): WorkLogProblem | null {
  for (const query of pkg.queries) {
    if (!isWorkLogRead(query) || !('readModel' in query)) continue;
    const model = query.readModel!;
    const owner = pkg.queries.find(
      (q) => q.queryId === model.queries.owner?.targetId,
    );
    if (
      model.binding !== WORK_LOG_READ_BINDING ||
      Object.keys(model.resultFields).length !== 1 ||
      !model.resultFields.entries ||
      Object.keys(model.queries).length !== 1 ||
      query.queryType !== 'get' ||
      query.tier !== 'q2' ||
      query.lifecycle !== 'active' ||
      !owner ||
      owner.queryType !== 'get' ||
      owner.tier !== 'q0' ||
      owner.lifecycle !== 'active' ||
      ('readModel' in owner && owner.readModel) ||
      owner.sourceEntity.targetId !== query.sourceEntity.targetId ||
      owner.permission.targetId === query.permission.targetId ||
      !pkg.permissions.some(
        (p) =>
          p.permissionId === query.permission.targetId &&
          p.action === 'read' &&
          p.resource.targetId === query.sourceEntity.targetId &&
          p.lifecycle === 'active',
      ) ||
      !pkg.capabilityRequirements.some(
        (c) =>
          c.capabilityId === WORK_LOG_READ_CAPABILITY &&
          c.capabilityVersion === 1 &&
          c.lifecycle === 'active' &&
          c.supportStatus === 'supported' &&
          c.declaredEffects.includes('read'),
      )
    )
      return {
        subject: query.queryId,
        rule: WORK_LOG_COMPILER_SENTENCES.entries,
      };
  }
  return null;
}
