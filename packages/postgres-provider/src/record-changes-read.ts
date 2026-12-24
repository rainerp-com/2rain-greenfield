/**
 * HISTORY-1: the changes of one record and its lines, from the change documents
 * every accepted change has left. It reads only.
 *
 * What a person may see is decided by reading the record, and a line of each
 * kind, as that person through the type's own registered read: a field that
 * read does not answer with is left out and said to be. What an action did
 * beside its record (a posting, a step, a cost) is named by the action alone,
 * never by its figures: those stand in sections with rights of their own.
 */
import type { Pool, PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import {
  changeHistoryOf,
  type ChangeAuthor,
  type ChangedValue,
  type HistoryType,
  type RecordChange,
  type RecordChanges,
} from '../../canonical-model/src/change-history.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryGateway,
  type SemanticRecordDto,
} from '../../runtime/src/semantic-query-gateway.js';
import { inBatches } from './line-stock-position-read.js';
import {
  auditFieldId,
  MODULE_RUNTIME_READ_ROLE,
  withModuleRuntimeRole,
} from './module-runtime-interpreter.js';
import { companyAccountHorizon } from './open-item-detail.js';
import { readRecordLabels, recordLabelFields } from './record-labels.js';
import { withTrustedRequestRead } from './request-context.js';

/** How many accepted changes one page tells, and how many when asked for all. */
export const CHANGES_ON_PAGE = 25;
export const CHANGES_AT_MOST = 200;

export type RecordChangesGateway = (
  view: RequestRuntimeView,
  company: string | null,
  record: { readonly entityId: string; readonly recordId: string },
  all?: boolean,
) => Promise<RecordChanges | 'withheld' | null>;

interface StoredState {
  readonly state: 'ABSENT' | 'CLEARED' | 'VALUE';
  readonly representation?: 'VALUE' | 'REDACTED';
  readonly value?: unknown;
}
export interface ChangeDocument {
  readonly id: string;
  readonly entityId: string;
  readonly recordId: string;
  readonly at: string;
  readonly actionId: string;
  readonly channel: string;
  readonly actorKind: string;
  readonly actorId: string;
  readonly humanId: string | null;
  readonly changes: readonly {
    readonly fieldId: string;
    readonly oldState: StoredState;
    readonly newState: StoredState;
  }[];
}
/** One record of the list: the record itself, or one of its lines. */
export interface HistorySubject {
  readonly type: HistoryType;
  readonly recordId: string;
  readonly line?: { readonly type: string; readonly name: string };
  /** What its own read answered: fields it does not name are not shown. */
  readonly readable: ReadonlySet<string>;
  /** Its values now; null when they were not read. */
  readonly now: Readonly<Record<string, unknown>> | null;
}

const DECIMAL = /^-?\d+(?:\.\d+)?$/u;
const plain = (value: string) =>
  value.replace(/(\.\d*?)0+$/u, '$1').replace(/\.$/u, '');
/** Null when the two cannot be compared as they are stored. */
function same(a: unknown, b: unknown): boolean | null {
  const [left, right] = [a ?? null, b ?? null];
  if (left === null || right === null) return left === right;
  if (typeof left === 'object' || typeof right === 'object') return null;
  const [l, r] = [String(left), String(right)];
  if (l === r) return true;
  if (DECIMAL.test(l) && DECIMAL.test(r)) return plain(l) === plain(r);
  // One moment, or time of day, can be written in two ways.
  return /^(?:\d{4}-\d{2}-\d{2}|\d{1,2}:\d{2})/u.test(l) ? null : false;
}
const unchanged = (a: unknown, b: unknown) =>
  same(a, b) ?? JSON.stringify(a) === JSON.stringify(b);

function author(
  document: ChangeDocument,
  names: ReadonlyMap<string, string>,
): ChangeAuthor {
  if (document.channel === 'WORKFLOW' || document.channel === 'SYSTEM')
    return { kind: 'automatic' };
  const human =
    document.humanId ??
    (document.actorKind === 'HUMAN' ? document.actorId : null);
  if (human !== null)
    return {
      kind: 'person',
      name: names.get(human) ?? null,
      ...(document.channel === 'AGENT' || document.actorKind === 'AGENT'
        ? { assistant: true as const }
        : {}),
    };
  return { kind: document.actorKind === 'AGENT' ? 'assistant' : 'automatic' };
}

/**
 * The list, newest first, from the documents newest first. Values are walked
 * back from what they are now, so an amount is read with the currency it had,
 * and a value that changed without a document is said to have, with no name.
 */
export function changesFrom(input: {
  readonly record: HistorySubject;
  readonly lines: readonly HistorySubject[];
  readonly documents: readonly ChangeDocument[];
  readonly names: ReadonlyMap<string, string>;
  /** Fields the system works out from others. */
  readonly workedOut: ReadonlySet<string>;
  readonly actionLabel: (actionId: string) => string | undefined;
  readonly linkName: (entityId: string, recordId: string) => string;
}): Pick<RecordChanges, 'changes' | 'leftOut' | 'workedOut'> {
  const { record, workedOut } = input;
  const subjects = new Map(
    [record, ...input.lines].map((one) => [one.recordId, one]),
  );
  const current = new Map(
    [...subjects].map(([id, { now, readable }]) => [
      id,
      Object.fromEntries(
        Object.entries(now ?? {}).filter(([field]) => readable.has(field)),
      ),
    ]),
  );
  const fieldsOf = new Map<HistoryType, Map<string, string>>();
  const fieldNamed = (type: HistoryType, audit: string) => {
    let known = fieldsOf.get(type);
    if (!known) {
      known = new Map(type.fields.map(({ id }) => [auditFieldId(id), id]));
      if (type.stateFieldId) known.set('state', type.stateFieldId);
      fieldsOf.set(type, known);
    }
    return known.get(audit);
  };
  /** Longer names are stored by their digest: found by making it again. */
  const digests = new Map<string, readonly [HistorySubject, string]>();
  const place = (own: HistorySubject, audit: string) => {
    const other = /^(?:header|line)\.([0-9a-f-]{36})\.(.+)$/u.exec(audit);
    if (other) {
      const subject = subjects.get(other[1]!);
      return subject && ([subject, other[2]!] as const);
    }
    if (audit.startsWith('field.') && !fieldNamed(own.type, audit)) {
      if (digests.size === 0)
        for (const subject of subjects.values())
          for (const { id } of subject.type.fields)
            for (const by of ['header', 'line'])
              digests.set(
                auditFieldId(`${by}.${subject.recordId}.${auditFieldId(id)}`),
                [subject, auditFieldId(id)],
              );
      return digests.get(audit) ?? ([own, audit] as const);
    }
    return [own, audit] as const;
  };
  const shown = (type: HistoryType, fieldId: string, value: unknown) => {
    if (value === null || value === undefined || value === '') return null;
    const field = type.fields.find(({ id }) => id === fieldId)!;
    if (field.target)
      return { text: input.linkName(field.target, String(value)) };
    if (field.options)
      return {
        text:
          field.options.find(({ id }) => id === value)?.label ??
          'a choice this app no longer has',
      };
    return { value } as ChangedValue;
  };
  const changes: RecordChange[] = [];
  let leftOut = false;
  let omitted = false;
  /** When each value was changed next, as far as a document says. */
  const next = new Map<string, string>();
  for (const document of input.documents) {
    const own = subjects.get(document.recordId);
    if (!own) continue;
    const who = author(document, input.names);
    const base = (subject: HistorySubject) => ({
      at: document.at,
      who,
      entityId: subject.type.entityId,
      ...(subject.line && { line: subject.line }),
    });
    const rows: RecordChange[] = [];
    const gaps: RecordChange[] = [];
    let hidden = false;
    let created = false;
    // First every value as it stood after this change, then each row.
    const values: {
      subject: HistorySubject;
      fieldId: string;
      from: unknown;
      to: unknown;
    }[] = [];
    for (const { fieldId: audit, oldState, newState } of document.changes) {
      if (audit === 'recordLifecycle') {
        created = true;
        rows.push({ ...base(own), what: { kind: 'created' } });
        continue;
      }
      if (audit === 'archiveStatus') {
        rows.push({
          ...base(own),
          what: { kind: newState.value === true ? 'archived' : 'restored' },
        });
        continue;
      }
      const at = place(own, audit);
      const fieldId = at && fieldNamed(at[0].type, at[1]);
      if (!at || fieldId === undefined) {
        // A field this app no longer has, or a line that may not be opened;
        // anything else is what the action did beside the record.
        if (!at || /(?:^|\.)(?:field|relation)\./u.test(at[1])) hidden = true;
        continue;
      }
      const [subject] = at;
      if (
        !subject.readable.has(fieldId) ||
        oldState.representation === 'REDACTED' ||
        newState.representation === 'REDACTED'
      ) {
        hidden = true;
        continue;
      }
      values.push({
        subject,
        fieldId,
        from: oldState.value ?? null,
        to: newState.value ?? null,
      });
    }
    for (const { subject, fieldId, to } of values) {
      const now = current.get(subject.recordId)!;
      const key = `${subject.recordId} ${fieldId}`;
      const later = next.get(key);
      next.set(key, document.at);
      if (
        Object.hasOwn(now, fieldId) &&
        !workedOut.has(fieldId) &&
        same(now[fieldId], to) === false
      )
        gaps.push({
          at: later ?? document.at,
          unrecorded: later === undefined ? 'since' : 'before',
          who: { kind: 'unrecorded' },
          entityId: subject.type.entityId,
          ...(subject.line && { line: subject.line }),
          what: {
            kind: 'value',
            fieldId,
            label: subject.type.fields.find(({ id }) => id === fieldId)!.label,
            from: shown(subject.type, fieldId, to),
            to: shown(subject.type, fieldId, now[fieldId]),
            fromValues: { ...now, [fieldId]: to },
            toValues: { ...now },
            ...(subject.line && {
              headerValues: { ...current.get(record.recordId)! },
            }),
          },
        });
      now[fieldId] = to;
    }
    const after = new Map(
      [...current].map(([id, now]) => [id, { ...now }] as const),
    );
    for (const { subject, fieldId, from } of values)
      current.get(subject.recordId)![fieldId] = from;
    for (const { subject, fieldId, from, to } of values) {
      if (created && subject === own) continue;
      if (unchanged(from, to)) continue;
      if (workedOut.has(fieldId)) {
        omitted = true;
        continue;
      }
      rows.push({
        ...base(subject),
        what: {
          kind: 'value',
          fieldId,
          label: subject.type.fields.find(({ id }) => id === fieldId)!.label,
          from: shown(subject.type, fieldId, from),
          to: shown(subject.type, fieldId, to),
          fromValues: { ...current.get(subject.recordId)! },
          toValues: after.get(subject.recordId)!,
          ...(subject.line && {
            headerValues: { ...current.get(record.recordId)! },
          }),
        },
      });
    }
    // An action whose effect stands elsewhere is named; an edit that changed
    // nothing, or only what is left out, is not.
    const action = input.actionLabel(document.actionId);
    if (!rows.length && !hidden && !values.length && action)
      rows.push({ ...base(own), what: { kind: 'action', label: action } });
    leftOut ||= hidden;
    changes.push(...gaps, ...rows);
  }
  return { changes, leftOut, workedOut: omitted };
}

const quoted = (name: string) => `"${name.replaceAll('"', '""')}"`;
/** Every line of the record there has been, archived ones too. */
async function lineIds(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  line: { readonly entityId: string; readonly relationId: string },
  recordId: string,
): Promise<readonly string[]> {
  const entity = storage.entities.find((e) => e.entityId === line.entityId);
  const relation = storage.relations.find(
    (r) => r.relationId === line.relationId,
  );
  if (!entity || !relation) return [];
  const { rows } = await client.query<{ id: string }>(
    `SELECT ${quoted(entity.recordIdentity.column)}::text AS id
       FROM north_star_module.${quoted(entity.physicalTableName)}
      WHERE tenant_id = north_star_internal.trusted_tenant_id()
        AND environment_id = north_star_internal.trusted_environment_id()
        AND ${quoted(relation.relationColumn.physicalName)} = $1::uuid`,
    [recordId],
  );
  return rows.map(({ id }) => id);
}

/** Null for a record that belongs to every company. */
const companyOf = (
  view: RequestRuntimeView,
  type: HistoryType,
  company: string | null,
) =>
  registeredSemanticQueryFromPinnedView(view, type.readQueryId)
    ?.legalEntityScope
    ? company
    : null;

/** Fields an operation of the release works out from others. */
function workedOutFields(view: RequestRuntimeView): ReadonlySet<string> {
  const { operations = [] } = view.projections.operation.payload as {
    readonly operations?: readonly {
      readonly inputContract?: {
        readonly derivedFields?: readonly { readonly fieldId: string }[];
      };
    }[];
  };
  return new Set(
    operations.flatMap(({ inputContract }) =>
      (inputContract?.derivedFields ?? []).map(({ fieldId }) => fieldId),
    ),
  );
}

export function recordChangesRead(options: {
  readonly pool: Pool;
  readonly queryGateway: SemanticQueryGateway;
  readonly storage: (
    releaseId: string,
  ) => Promise<StorageTargetPayloadV1 | null>;
}): RecordChangesGateway {
  const { pool, queryGateway } = options;
  const readOne = async (
    view: RequestRuntimeView,
    company: string | null,
    type: HistoryType,
    recordId: string,
  ): Promise<SemanticRecordDto | undefined> => {
    const scope = registeredSemanticQueryFromPinnedView(
      view,
      type.readQueryId,
    )?.legalEntityScope;
    if (scope && company === null) return undefined;
    if (
      (await queryGateway.previewEligibility(
        view,
        type.readQueryId,
        scope ? company : null,
      )) !== 'eligible'
    )
      return undefined;
    const result = await queryGateway.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: type.readQueryId,
      arguments: {
        recordId,
        includeArchived: true,
        ...(scope && {
          [scope.operand.parameterId]:
            scope.cardinality === 'exactlyOne' ? company : [company],
        }),
      },
    });
    const row = result.records[0];
    return result.outcome === 'exact' && row?.recordId === recordId
      ? row
      : undefined;
  };
  const readableOf = (type: HistoryType, row: SemanticRecordDto) => {
    const withheld = new Set(row.withheldFieldIds ?? []);
    return new Set([
      ...Object.keys(row.values).filter((field) => !withheld.has(field)),
      // A link's name is read, or withheld, as the record it names is.
      ...type.fields.flatMap(({ id, target }) => (target ? [id] : [])),
    ]);
  };

  return async (view, company, { entityId, recordId }, all = false) => {
    const bound = changeHistoryOf(view.projections.surface.payload, entityId);
    if (!bound) return null;
    const page = await readOne(view, company, bound, recordId);
    if (!page) return 'withheld';
    const storage = await options.storage(view.release.releaseId);
    if (!storage) return 'withheld';
    const context = trustedContextForRequestRuntimeView(view);
    const module = <T>(run: (client: PoolClient) => Promise<T>) =>
      withTrustedRequestRead(
        pool,
        context,
        (client, snapshot) =>
          snapshot
            ? run(client)
            : withModuleRuntimeRole(client, () => run(client)),
        MODULE_RUNTIME_READ_ROLE,
      );

    let leftOut = false;
    const kinds: {
      type: (typeof bound.lines)[number];
      ids: readonly string[];
      readable: ReadonlySet<string>;
    }[] = [];
    for (const type of bound.lines) {
      const ids = await module((client) =>
        lineIds(client, storage, type, recordId),
      );
      if (!ids.length) continue;
      const first = await readOne(view, company, type, ids[0]!);
      if (first) kinds.push({ type, ids, readable: readableOf(type, first) });
      else leftOut = true;
    }

    const limit = all ? CHANGES_AT_MOST : CHANGES_ON_PAGE;
    const types = [bound, ...kinds.map(({ type }) => type)];
    const asked = [
      { entityId, id: recordId },
      ...kinds.flatMap(({ type, ids }) =>
        ids.map((id) => ({ entityId: type.entityId, id })),
      ),
    ].flatMap((one) => [
      one,
      // The posting service names its built-in documents this way.
      { ...one, entityId: one.entityId.replace(':entity.', ':record.') },
    ]);
    const pairs = [
      asked.map((a) => a.entityId),
      asked.map((a) => a.id),
      context.tenantId,
      context.environmentId,
    ];
    const found = await withTrustedRequestRead(
      pool,
      context,
      async (client) => {
        const { rows } = await client.query<
          Omit<ChangeDocument, 'at'> & { at: Date }
        >(
          `SELECT d.change_document_id::text AS id,
                replace(d.record_type, ':record.', ':entity.') AS "entityId",
                d.record_id AS "recordId", d.recorded_at AS at,
                d.action_id AS "actionId", i.channel,
                d.execution_principal_kind AS "actorKind",
                d.execution_principal_id::text AS "actorId",
                d.initiating_human_id::text AS "humanId", d.changes
           FROM unnest($1::text[], $2::text[]) asked(record_type, record_id)
           JOIN platform.trust_business_change_documents d USING (record_type, record_id)
           JOIN platform.trust_action_invocations i
             ON (i.tenant_id, i.environment_id, i.invocation_id)
              = (d.tenant_id, d.environment_id, d.invocation_id)
          WHERE d.tenant_id = $3
            AND d.environment_id = $4
            AND d.invocation_outcome = 'SUCCEEDED'
          ORDER BY d.recorded_at DESC, d.revision DESC, d.change_document_id
          LIMIT ${String(limit + 1)}`,
          pairs,
        );
        const { rows: starts } = await client.query<{
          id: string;
          first: Date;
          created: boolean;
        }>(
          `SELECT d.record_id AS id, min(d.recorded_at) AS first,
                bool_or(d.changes @> '[{"fieldId":"recordLifecycle"}]'::jsonb) AS created
           FROM unnest($1::text[], $2::text[]) asked(record_type, record_id)
           JOIN platform.trust_business_change_documents d USING (record_type, record_id)
          WHERE d.tenant_id = $3
            AND d.environment_id = $4
          GROUP BY d.record_id ORDER BY first, id`,
          pairs,
        );
        const documents = rows
          .slice(0, limit)
          .map((row) => ({ ...row, at: row.at.toISOString() }));
        const names = new Map<string, string>();
        for (const type of types) {
          const own = documents.filter((d) => d.entityId === type.entityId);
          if (!own.length) continue;
          const { rows: people } = await client.query<{
            principal_id: string;
            name: string;
          }>(
            'SELECT principal_id::text, name FROM platform.record_change_people($1,$2,$3,$4)',
            [
              type.permissionId,
              type.entityId,
              companyOf(view, type, company),
              own.map(({ id }) => id),
            ],
          );
          for (const person of people)
            names.set(person.principal_id, person.name);
        }
        const zone =
          company === null
            ? 'UTC'
            : (await companyAccountHorizon(client, company)).zone;
        return { documents, starts, names, zone, older: rows.length > limit };
      },
    );

    const { documents, starts } = found;
    const touched = new Set(
      documents.flatMap((d) => [
        d.recordId,
        ...d.changes.flatMap(
          ({ fieldId }) => /^line\.([0-9a-f-]{36})\./u.exec(fieldId)?.[1] ?? [],
        ),
      ]),
    );
    const order = new Map(starts.map(({ id }, index) => [id, index]));
    const lines: HistorySubject[] = [];
    for (const { type, ids, readable } of kinds) {
      const sorted = [...ids].sort(
        (a, b) => (order.get(a) ?? Infinity) - (order.get(b) ?? Infinity) || 0,
      );
      const changed = sorted.filter((id) => touched.has(id));
      const rows = await inBatches(changed, (id) =>
        readOne(view, company, type, id),
      );
      const { title, code } = recordLabelFields(view, type.entityId);
      changed.forEach((id, at) => {
        const now = rows[at]?.values ?? null;
        const name = [title, code]
          .map((field) => (field && readable.has(field) ? now?.[field] : null))
          .find((value) => typeof value === 'string' && value.trim());
        // A line's own number is what its page calls it; without one, the
        // order in which the lines were made.
        const numbered = type.fields.find(
          (field) =>
            field.id.endsWith('_line_number') && readable.has(field.id),
        );
        const own = numbered && now?.[numbered.id];
        const number = `no. ${
          typeof own === 'string' || typeof own === 'number'
            ? plain(String(own))
            : String(sorted.indexOf(id) + 1)
        }`;
        lines.push({
          type,
          recordId: id,
          readable,
          now,
          line: {
            type: type.label,
            name: typeof name === 'string' ? `${name} (${number})` : number,
          },
        });
      });
    }

    // The records links named, by the names this person may read.
    const linked = new Map<string, Set<string>>();
    for (const document of documents)
      for (const { fieldId, oldState, newState } of document.changes)
        for (const { fields } of types) {
          const link = fields.find(
            ({ id, target }) =>
              target && fieldId.endsWith(auditFieldId(id)) && target,
          );
          if (link?.target)
            for (const { value } of [oldState, newState])
              if (typeof value === 'string')
                linked.set(
                  link.target,
                  (linked.get(link.target) ?? new Set()).add(value),
                );
        }
    const labels = new Map<string, string>();
    for (const [target, ids] of linked)
      for (const [id, label] of await readRecordLabels(
        queryGateway,
        view,
        target,
        [...ids],
        company ?? '',
        true,
      ))
        labels.set(`${target} ${id}`, label);

    const { operations = [] } = view.projections.operation.payload as {
      readonly operations?: readonly {
        readonly operationId: string;
        readonly label?: string;
      }[];
    };
    const told = changesFrom({
      record: {
        type: bound,
        recordId,
        readable: readableOf(bound, page),
        now: page.values,
      },
      lines,
      documents,
      names: found.names,
      workedOut: workedOutFields(view),
      actionLabel: (actionId) =>
        operations.find(({ operationId }) => operationId === actionId)?.label,
      linkName: (target, id) =>
        labels.get(`${target} ${id}`) ?? 'a record you cannot open',
    });
    const own = starts.find(({ id }) => id === recordId);
    return {
      ...told,
      leftOut: leftOut || told.leftOut,
      older: found.older,
      complete: !own
        ? { kind: 'nothing' }
        : own.created
          ? { kind: 'whole' }
          : { kind: 'from', at: own.first.toISOString() },
      zone: found.zone,
    };
  };
}
