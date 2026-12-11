/**
 * Customize patch application, declareDocumentGeneration (X5-DOCGEN slice 1;
 * the member is declared in `../document-generation.ts`, the design is
 * `docs/design-notes/X5-DOCGEN.md` §2.3).
 *
 * Slice 1 applies the `create` target (Raise) and refuses `bill` by name. It
 * writes, on a copy committed only when every check passes: the
 * `documentGenerations` entry, a dedicated grant copied from the target's
 * create grant, the generate action (registered capability, reading back the
 * source's get, confirmed as the target's own create is), the capability
 * requirement, and a record Task on the source's page bound to the record and
 * its revision. The refusal sentences come from the same binder the compiler
 * calls (`documentGenerationProblem`), so an applied generation compiles.
 */
import {
  DOCGEN_CAPABILITY,
  documentGenerationProblem,
  normalizeApplicationPackage,
  type DocumentGenerationDeclaration,
  type VersionedNormalizedApplicationPackage,
} from '@north-star/canonical-model';
import {
  deriveGenerationIds,
  type DeclareDocumentGeneration,
} from '../document-generation.js';
import { recordComposition } from './editor.js';
import {
  type Json,
  type Outcome,
  RECORD_ACTION_DISPLAY_LIMIT,
  localOf,
  nextOrder,
  refusal,
  version,
} from './shared.js';

const invalid = (message: string) =>
  refusal('CUSTOMIZE_DOCUMENT_GENERATION_INVALID', message);

const ref = (kind: string, targetId: string) => ({
  kind,
  schemaVersion: version,
  targetId,
});

const rows = (authored: Json, key: string): Json[] =>
  Array.isArray(authored[key]) ? (authored[key] as Json[]) : [];

/** Slice 2 bills lines onto an invoice; this version says so (S36b). */
export const BILL_NOT_YET =
  'Billing lines onto an invoice is not available yet; a later version adds it.';

export function declareDocumentGeneration(
  authored: Json,
  patch: DeclareDocumentGeneration,
): Outcome | null {
  if (patch.target.kind !== 'create') return invalid(BILL_NOT_YET);
  const target = patch.target;
  const entities = rows(authored, 'entities');
  const source = entities.find((e) => e.entityId === patch.source);
  const created = entities.find((e) => e.entityId === target.entity);
  if (!source || !created)
    return invalid('Choose two company-owned record types you built.');
  const namespace = patch.source.split(':')[0]!;
  const generated = (entityId: string, kind: string, suffix: string) =>
    `${entityId.split(':')[0]}:${kind}.${localOf(entityId)}_${suffix}`;
  const operations = rows(authored, 'operations');
  const permissions = rows(authored, 'permissions');
  const get = rows(authored, 'queries').find(
    (q) => q.queryId === generated(patch.source, 'query', 'get'),
  );
  const createOp = operations.find(
    (o) => o.operationId === generated(target.entity, 'operation', 'create'),
  );
  const createGrant = permissions.find(
    (p) => p.permissionId === generated(target.entity, 'permission', 'create'),
  );
  const update = operations.find(
    (o) => o.operationId === generated(patch.source, 'operation', 'update'),
  );
  if (!get || !createOp || !createGrant || !update)
    return invalid('Choose two company-owned record types you built.');
  const sourceLabel = String(source.label);

  // Derived IDs: recorded ones are replayed verbatim, never re-derived.
  const ids = patch.ids ?? deriveGenerationIds(patch);
  const taken = (
    [
      ['Permission', 'permissions', 'permissionId', ids.permissionId],
      ['Action', 'operations', 'operationId', ids.operationId],
    ] as const
  ).find(([, table, key, value]) =>
    rows(authored, table).some((row) => row[key] === value),
  );
  if (taken)
    return refusal(
      'CUSTOMIZE_DUPLICATE_LABEL',
      `${taken[0]} ${taken[3]} already exists. ${sourceLabel} already has a button that creates a ${String(created.label)}.`,
    );

  const work = structuredClone(authored);
  const find = (table: Json[], key: string, value: string) =>
    table.find((row) => row[key] === value)!;
  rows(work, 'permissions').push({
    ...find(
      rows(work, 'permissions'),
      'permissionId',
      String(createGrant.permissionId),
    ),
    permissionId: ids.permissionId,
  });
  const operation: Json = {
    ...find(
      rows(work, 'operations'),
      'operationId',
      String(update.operationId),
    ),
    operationId: ids.operationId,
    label: patch.label,
    tier: 'o1',
    // Q4: Raise is confirmed as the target's own create is.
    confirmation: createOp.confirmation ?? 'none',
    permission: ref('permissionReference', ids.permissionId),
    readBack: ref('queryReference', String(get.queryId)),
    effect: {
      kind: 'registeredCapabilityEffect',
      schemaVersion: version,
      capability: ref('capabilityReference', DOCGEN_CAPABILITY),
    },
  };
  delete operation.precondition;
  rows(work, 'operations').push(operation);
  const requirements = (work.capabilityRequirements ??= []) as Json[];
  if (!requirements.some((c) => c.capabilityId === DOCGEN_CAPABILITY))
    requirements.push({
      capabilityId: DOCGEN_CAPABILITY,
      capabilityVersion: 1,
      declaredEffects: ['recordMutation'],
      kind: 'capabilityRequirement',
      requiredProjections: [
        'storage',
        'policy',
        'query',
        'operation',
        'surface',
        'agent',
        'reporting',
        'verification',
      ],
      schemaVersion: version,
      supportStatus: 'supported',
    });
  const declaration: DocumentGenerationDeclaration = {
    schemaVersion: 'v6',
    operationId: ids.operationId,
    label: patch.label,
    sourceEntityId: patch.source,
    ...(patch.gate && { gateStateIds: patch.gate.states }),
    target: {
      kind: 'create',
      entityId: target.entity,
      backLinkRelationId: target.backLink,
      header: target.header,
      ...(target.lines && {
        lines: {
          fromRelationId: target.lines.from,
          toRelationId: target.lines.to,
          map: target.lines.map,
        },
      }),
      repeat: target.repeat,
    },
  };
  ((work.documentGenerations ??= []) as Json[]).push(
    declaration as unknown as Json,
  );

  // The record Task on the source's page: one step bound to the record and
  // its revision, as Generate charges is placed (bindRatePlan).
  const detail = rows(work, 'surfaces').find(
    (s) =>
      s.surfaceId === `${namespace}:surface.${localOf(patch.source)}_detail`,
  );
  if (!detail || detail.surfaceRole !== 'record')
    return invalid('Choose a company-owned record type you built.');
  const actions = recordComposition(work, detail, patch.source)
    .actions as Json[];
  const taskId = ids.operationId.replace(':operation.', ':action.');
  if (actions.some((a) => a.actionId === taskId))
    return refusal(
      'CUSTOMIZE_DUPLICATE_LABEL',
      `Action ${taskId} already exists.`,
    );
  if (actions.length >= RECORD_ACTION_DISPLAY_LIMIT)
    return invalid(
      `The ${sourceLabel} page already shows ${String(RECORD_ACTION_DISPLAY_LIMIT)} actions; ${patch.label} needs one more.`,
    );
  actions.push({
    actionId: taskId,
    label: patch.label,
    description: `Create a ${String(created.label)} from this ${sourceLabel}.`,
    orderKey: nextOrder(actions),
    conditions: [],
    inputs: [],
    steps: [
      {
        stepId: ids.operationId.replace(':operation.', ':step.'),
        operation: ref('operationReference', ids.operationId),
        bindings: [
          {
            path: ['recordId'],
            value: { source: 'record', field: 'recordId' },
          },
          {
            path: ['expectedRevision'],
            value: { source: 'record', field: 'revision' },
          },
        ],
      },
    ],
  });

  // The same binder the compiler runs, over the written release (D11).
  const after = normalizeApplicationPackage(
    work,
  ) as VersionedNormalizedApplicationPackage;
  const problem = documentGenerationProblem(after, declaration);
  if (problem) return invalid(problem);
  for (const key of Object.keys(work)) authored[key] = work[key];
  return null;
}
