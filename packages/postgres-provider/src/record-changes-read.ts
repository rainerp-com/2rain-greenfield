/**
 * HISTORY-1: the changes of one record and its lines, from the change documents
 * every accepted change has left. It reads only.
 *
 * What a person may see is decided by reading the record, and every line, as
 * that person through the type's own registered reads: a field, or a line,
 * those do not answer with is left out and said to be. What an action did
 * beside its record (a posting, a step, a cost) is named by the action alone,
 * never by its figures: those stand in sections with rights of their own.
 */
import {
  agreedWordsSaid,
  isAgreedEntry,
} from '../../canonical-model/src/words-agreed.js';
import {
  PRESS_UNDONE,
  pressUndoneWords,
} from '../../canonical-model/src/press-undo.js';
import {
  LINES_MOVED,
  linesMovedWords,
} from '../../canonical-model/src/line-move.js';
import {
  BILLED_REST_KEPT,
  restKeptWords,
} from '../../canonical-model/src/billed-moves.js';
import {
  billKey,
  OLDER_BILLS_KEPT,
  olderBillsWords,
} from '../../canonical-model/src/older-bills.js';
import type { Pool, PoolClient } from 'pg';
import { goodsBillsOf, readOne as readBill } from './billed-arrivals.js';
import {
  PROJECTION_FAMILY_IDS,
  type StorageTargetPayloadV1,
} from '@north-star/compiler';

import {
  changeHistoryOf,
  linkChangeTypeOf,
  type ChangeAuthor,
  type BoundChangeHistory,
  type ChangedValue,
  type HistoryField,
  type HistoryType,
  type RecordChange,
  type RecordChanges,
} from '../../canonical-model/src/change-history.js';
import {
  trustedContextForRequestRuntimeView,
  type ImmutableJsonValue,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  requireSharedListResult,
  SHARED_LIST_QUERY_VERSION,
} from '../../runtime/src/list-behavior/index.js';
import { pinnedRecordReadQuery } from '../../runtime/src/record-read-state.js';
import {
  registeredQueryFromPinnedView,
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryGateway,
  type SemanticRecordDto,
} from '../../runtime/src/semantic-query-gateway.js';
import { sharedRecordRelationIds } from '../../canonical-model/src/role-choices.js';
import { limitsEmptiedOf } from './credit-limit-zero.js';
import { FULFILLMENT_CAPABILITY_ID } from './fulfillment.js';
import {
  RECEIVING_CAPABILITY_ID,
  SUPPLIER_RETURN_CAPABILITY_ID,
} from './goods-receipt.js';
import { INVENTORY_POSTING_CAPABILITY_ID } from './inventory-posting-service.js';
import { inBatches } from './line-stock-position-read.js';
import {
  auditFieldId,
  MODULE_RUNTIME_READ_ROLE,
  withModuleRuntimeRole,
} from './module-runtime-interpreter.js';
import { companyNameFieldId } from './document-company-brand.js';
import { companyAccountHorizon } from './open-item-detail.js';
import {
  mayReadWholeList,
  readRecordLabels,
  recordLabelFields,
  UNOPENABLE_RECORD,
} from './record-labels.js';
import { notesFor, readsCounted, resultsOf } from './standing-yes-told.js';
import { readPressHistory, type PressTelling } from './press-history.js';
import { boxesAway } from '../../runtime/src/part-reads.js';
// OPEN-FOUR-1: read inside a press that writes too (a link that moves together
// with what is booked): then on its connection, never on one of its own.
import { withRecordRead as withTrustedRequestRead } from './record-writer-transaction.js';
import { consentDigest } from './signature-receipt.js';
import {
  standingYesWords,
  type StandingYesTold,
} from './standing-yes-words.js';

/** How many accepted changes one page tells, and how many when asked for all. */
export const CHANGES_ON_PAGE = 25;
export const CHANGES_AT_MOST = 200;
/** The lines of one kind a page reads, a hundred in one read. */
export const LINES_AT_MOST = 2000;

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
  /** The app that did it, or that asked for it. */
  readonly app?: { readonly name: string; readonly alone: boolean };
  /** STANDING-YES-1: whose yes stood for it, and what it came to. */
  readonly standing?: string;
  /** The release it was made in. */
  readonly releaseId: string;
  /** A stock posting: `state` is then a word of its own, or of `stage`. */
  readonly posting?: {
    readonly label: string;
    /** The field that `state` names the stages of, where it does. */
    readonly stage?: string;
    /** The choice on the record that says it, moved without being named. */
    readonly state?: {
      readonly fieldId: string;
      readonly from: string;
      readonly to: string;
    };
    /** Postings of one press are told once. */
    readonly press?: string;
  };
  /** LOST-UNIT-2: a loss reported, or taken back, with what it did. */
  readonly press?: PressTelling;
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

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu;
const DECIMAL = /^-?\d+(?:\.\d+)?$/u;
const plain = (value: string) =>
  value.replace(/(\.\d*?)0+$/u, '$1').replace(/\.$/u, '');
/** Null when the two cannot be compared as they are stored. */
function same(
  a: unknown,
  b: unknown,
  compare: HistoryField['compare'],
): boolean | null {
  const [left, right] = [a ?? null, b ?? null];
  if (left === null || right === null) return left === right;
  if (typeof left === 'object' || typeof right === 'object') return null;
  const [l, r] = [String(left), String(right)];
  if (l === r) return true;
  // Only a number has trailing zeros that say nothing: revision "1.10" of a
  // drawing is another text than "1.1".
  if (compare === 'number' && DECIMAL.test(l) && DECIMAL.test(r))
    return plain(l) === plain(r);
  // One moment, or time of day, can be written in two ways.
  return compare === 'moment' ? null : false;
}
const unchanged = (a: unknown, b: unknown, compare: HistoryField['compare']) =>
  same(a, b, compare) ?? JSON.stringify(a) === JSON.stringify(b);

/** A colleague's name, or where somebody else works. */
type Named = string | { readonly worksFor: string };
function author(
  document: ChangeDocument,
  names: ReadonlyMap<string, Named>,
): ChangeAuthor {
  const { app, standing } = document;
  if (standing) return { kind: 'standingYes', says: standing };
  if (app?.alone) return { kind: 'app', name: app.name };
  if (document.channel === 'WORKFLOW' || document.channel === 'SYSTEM')
    return { kind: 'automatic' };
  const human =
    document.humanId ??
    (document.actorKind === 'HUMAN' ? document.actorId : null);
  const named = human === null ? undefined : names.get(human);
  if (human !== null)
    return {
      kind: 'person',
      name: typeof named === 'string' ? named : null,
      ...(typeof named === 'object' && named),
      ...(document.channel === 'AGENT' || document.actorKind === 'AGENT'
        ? { assistant: true as const }
        : {}),
      ...(app && { askedBy: app.name }),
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
  readonly names: ReadonlyMap<string, Named>;
  /** Fields a release works out from others; today's when none is named. */
  readonly workedOut: (releaseId?: string) => ReadonlySet<string>;
  readonly actionLabel: (document: ChangeDocument) => string;
  readonly linkName: (entityId: string, recordId: string) => string;
  readonly mayNameBill?: (entityId: string, recordId: string) => boolean;
  /** The values are those before the one document: it was not made yet. */
  readonly proposed?: true;
  /** PARTS-2: what this company does not have: not even that it is left out. */
  readonly notThere?: ReadonlySet<string>;
}): Pick<RecordChanges, 'changes' | 'leftOut' | 'workedOut'> {
  const { record } = input;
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
  const fieldOf = (type: HistoryType, fieldId: string) =>
    type.fields.find(({ id }) => id === fieldId)!;
  const parents = new Set(
    [...subjects.values()].flatMap(({ type }) =>
      (type.parents ?? []).map(auditFieldId),
    ),
  );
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
    const field = fieldOf(type, fieldId);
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
  const next = new Map<string, { at: string; workedOut: boolean }>();
  const today = input.workedOut();
  const pressed = new Set<string>();
  for (const document of input.documents) {
    const own = subjects.get(document.recordId);
    if (!own) continue;
    const who = author(document, input.names);
    const { posting } = document;
    const workedOut = input.workedOut(document.releaseId);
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
    if (posting?.state)
      if (own.readable.has(posting.state.fieldId))
        values.push({ subject: own, ...posting.state });
      else hidden = true;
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
      // BILLED-STANDS-1: why the rest of an agreed price is never billed. The
      // amounts are money of its lines, so the reason alone is told here.
      if (audit === PRESS_UNDONE) {
        rows.push({
          ...base(own),
          what: { kind: 'action', label: pressUndoneWords(newState.value) },
        });
        continue;
      }
      // LINES-MOVE-1: the other record by the name this person may read.
      if (audit === LINES_MOVED) {
        rows.push({
          ...base(own),
          what: {
            kind: 'action',
            label: linesMovedWords(newState.value, (id) =>
              input.linkName(own.type.entityId, id),
            ),
          },
        });
        continue;
      }
      // OUTSIDE-1-A4: words somebody agreed to, as they were kept then.
      if (isAgreedEntry(audit)) {
        rows.push({
          ...base(own),
          what: {
            kind: 'action',
            label: agreedWordsSaid(audit, newState.value, consentDigest),
          },
        });
        continue;
      }
      // BILL-TWICE-CURE: issued although older bills have the same goods.
      if (audit === OLDER_BILLS_KEPT) {
        rows.push({
          ...base(own),
          what: {
            kind: 'action',
            label: olderBillsWords(
              newState.value,
              input.mayNameBill ?? (() => false),
            ),
          },
        });
        continue;
      }
      if (audit === BILLED_REST_KEPT) {
        rows.push({
          ...base(own),
          what: { kind: 'action', label: restKeptWords(newState.value) },
        });
        continue;
      }
      if (posting && !posting.stage && audit === 'state') continue;
      const at = place(own, audit);
      const fieldId =
        posting?.stage && audit === 'state'
          ? posting.stage
          : at && fieldNamed(at[0].type, at[1]);
      if (!at || fieldId === undefined) {
        // A field this app no longer has, or a line that may not be opened;
        // anything else is what the action did beside the record: which
        // record a line belongs to, or what followed on another record.
        if (
          at
            ? /(?:^|\.)(?:field|relation)\./u.test(at[1]) && !parents.has(at[1])
            : audit.startsWith('line.')
        )
          hidden = true;
        continue;
      }
      if (input.notThere?.has(fieldId)) continue;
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
      next.set(key, { at: document.at, workedOut: workedOut.has(fieldId) });
      const { compare, label } = fieldOf(subject.type, fieldId);
      const gap =
        !input.proposed &&
        Object.hasOwn(now, fieldId) &&
        same(now[fieldId], to, compare) === false;
      // What was worked out since needs no document of its own.
      if (gap && (later?.workedOut ?? today.has(fieldId))) omitted = true;
      else if (gap && !workedOut.has(fieldId))
        gaps.push({
          at: later?.at ?? document.at,
          unrecorded: later === undefined ? 'since' : 'before',
          who: { kind: 'unrecorded' },
          entityId: subject.type.entityId,
          ...(subject.line && { line: subject.line }),
          what: {
            kind: 'value',
            fieldId,
            label,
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
    if (document.press)
      rows.push({
        ...base(own),
        what: {
          kind: 'press',
          label: document.press.label,
          told: document.press.told.flatMap((fieldId) =>
            own.readable.has(fieldId)
              ? [
                  {
                    fieldId,
                    label: fieldOf(own.type, fieldId).label,
                    value: shown(
                      own.type,
                      fieldId,
                      after.get(own.recordId)![fieldId],
                    ),
                  },
                ]
              : [],
          ),
          values: after.get(own.recordId)!,
          made: document.press.made.map((one) => ({
            entityId: one.entityId,
            name: input.linkName(one.entityId, one.recordId),
          })),
        },
      });
    for (const { subject, fieldId, from, to } of values) {
      if (created && subject === own) continue;
      // The press is told, not the choice it moved.
      if (fieldId === posting?.state?.fieldId) continue;
      const { compare, label } = fieldOf(subject.type, fieldId);
      if (unchanged(from, to, compare)) continue;
      if (workedOut.has(fieldId)) {
        omitted = true;
        continue;
      }
      rows.push({
        ...base(subject),
        what: {
          kind: 'value',
          fieldId,
          label,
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
    if (posting) {
      const press = posting.press && `${document.recordId} ${posting.press}`;
      if (!rows.length && !hidden && !(press && pressed.has(press)))
        rows.push({
          ...base(own),
          what: { kind: 'action', label: posting.label },
        });
      if (press) pressed.add(press);
    } else if (!rows.length && !hidden && !values.length)
      rows.push({
        ...base(own),
        what: { kind: 'action', label: input.actionLabel(document) },
      });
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

/** What companies are called, for people who work somewhere else. */
async function companyNames(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  ids: readonly string[],
): Promise<ReadonlyMap<string, string>> {
  const entity = storage.entities.find((e) =>
    e.columns.some((c) => c.canonicalFieldId === companyNameFieldId),
  );
  const name = entity?.columns.find(
    (c) => c.canonicalFieldId === companyNameFieldId,
  );
  if (!entity || !name) return new Map();
  const { rows } = await client.query<{ id: string; name: string | null }>(
    `SELECT ${quoted(entity.recordIdentity.column)}::text AS id, ${quoted(name.physicalName)} AS name
       FROM north_star_module.${quoted(entity.physicalTableName)}
      WHERE tenant_id = north_star_internal.trusted_tenant_id()
        AND environment_id = north_star_internal.trusted_environment_id()
        AND ${quoted(entity.recordIdentity.column)} = ANY($1::uuid[])`,
    [ids],
  );
  return new Map(rows.flatMap((row) => (row.name ? [[row.id, row.name]] : [])));
}

/** An action nobody gave a label: "customer_invoice_post" is "Post". */
function unnamedAction(actionId: string, entityId: string): string {
  const [, action] = actionId.split(':operation.');
  if (action === undefined) return 'Another action';
  const own = `${entityId.split(':entity.')[1] ?? ''}_`;
  const words = (action.startsWith(own) ? action.slice(own.length) : action)
    .replaceAll('_', ' ')
    .trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** The changes of the records asked for ($1 type, $2 ID, $6 type today), the
 * last stored first; the index is 0097's. */
export const CHANGES_OF_RECORDS = `
  SELECT d.change_document_id::text AS id, asked.entity_id AS "entityId",
         d.record_type AS "recordType", d.record_id AS "recordId",
         d.recorded_at AS at, d.action_id AS "actionId", i.channel,
         d.execution_principal_kind AS "actorKind",
         d.execution_principal_id::text AS "actorId",
         d.initiating_human_id::text AS "humanId",
         d.release_id::text AS "releaseId", d.correlation_id::text AS "correlationId",
         i.metadata#>>'{requestKind,value}' AS "requestKind",
         i.metadata#>>'{stateFieldId,value}' AS "stateFieldId", d.changes
    FROM unnest($1::text[], $2::text[], $6::text[]) asked(record_type, record_id, entity_id)
    JOIN platform.trust_business_change_documents d USING (record_type, record_id)
    JOIN platform.trust_action_invocations i
      ON (i.tenant_id, i.environment_id, i.invocation_id)
       = (d.tenant_id, d.environment_id, d.invocation_id)
   WHERE d.tenant_id = $3
     AND d.environment_id = $4
     AND d.invocation_outcome = 'SUCCEEDED'
   ORDER BY d.stored_order DESC, d.change_document_id
   LIMIT $5`;

/** A list that names every line of the kind with all its own read shows, for
 * the same right; the plain ones first. */
function lineList(view: RequestRuntimeView, type: HistoryType) {
  const own = registeredQueryFromPinnedView(view, type.readQueryId);
  const { queries = [] } = view.projections.query.payload as {
    readonly queries?: readonly {
      readonly queryId: string;
      readonly queryType: string;
      readonly sourceEntityId: string;
      readonly lifecycle?: string;
      readonly readModel?: unknown;
    }[];
  };
  return queries
    .filter(
      (query) =>
        query.queryType === 'list' &&
        query.sourceEntityId === type.entityId &&
        query.lifecycle !== 'retired' &&
        !query.readModel,
    )
    .flatMap(
      ({ queryId }) => registeredQueryFromPinnedView(view, queryId) ?? [],
    )
    .find(
      (list) =>
        list.permissionId === own?.permissionId &&
        !list.filterPlan &&
        own.selections.every(({ fieldId }) =>
          list.selections.some((one) => one.fieldId === fieldId),
        ),
    );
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

interface Operation {
  readonly operationId: string;
  readonly label?: string;
  readonly inputContract?: {
    readonly derivedFields?: readonly { readonly fieldId: string }[];
  };
}
const operationsIn = (payload: unknown) =>
  (payload as { readonly operations?: readonly Operation[] }).operations ?? [];

/**
 * The fields each release works out from others, by release: a release never
 * changes. A field typed when a change was made can be a worked-out one since.
 */
const workedOutIn = new Map<string, Promise<ReadonlySet<string>>>();
function workedOutFields(
  pool: Pool,
  context: Parameters<typeof withTrustedRequestRead>[1],
  releaseId: string,
): Promise<ReadonlySet<string>> {
  const key = `${context.tenantId} ${context.environmentId} ${releaseId}`;
  const known = workedOutIn.get(key);
  if (known) return known;
  const load = withTrustedRequestRead(pool, context, async (client) => {
    const { rows } = await client.query<{ field: string }>(
      `SELECT DISTINCT worked->>'fieldId' AS field
         FROM platform.tenant_release_projection_links p
         JOIN platform.tenant_release_chunk_links l USING (tenant_id,environment_id,release_id,projection_instance_id)
         JOIN platform.read_tenant_release_artifacts($1) blob
           ON blob.content_hash=l.chunk_hash AND blob.artifact_kind='projectionChunk',
         LATERAL jsonb_path_query(convert_from(blob.canonical_bytes,'UTF8')::jsonb,
           'lax $.operations[*].inputContract.derivedFields[*]') worked
        WHERE (p.tenant_id,p.environment_id,p.release_id,p.projection_family_id)=($2,$3,$1,$4)`,
      [
        releaseId,
        context.tenantId,
        context.environmentId,
        PROJECTION_FAMILY_IDS.operationCatalog,
      ],
    );
    return new Set(rows.map(({ field }) => field));
  });
  if (workedOutIn.size >= 256)
    workedOutIn.delete(workedOutIn.keys().next().value!);
  workedOutIn.set(key, load);
  load.catch(() => workedOutIn.delete(key));
  return load;
}

/** The posting service files a built-in document under the namespace of the
 * capability that posted it, as a "record", not as the entity it is. */
const POSTED_BY = [
  INVENTORY_POSTING_CAPABILITY_ID,
  RECEIVING_CAPABILITY_ID,
  SUPPLIER_RETURN_CAPABILITY_ID,
  FULFILLMENT_CAPABILITY_ID,
].map((id) => id.split(':')[0]!);
const documentTypes = (entityId: string) => {
  const local = entityId.split(':entity.')[1] ?? '';
  const names =
    local === 'inventory_transaction' ? ['adjustment', 'transfer'] : [local];
  return [
    entityId,
    ...POSTED_BY.flatMap((by) => names.map((name) => `${by}:record.${name}`)),
  ];
};

/** What the row of a stored change says beside the change itself. */
interface StoredRow extends Omit<ChangeDocument, 'at' | 'posting'> {
  readonly at: Date;
  readonly recordType: string;
  readonly requestKind: string | null;
  readonly stateFieldId: string | null;
  readonly correlationId: string;
}
const UNIT_STEP: Readonly<Record<string, string>> = {
  out: 'Handed over',
  back: 'Returned',
  corrected: 'Hand-over or return corrected',
};
/** What a stock posting is called, and the choice it moved on its record. */
function postingOf(
  row: StoredRow,
  type: HistoryType,
  unitStep: string | null | undefined,
  label: string,
): ChangeDocument['posting'] {
  if (!/^inventory-.+-posting$/u.test(row.requestKind ?? '')) return undefined;
  if (row.stateFieldId !== null) return { label, stage: row.stateFieldId };
  if (row.recordType === row.entityId)
    return {
      label: (unitStep && UNIT_STEP[unitStep]) ?? label,
      press: row.correlationId,
    };
  const fieldId = `${row.entityId.replace(':entity.', ':field.')}_state`;
  const option = (value: unknown) =>
    `${fieldId.replace(':field.', ':option.')}_${String(value)}`;
  const stated = row.changes.find((change) => change.fieldId === 'state');
  const [from, to] = [stated?.oldState.value, stated?.newState.value].map(
    option,
  );
  const options = type.fields.find(({ id }) => id === fieldId)?.options ?? [];
  return {
    label: 'Posted',
    ...([from, to].every((one) => options.some(({ id }) => id === one)) && {
      state: { fieldId, from: from!, to: to! },
    }),
  };
}

/**
 * CREDIT-LIMIT-2: a limit of 0 that its rule emptied at the going live left no
 * document. It is put among them as a change of the limit field, newest first,
 * so it is told, or left out, by the same question as any other value.
 */
export function withEmptied(
  documents: readonly ChangeDocument[],
  emptied: Awaited<ReturnType<typeof limitsEmptiedOf>>,
  record: {
    readonly entityId: string;
    readonly recordId: string;
    /** Older changes stand behind the last document. */
    readonly older: boolean;
  },
): readonly ChangeDocument[] {
  const all = [...documents];
  for (const { at, fieldId, releaseId } of emptied) {
    const before = all.findIndex((one) => one.at <= at.toISOString());
    if (before < 0 && record.older) continue;
    all.splice(before < 0 ? all.length : before, 0, {
      id: `${releaseId} ${fieldId}`,
      entityId: record.entityId,
      recordId: record.recordId,
      at: at.toISOString(),
      actionId: '',
      channel: 'SYSTEM',
      actorKind: 'SYSTEM',
      actorId: '',
      humanId: null,
      releaseId,
      changes: [
        {
          fieldId: auditFieldId(fieldId),
          oldState: { state: 'VALUE', representation: 'VALUE', value: '0' },
          newState: { state: 'CLEARED' },
        },
      ],
    });
  }
  return all;
}

interface ChangesReadOptions {
  readonly pool: Pool;
  readonly queryGateway: SemanticQueryGateway;
  readonly storage: (
    releaseId: string,
  ) => Promise<StorageTargetPayloadV1 | null>;
}
export const recordChangesRead = (
  options: ChangesReadOptions,
): RecordChangesGateway => recordChangesReads(options);

/**
 * LINK-SET-LATER S3: what a change of a link will do, told by the same rules:
 * only fields and lines the person's own reads answer with. Totals count here.
 */
export const proposedChangesRead = (options: ChangesReadOptions) => {
  const read = recordChangesReads(options);
  return async (
    view: RequestRuntimeView,
    company: string | null,
    record: { readonly entityId: string; readonly recordId: string },
    proposed: Proposed,
  ): Promise<ProposedChanges | 'withheld'> =>
    (await read(view, company, record, false, proposed)) ?? 'withheld';
};
interface Proposed {
  readonly changes: ChangeDocument['changes'];
  /** Every field that can follow in this design, whether it does now or not. */
  readonly follows: ReadonlySet<string>;
}
/** `unseen`: one of those is kept from this person, by right and not by what
 * is in it. */
type ProposedChanges = RecordChanges & { readonly unseen?: boolean };

function recordChangesReads(options: ChangesReadOptions) {
  const { pool, queryGateway } = options;
  const readOne = async (
    view: RequestRuntimeView,
    company: string | null,
    type: Pick<HistoryType, 'readQueryId'>,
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
  /**
   * Every line of one kind on the record that this person's own list answers
   * with, archived ones too: a line it does not name is not shown.
   */
  const readLines = async (
    view: RequestRuntimeView,
    company: string | null,
    type: BoundChangeHistory['lines'][number],
    recordId: string,
    ids: readonly string[],
  ): Promise<readonly SemanticRecordDto[]> => {
    const list = lineList(view, type);
    if (!list)
      return (
        await inBatches(ids.slice(0, LINES_AT_MOST), (id) =>
          readOne(view, company, type, id),
        )
      ).flatMap((row) => row ?? []);
    const scope = list.legalEntityScope;
    if (
      (scope && company === null) ||
      (await queryGateway.previewEligibility(
        view,
        list.queryId,
        scope ? company : null,
      )) !== 'eligible'
    )
      return [];
    const own = { relationId: type.relationId, recordId };
    const rows: SemanticRecordDto[] = [];
    let cursor: string | null = null;
    do {
      const read: ReturnType<
        typeof requireSharedListResult<SemanticRecordDto>
      > = requireSharedListResult(
        await queryGateway.invoke(view, {
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          queryId: list.queryId,
          arguments: {
            ...(scope && {
              [scope.operand.parameterId]:
                scope.cardinality === 'exactlyOne' ? company : [company],
            }),
            includeArchived: true,
            list: {
              schemaVersion: SHARED_LIST_QUERY_VERSION,
              cursor,
              matchMode: 'substring',
              pageSize: list.maximumResultCount,
              search: '',
              sort: [],
              relationLabels: [],
              parentScope: own,
            },
          },
        }),
      );
      const applied = read.listCoverage.parentScope;
      if (
        applied?.relationId !== own.relationId ||
        applied.recordId !== recordId
      )
        return [];
      rows.push(...read.records);
      cursor =
        read.listCoverage.hasMore &&
        read.records.length &&
        read.listCoverage.nextCursor !== cursor
          ? read.listCoverage.nextCursor
          : null;
    } while (cursor !== null && rows.length < LINES_AT_MOST);
    return rows;
  };
  /** ROLE-CHOICES-1: the links that are shown to who reads the type by a tick
   * alone; null for everybody else, to whom every link is shown. */
  const linksShown = async (view: RequestRuntimeView, type: HistoryType) =>
    (await queryGateway.previewSharedRecord(view, type.readQueryId))
      ? sharedRecordRelationIds(type.entityId)
      : null;
  const without = (
    fields: readonly HistoryField[],
    notThere: ReadonlySet<string>,
  ) => fields.filter(({ id }) => !notThere.has(id));
  const readableOf = (
    type: HistoryType,
    row: SemanticRecordDto,
    links: ReadonlySet<string> | null,
    notThere: ReadonlySet<string>,
  ) => {
    const withheld = new Set(row.withheldFieldIds ?? []);
    return new Set([
      ...Object.keys(row.values).filter((field) => !withheld.has(field)),
      // A link's name is read, or withheld, as the record it names is.
      ...without(type.fields, notThere).flatMap(({ id, target }) =>
        target && (links?.has(id) ?? true) ? [id] : [],
      ),
    ]);
  };

  /** Whether one of these fields is kept from the person: by the right to the
   * type, to the field, to a line, or to the type a link names. */
  const keptFrom = async (
    view: RequestRuntimeView,
    company: string | null,
    bound: BoundChangeHistory,
    page: SemanticRecordDto,
    kinds: readonly {
      readonly type: HistoryType;
      readonly rows: ReadonlyMap<string, SemanticRecordDto>;
      readonly all: number;
    }[],
    follows: ReadonlySet<string>,
  ): Promise<boolean> => {
    const notThere = boxesAway(view, company === null ? [] : [company]);
    const mayRead = async (queryId: string) =>
      (await queryGateway.previewEligibility(
        view,
        queryId,
        registeredSemanticQueryFromPinnedView(view, queryId)?.legalEntityScope
          ? company
          : null,
      )) === 'eligible';
    for (const type of [bound, ...bound.lines]) {
      const fields = without(type.fields, notThere).filter(({ id }) =>
        follows.has(id),
      );
      if (!fields.length) continue;
      const kind = kinds.find((one) => one.type === type);
      if (type !== bound && !(await mayRead(type.readQueryId))) return true;
      if (kind && kind.rows.size < kind.all) return true;
      const links = await linksShown(view, type);
      for (const row of type === bound ? [page] : (kind?.rows.values() ?? [])) {
        const readable = readableOf(type, row, links, notThere);
        if (fields.some(({ id }) => !readable.has(id))) return true;
      }
      for (const { target } of fields)
        if (target) {
          const read = pinnedRecordReadQuery(view, target)?.queryId;
          if (!read || !(await mayRead(read))) return true;
        }
    }
    return false;
  };

  return async (
    view: RequestRuntimeView,
    company: string | null,
    {
      entityId,
      recordId,
    }: { readonly entityId: string; readonly recordId: string },
    all = false,
    proposed?: Proposed,
  ): Promise<ProposedChanges | 'withheld' | null> => {
    const bound = (proposed ? linkChangeTypeOf : changeHistoryOf)(
      view.projections.surface.payload,
      entityId,
    );
    if (!bound) return null;
    const page = await readOne(view, company, bound, recordId);
    const notThere = boxesAway(view, company === null ? [] : [company]);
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
      rows: ReadonlyMap<string, SemanticRecordDto>;
      all: number;
    }[] = [];
    for (const type of bound.lines) {
      const ids = await module((client) =>
        lineIds(client, storage, type, recordId),
      );
      if (!ids.length) continue;
      const rows = new Map(
        (await readLines(view, company, type, recordId, ids)).map((row) => [
          row.recordId,
          row,
        ]),
      );
      // Each line by itself: a role can have the right to some of them.
      if (ids.some((id) => !rows.has(id))) leftOut = true;
      if (rows.size) kinds.push({ type, rows, all: ids.length });
    }

    const unseen =
      proposed !== undefined &&
      (await keptFrom(view, company, bound, page, kinds, proposed.follows));
    const limit = all ? CHANGES_AT_MOST : CHANGES_ON_PAGE;
    const types = [bound, ...kinds.map(({ type }) => type)];
    const asked = [
      { entityId, id: recordId },
      ...kinds.flatMap(({ type, rows }) =>
        [...rows.keys()].map((id) => ({ entityId: type.entityId, id })),
      ),
    ].flatMap((one) =>
      // A posting is filed on the record, never on a line of it.
      (one.id === recordId ? documentTypes(one.entityId) : [one.entityId]).map(
        (recordType) => ({ ...one, recordType }),
      ),
    );
    const pairs = [
      asked.map((a) => a.recordType),
      asked.map((a) => a.id),
      context.tenantId,
      context.environmentId,
    ];
    const operations = operationsIn(view.projections.operation.payload);
    const actionLabel = ({
      actionId,
      entityId: of,
    }: Pick<ChangeDocument, 'actionId' | 'entityId'>) =>
      operations.find(({ operationId }) => operationId === actionId)?.label ??
      unnamedAction(actionId, of);
    const found = proposed
      ? {
          documents: [
            {
              id: recordId,
              entityId,
              recordId,
              at: '',
              actionId: '',
              channel: 'UI',
              actorKind: 'HUMAN',
              actorId: '',
              humanId: null,
              releaseId: view.release.releaseId,
              changes: proposed.changes,
            } satisfies ChangeDocument,
          ],
          starts: [],
          names: new Map<string, Named>(),
          elsewhere: new Map<string, string>(),
          zone: 'UTC',
          older: false,
          alone: [] as StandingYesTold[],
          said: new Map<string, ImmutableJsonValue>(),
        }
      : await withTrustedRequestRead(pool, context, async (client) => {
          // In the order they were stored, one record at a time: `recorded_at`
          // is told by two clocks.
          const { rows } = await client.query<StoredRow>(CHANGES_OF_RECORDS, [
            ...pairs,
            limit + 1,
            asked.map((a) => a.entityId),
          ]);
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
          GROUP BY d.record_id ORDER BY min(d.stored_order)`,
            pairs,
          );
          const shownRows = rows.slice(0, limit);
          const names = new Map<string, Named>();
          const steps = new Map<string, string | null>();
          const elsewhere = new Map<string, string>();
          for (const type of types) {
            const own = shownRows.filter((d) => d.entityId === type.entityId);
            if (!own.length) continue;
            const { rows: people } = await client.query<{
              document_id: string;
              principal_id: string | null;
              name: string | null;
              works_for: string | null;
              unit_step: string | null;
            }>(
              `SELECT document_id::text, principal_id::text, name, works_for::text, unit_step
               FROM platform.record_change_people($1,$2,$3,$4)`,
              [
                type.permissionId,
                type.entityId,
                companyOf(view, type, company),
                own.map(({ id }) => id),
              ],
            );
            for (const person of people) {
              steps.set(person.document_id, person.unit_step);
              if (person.principal_id === null) continue;
              if (person.name !== null)
                names.set(person.principal_id, person.name);
              else if (person.works_for !== null)
                elsewhere.set(person.principal_id, person.works_for);
            }
          }
          const zone =
            company === null
              ? 'UTC'
              : (await companyAccountHorizon(client, company)).zone;
          const told = await readPressHistory(
            client,
            view,
            shownRows.filter((one) => one.recordId === recordId),
            new Set(types.map((one) => one.entityId)),
          );
          const apps = new Map(
            (
              await client.query<{ id: string; name: string; alone: boolean }>(
                'SELECT document_id::text AS id, app AS name, alone FROM platform.program_asked_for($1)',
                [shownRows.map(({ id }) => id)],
              )
            ).rows.map(({ id, name, alone }) => [id, { name, alone }] as const),
          );
          const { rows: alone } = await client.query<StandingYesTold>(
            'SELECT * FROM platform.standing_yes_told($1)',
            [shownRows.map(({ id }) => id)],
          );
          const said = await resultsOf(
            client,
            view,
            alone.map((one) => one.document_id),
          );
          const documents = shownRows.map((row): ChangeDocument => {
            const type = types.find((one) => one.entityId === row.entityId)!;
            const posting = postingOf(
              row,
              type,
              steps.get(row.id),
              actionLabel(row),
            );
            return {
              ...row,
              at: row.at.toISOString(),
              ...(posting && { posting }),
              ...(told.has(row.id) && { press: told.get(row.id)! }),
              ...(apps.has(row.id) && { app: apps.get(row.id)! }),
            };
          });
          const older = rows.length > limit;
          return {
            documents: withEmptied(
              documents,
              await limitsEmptiedOf(client, recordId),
              { entityId, recordId, older },
            ),
            starts,
            names,
            elsewhere,
            zone,
            older,
            alone,
            said,
          };
        });

    const { starts, names } = found;
    // STANDING-YES-1: as in the list of what waits, a figure is told to who reads
    // the field it stands in, of this record or of a line that was billed or moved.
    const standing = new Map<string, string>();
    for (const one of found.alone) {
      const row = found.documents.find(({ id }) => id === one.document_id)!;
      const seen =
        row.recordId === recordId
          ? page
          : kinds
              .find(({ type }) => type.entityId === row.entityId)
              ?.rows.get(row.recordId);
      const all = await readsCounted(queryGateway, view, company, one);
      standing.set(
        one.document_id,
        standingYesWords(
          one,
          found.zone,
          one.counted_type === row.entityId
            ? one.counted_field !== null &&
                Object.hasOwn(seen?.values ?? {}, one.counted_field)
            : all,
          all,
          await notesFor(
            queryGateway,
            view,
            company,
            found.said.get(one.document_id),
          ),
        ),
      );
    }
    const documents = found.documents.map((one) =>
      standing.has(one.id) ? { ...one, standing: standing.get(one.id)! } : one,
    );
    if (found.elsewhere.size) {
      const companies = await module((client) =>
        companyNames(client, storage, [...found.elsewhere.values()]),
      );
      for (const [person, at] of found.elsewhere)
        names.set(person, {
          worksFor: companies.get(at) ?? 'another company',
        });
    }
    const workedOut = new Map<string, ReadonlySet<string>>([
      [
        view.release.releaseId,
        new Set(
          (proposed ? [] : operations).flatMap(({ inputContract }) =>
            (inputContract?.derivedFields ?? []).map(({ fieldId }) => fieldId),
          ),
        ),
      ],
    ]);
    for (const { releaseId } of documents)
      if (!workedOut.has(releaseId))
        workedOut.set(
          releaseId,
          await workedOutFields(pool, context, releaseId),
        );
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
    for (const { type, rows } of kinds) {
      const sorted = [...rows.keys()].sort(
        (a, b) => (order.get(a) ?? Infinity) - (order.get(b) ?? Infinity) || 0,
      );
      const { title, code } = recordLabelFields(view, type.entityId);
      const links = await linksShown(view, type);
      for (const id of sorted.filter((one) => proposed || touched.has(one))) {
        const row = rows.get(id)!;
        const readable = readableOf(type, row, links, notThere);
        const now = row.values;
        const name = [title, code]
          .map((field) => (field && readable.has(field) ? now[field] : null))
          // An item's ID typed in a text field is no name.
          .find(
            (value) =>
              typeof value === 'string' && value.trim() && !UUID.test(value),
          );
        // A line's own number is what its page calls it; without one, the
        // order in which the lines were made.
        const numbered = type.fields.find(
          (field) =>
            field.id.endsWith('_line_number') && readable.has(field.id),
        );
        const own = numbered && now[numbered.id];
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
      }
    }

    const readable = readableOf(
      bound,
      page,
      await linksShown(view, bound),
      notThere,
    );
    const older = new Map<string, Set<string>>();
    const named = new Set<string>();
    const tell = (linkName: (target: string, id: string) => string) =>
      changesFrom({
        record: {
          type: bound,
          recordId,
          readable,
          now: page.values,
        },
        lines,
        documents,
        names,
        workedOut: (releaseId = view.release.releaseId) =>
          workedOut.get(releaseId) ?? new Set(),
        actionLabel,
        linkName,
        mayNameBill: (target, id) => {
          older.set(target, (older.get(target) ?? new Set()).add(id));
          return named.has(billKey(target, id));
        },
        ...(proposed && { proposed: true as const }),
        notThere,
      });
    // The records its links name, by the names this person may read: asked
    // once the list itself has said which ones it shows.
    const linked = new Map<string, Set<string>>();
    tell((target, id) => {
      linked.set(target, (linked.get(target) ?? new Set()).add(id));
      return '';
    });
    // A title is no evidence of permission to see a stored bill number or quantity.
    if (company && older.size)
      for (const { item, lines, quantityFieldId } of goodsBillsOf(view)) {
        const ids = older.get(item.entityId);
        if (!ids) continue;
        const query = pinnedRecordReadQuery(view, lines.entityId);
        if (
          !query ||
          !(await mayReadWholeList(queryGateway, view, query, company)) ||
          (
            await queryGateway.previewWithheldFields(view, query.queryId, [
              company,
            ])
          ).has(quantityFieldId)
        )
          continue;
        for (const id of ids) {
          const row = await readBill(
            queryGateway,
            view,
            item.entityId,
            id,
            company,
          );
          if (
            row &&
            !row.withheldFieldIds?.includes(item.numberFieldId) &&
            typeof row.values[item.numberFieldId] === 'string'
          )
            named.add(billKey(item.entityId, id));
        }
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
    // An invoice is called by its number, under this person's own read of it.
    for (const { entityId: of, recordId: id, numbered } of documents.flatMap(
      ({ press }) => press?.made ?? [],
    ))
      if (numbered) {
        const row = await readOne(
          view,
          company,
          { readQueryId: numbered.queryId },
          id,
        );
        const number = row?.values[numbered.fieldId];
        if (
          typeof number === 'string' &&
          number &&
          !row?.withheldFieldIds?.includes(numbered.fieldId)
        )
          labels.set(`${of} ${id}`, number);
      }
    const told = tell(
      (target, id) => labels.get(`${target} ${id}`) ?? UNOPENABLE_RECORD,
    );
    const own = starts.find(({ id }) => id === recordId);
    return {
      ...told,
      leftOut: leftOut || told.leftOut,
      ...(proposed && { unseen }),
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
