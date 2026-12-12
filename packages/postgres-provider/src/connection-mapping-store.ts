/**
 * INT-3: storing, confirming and running a mapping (INTEGRATIONS design §3.3,
 * I5; 0142's definer functions, INT-1a). Three entry points:
 *
 * - `confirmMapping` is the confirm screen's Confirm mapping: the person's
 *   rows (as proposed, or as the person changed them) are checked against the
 *   target set, stamped with each target's kind, stored as a new revision and
 *   confirmed, in the person's own transaction. Nothing else stores a mapping;
 *   the proposer never reaches this file.
 * - `runnableMapping` is the gate every run passes: only the CONFIRMED head is
 *   read (`connection_mapping_head`), and it runs only if the staleness fence
 *   holds on the current release (`mapping.unconfirmed`, `mapping.stale`).
 * - `runMapping` maps objects through a runnable revision and hands each clean
 *   one to the caller's write; a held gate writes nothing.
 */
import { randomUUID } from 'node:crypto';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  type SemanticOperationGateway,
} from '../../runtime/src/semantic-operation-gateway.js';

import {
  applyLineMapping,
  applyMapping,
  checkMappingFence,
  mappingTargetIds,
  stampMappingRules,
  validateMappingRules,
  type MappedRecord,
  type MappingIssue,
  type MappingMode,
  type MappingProblem,
  type MappingRole,
  type MappingRule,
  type MappingTarget,
  type ResolveLink,
  type StoredMappingRevision,
} from '../../runtime/src/connection-mapping.js';
import type { ProposalRow } from './connection-mapping-proposer.js';

export interface MappingKey {
  readonly company: string;
  readonly connection: string;
  readonly objectKind: string;
  readonly targetEntityId: string;
}

export interface ConfirmedMapping extends StoredMappingRevision {
  readonly mappingId: string;
  readonly revision: number;
  readonly confirmedBy: string;
}

export interface ConnectionMappingStore {
  sameActor(view: RequestRuntimeView): Promise<boolean>;
  propose(
    key: MappingKey,
    mappingId: string,
    rules: readonly MappingRule[],
    releaseRoot: string,
    targetFieldIds: readonly string[],
  ): Promise<number>;
  confirm(company: string, mappingId: string, revision: number): Promise<void>;
  /** The confirmed head only; null when no revision was ever confirmed. */
  head(key: MappingKey): Promise<ConfirmedMapping | null>;
}

interface Queryable {
  query<R extends Record<string, unknown>>(
    text: string,
    values?: unknown[],
  ): Promise<{ rows: R[] }>;
}

/**
 * The store over 0142's functions, on a client already inside a trusted
 * transaction (tenant, environment and principal set by the caller).
 */
export function postgresConnectionMappingStore(
  client: Queryable,
): ConnectionMappingStore {
  return {
    async sameActor(view) {
      const { rows } = await client.query<{ matches: boolean }>(
        "SELECT current_setting('north_star.tenant_id', true)=$1 AND current_setting('north_star.environment_id', true)=$2 AND current_setting('north_star.principal_id', true)=$3 AS matches",
        [view.tenantId, view.environmentId, view.principalId],
      );
      return rows[0]?.matches === true;
    },
    async propose(key, mappingId, rules, releaseRoot, targetFieldIds) {
      const { rows } = await client.query<{ revision: number }>(
        'SELECT platform.connection_mapping_propose($1,$2,$3,$4,$5,$6::jsonb,$7,$8::text[]) AS revision',
        [
          key.company,
          key.connection,
          mappingId,
          key.objectKind,
          key.targetEntityId,
          JSON.stringify(rules),
          releaseRoot,
          targetFieldIds,
        ],
      );
      return rows[0]!.revision;
    },
    async confirm(company, mappingId, revision) {
      await client.query(
        'SELECT platform.connection_mapping_confirm($1,$2,$3)',
        [company, mappingId, revision],
      );
    },
    async head(key) {
      const { rows } = await client.query<{
        mapping_id: string;
        revision: number;
        rules: MappingRule[];
        release_root: string;
        target_field_ids: string[];
        confirmed_by: string;
      }>(
        'SELECT mapping_id, revision, rules, release_root, target_field_ids, confirmed_by FROM platform.connection_mapping_head($1,$2,$3,$4)',
        [key.company, key.connection, key.objectKind, key.targetEntityId],
      );
      const row = rows[0];
      return row
        ? {
            mappingId: row.mapping_id,
            revision: row.revision,
            rules: row.rules,
            releaseRoot: row.release_root,
            targetFieldIds: row.target_field_ids,
            confirmedBy: row.confirmed_by,
          }
        : null;
    },
  };
}

export class MappingRefusal extends Error {
  override readonly name = 'MappingRefusal';
  constructor(
    readonly code:
      MappingIssue['code'] | 'mapping.unconfirmed' | 'mapping.stale',
    readonly issues: readonly MappingIssue[] = [],
  ) {
    super(code);
  }
}

/** The rows a person confirms, as rules (skipped columns are not rules). */
export function rulesFromRows(rows: readonly ProposalRow[]): MappingRule[] {
  return rows.flatMap((row): MappingRule[] =>
    row.target === null || row.converter === 'skip'
      ? []
      : [
          {
            source: row.column,
            target: row.target,
            converter: row.converter,
            options: { ...(row.options ?? {}), proposedBy: row.proposedBy },
          },
        ],
  );
}

/** The human confirmation route takes a trusted request view and gateway.
 * Resolve the operation from that release and require its current eligibility
 * in the same company, as the principal used by the store transaction. */
export async function confirmMapping(
  store: ConnectionMappingStore,
  input: {
    readonly key: MappingKey;
    readonly mappingId?: string;
    readonly rows: readonly ProposalRow[];
    readonly targets: readonly MappingTarget[];
    readonly releaseRoot: string;
    readonly view: RequestRuntimeView;
    readonly gateway: Pick<SemanticOperationGateway, 'previewEligibility'>;
    readonly operationId: string;
    readonly role?: MappingRole;
    readonly mode?: MappingMode;
  },
): Promise<{ mappingId: string; revision: number }> {
  const { view, gateway, operationId } = input;
  const operation = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).find((op) => op.operationId === operationId);
  const effect = operation?.effect;
  const needed =
    input.mode === 'update' ? 'updateRecordEffect' : 'createRecordEffect';
  if (
    !effect ||
    effect.kind !== needed ||
    effect.entity.targetId !== input.key.targetEntityId ||
    !(await store.sameActor(view)) ||
    (await gateway.previewEligibility(
      view,
      [operationId],
      input.key.company,
    )) !== 'eligible'
  )
    throw new MappingRefusal('mapping.targetNotWritable', [
      {
        code: 'mapping.targetNotWritable',
        message:
          'You cannot create or change these records, so you cannot map onto them.',
      },
    ]);
  const rules = stampMappingRules(rulesFromRows(input.rows), input.targets);
  const issues = validateMappingRules(
    rules,
    input.targets,
    input.role ?? 'record',
    input.mode ?? 'create',
  );
  if (issues.length) throw new MappingRefusal(issues[0]!.code, issues);
  const mappingId = input.mappingId ?? randomUUID();
  const revision = await store.propose(
    input.key,
    mappingId,
    rules,
    input.releaseRoot,
    mappingTargetIds(rules),
  );
  await store.confirm(input.key.company, mappingId, revision);
  return { mappingId, revision };
}

export type RunnableMapping =
  | { readonly status: 'ready'; readonly mapping: ConfirmedMapping }
  | {
      readonly status: 'held';
      readonly code: 'mapping.unconfirmed' | 'mapping.stale';
      readonly targets: readonly string[];
      readonly message: string;
    };

/** The gate: a run may use only a confirmed revision whose fence holds. */
export async function runnableMapping(
  store: ConnectionMappingStore,
  key: MappingKey,
  current: { readonly targets: readonly MappingTarget[] },
  role: MappingRole = 'record',
  mode: MappingMode = 'create',
): Promise<RunnableMapping> {
  const head = await store.head(key);
  if (!head)
    return {
      status: 'held',
      code: 'mapping.unconfirmed',
      targets: [],
      message: 'No one has confirmed a mapping for this yet.',
    };
  const fence = checkMappingFence(head, current, role, mode);
  if (fence.status === 'stale')
    return {
      status: 'held',
      code: 'mapping.stale',
      targets: fence.targets,
      message: 'Mapping needs a look: fields it fills have changed.',
    };
  return { status: 'ready', mapping: head };
}

export interface MappedObject {
  readonly index: number;
  readonly record: MappedRecord;
  readonly lines?: readonly MappedRecord[];
}

/**
 * Map a batch through the confirmed head (and its line revision, when the
 * kind has lines) and hand each object with no problem to `write`. A held
 * gate writes nothing; an object with a problem is returned, never written.
 */
export async function runMapping(
  store: ConnectionMappingStore,
  input: {
    readonly key: MappingKey;
    readonly targets: readonly MappingTarget[];
    readonly lines?: {
      readonly key: MappingKey;
      readonly targets: readonly MappingTarget[];
    };
    readonly objects: readonly unknown[];
    readonly resolveLink: ResolveLink;
    readonly mode?: MappingMode;
  },
  write: (mapped: MappedObject) => Promise<void>,
): Promise<
  | {
      readonly status: 'held';
      readonly gate: Extract<RunnableMapping, { status: 'held' }>;
    }
  | {
      readonly status: 'ran';
      readonly written: number;
      readonly problems: readonly {
        index: number;
        problems: readonly MappingProblem[];
      }[];
    }
> {
  const gate = await runnableMapping(
    store,
    input.key,
    { targets: input.targets },
    'record',
    input.mode,
  );
  if (gate.status === 'held') return { status: 'held', gate };
  let lineRules: readonly MappingRule[] | null = null;
  if (input.lines) {
    const lineGate = await runnableMapping(
      store,
      input.lines.key,
      { targets: input.lines.targets },
      'lines',
      input.mode,
    );
    if (lineGate.status === 'held') return { status: 'held', gate: lineGate };
    lineRules = lineGate.mapping.rules;
  }
  let written = 0;
  const problems: { index: number; problems: readonly MappingProblem[] }[] = [];
  for (let index = 0; index < input.objects.length; index += 1) {
    const object = input.objects[index];
    const record = await applyMapping(
      gate.mapping.rules,
      input.targets,
      object,
      input.resolveLink,
    );
    const lines =
      lineRules && input.lines
        ? await applyLineMapping(
            lineRules,
            input.lines.targets,
            object,
            input.resolveLink,
          )
        : null;
    const found = [...record.problems, ...(lines?.problems ?? [])];
    if (found.length) {
      problems.push({ index, problems: found });
      continue;
    }
    await write({ index, record, ...(lines ? { lines: lines.lines } : {}) });
    written += 1;
  }
  return { status: 'ran', written, problems };
}

/** An in-process store with 0142's rules, for unit tests and the demo harness. */
export class MemoryConnectionMappingStore implements ConnectionMappingStore {
  readonly revisions = new Map<
    string,
    {
      key: MappingKey;
      revision: number;
      rules: readonly MappingRule[];
      releaseRoot: string;
      targetFieldIds: readonly string[];
    }[]
  >();
  readonly confirmations: {
    key: MappingKey;
    mappingId: string;
    revision: number;
  }[] = [];
  constructor(private readonly person = 'person') {}
  sameActor(view: RequestRuntimeView) {
    return Promise.resolve(view.principalId === this.person);
  }
  propose(
    key: MappingKey,
    mappingId: string,
    rules: readonly MappingRule[],
    releaseRoot: string,
    targetFieldIds: readonly string[],
  ) {
    const list = this.revisions.get(mappingId) ?? [];
    const revision = list.length + 1;
    list.push({
      key,
      revision,
      rules: structuredClone(rules),
      releaseRoot,
      targetFieldIds: [...targetFieldIds],
    });
    this.revisions.set(mappingId, list);
    return Promise.resolve(revision);
  }
  confirm(_company: string, mappingId: string, revision: number) {
    const stored = this.revisions.get(mappingId)?.[revision - 1];
    if (!stored) return Promise.reject(new Error('connection.notFound'));
    this.confirmations.push({ key: stored.key, mappingId, revision });
    return Promise.resolve();
  }
  head(key: MappingKey) {
    const same = (a: MappingKey) =>
      a.company === key.company &&
      a.connection === key.connection &&
      a.objectKind === key.objectKind &&
      a.targetEntityId === key.targetEntityId;
    const last = this.confirmations.filter((c) => same(c.key)).at(-1);
    if (!last) return Promise.resolve(null);
    const stored = this.revisions.get(last.mappingId)![last.revision - 1]!;
    return Promise.resolve({
      mappingId: last.mappingId,
      revision: last.revision,
      rules: structuredClone(stored.rules),
      releaseRoot: stored.releaseRoot,
      targetFieldIds: stored.targetFieldIds,
      confirmedBy: this.person,
    });
  }
}
