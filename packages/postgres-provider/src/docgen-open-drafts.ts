import type { PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import { DOCGEN_CAPABILITY } from '../../canonical-model/src/document-generation.js';
import { isOpenItemIssue } from '../../canonical-model/src/open-item.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import {
  fulfillmentTable,
  quoteFulfillmentIdentifier as identifier,
} from './fulfillment.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import {
  suppliedLineStates,
  type OpenItemIssueBinding,
} from './open-item-capability-executor.js';

interface Scope {
  readonly tenantId: string;
  readonly environmentId: string;
}

/**
 * One Issue per invoice type of the release with lines, the button's own type
 * first. What one record was billed for may stand on any of them: a button
 * can be moved to another type.
 */
export function invoiceTypesOf(
  operationPayload: unknown,
  documentEntityId: string,
): readonly OpenItemIssueBinding[] {
  const issues = parsePinnedOperationCatalog(operationPayload)
    .flatMap((o) => ('openItem' in o && o.openItem ? [o.openItem] : []))
    .filter(isOpenItemIssue)
    .filter((binding) => binding.item.lines !== undefined);
  const types = new Map(
    [...issues].reverse().map((issue) => [issue.item.entityId, issue]),
  );
  const own = types.get(documentEntityId);
  return [
    ...(own ? [own] : []),
    ...issues.filter(
      (issue) =>
        issue.item.entityId !== documentEntityId &&
        types.get(issue.item.entityId) === issue,
    ),
  ];
}

export interface LineElsewhere {
  readonly binding: OpenItemIssueBinding;
  /** Its line and its draft are both still there. */
  readonly live: boolean;
}

/**
 * Draft lines the button's own invoice type does not hold, looked up in every
 * other type: on a live draft they stay billed there; on a removed one, or as
 * a removed line, they are free again. A line found nowhere is left out.
 */
export async function draftedElsewhere(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  others: readonly OpenItemIssueBinding[],
  scope: Scope,
  lineIds: readonly string[],
): Promise<ReadonlyMap<string, LineElsewhere>> {
  const found = new Map<string, LineElsewhere>();
  for (const binding of others) {
    const asked = lineIds.filter((id) => !found.has(id));
    if (!asked.length) break;
    for (const [id, at] of await suppliedLineStates(
      client,
      storage,
      binding,
      scope,
      asked,
    ))
      found.set(id, {
        binding,
        live: at.documentDraft && !at.documentArchived && !at.archived,
      });
  }
  return found;
}

/** This application has a credit note of these bills that takes back a quantity. */
export const creditsByQuantity = (
  operationPayload: unknown,
  documentEntityId: string,
): boolean =>
  invoiceTypesOf(operationPayload, '').some(
    ({ item: { credits } }) =>
      credits?.quantityFieldId !== undefined &&
      credits.invoice.entityId === documentEntityId,
  );

/** What a person must be able to read to be told what a draft comes to. */
export const draftReads = ({ item }: OpenItemIssueBinding) => [
  item.entityId,
  ...(item.lines ? [item.lines.entityId] : []),
];

/** A live draft, as a person finds it in its list: kind, number and total. */
export async function draftWords(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  { item }: OpenItemIssueBinding,
  scope: Scope,
  draftId: string,
): Promise<string> {
  const missing = (id: string): never => {
    throw new Error(`open drafts: storage is missing ${id}`);
  };
  const entityOf = (id: string) =>
    storage.entities.find((e) => e.entityId === id) ?? missing(id);
  const column = (entity: ReturnType<typeof entityOf>, fieldId: string) =>
    identifier(
      entity.columns.find((c) => c.canonicalFieldId === fieldId)
        ?.physicalName ?? missing(fieldId),
    );
  const document = entityOf(item.entityId);
  const lines = item.lines ?? missing(item.entityId);
  const lineEntity = entityOf(lines.entityId);
  const parent =
    storage.relations.find((x) => x.relationId === lines.relationId)
      ?.relationColumn.physicalName ?? missing(lines.relationId);
  const { rows } = await withModuleRuntimeRole(client, () =>
    client.query<{
      number: string | null;
      currency: string | null;
      total: string;
    }>(
      `SELECT h.${column(document, item.numberFieldId)}::text AS number,
              h.${column(document, item.currencyFieldId)}::text AS currency,
              (SELECT coalesce(sum(l.${column(lineEntity, lines.amountFieldId)}),0)::numeric(38,2)::text
                 FROM ${fulfillmentTable(lineEntity)} l
                WHERE l.tenant_id=h.tenant_id AND l.environment_id=h.environment_id
                  AND l.${identifier(parent)}=h.record_id AND l.archived_at IS NULL) AS total
         FROM ${fulfillmentTable(document)} h
        WHERE h.tenant_id=$1 AND h.environment_id=$2 AND h.record_id=$3`,
      [scope.tenantId, scope.environmentId, draftId],
    ),
  );
  const row = rows[0];
  const named = row?.number || null;
  const kind = item.entityId
    .slice(item.entityId.indexOf(':entity.') + 8)
    .replace(/^custom_/u, '')
    .replace(/_/gu, ' ');
  return `the draft ${kind} ${named ? `“${named}” ` : ''}of ${row?.currency ?? ''} ${row?.total ?? '0.00'}${named ? '' : ' (it has no number yet)'}`;
}

/**
 * HOURS-TO-BILL-1: the open draft invoice another button of the same record
 * already filled, so a record billed by two buttons gets one invoice. Same
 * invoice type, customer, currency and company; the record is the fourth part
 * of the supply key. Every kind of line is asked for, whichever button asks:
 * `[type]` its lines, `['$taken', type]` what they took (BILL-TAKEN-1),
 * `['$time', type]` its clocked time.
 */
export async function openDraftsOf(
  client: PoolClient,
  asked: {
    readonly storage: StorageTargetPayloadV1;
    readonly issue: OpenItemIssueBinding;
    readonly tenantId: string;
    readonly environmentId: string;
    readonly company: string;
    readonly entityId: string;
    readonly recordId: string;
    readonly counterpartyId: string;
    readonly currency: string;
  },
): Promise<string | undefined> {
  const { rows } = await client.query<{ line_id: string; item_id: string }>(
    `SELECT line_id::text, item_id::text
       FROM unnest($3::text[]) k(prefix)
      CROSS JOIN LATERAL platform.open_item_supplied_by_key_prefix($1,$2,k.prefix)
      WHERE NOT released AND NOT issued AND supply_key::jsonb->>3 = $4`,
    [
      DOCGEN_CAPABILITY,
      asked.company,
      [
        [asked.entityId],
        ['$taken', asked.entityId],
        ['$time', asked.entityId],
      ].map((start) => `${JSON.stringify(start).slice(0, -1)},`),
      asked.recordId,
    ],
  );
  const states = await suppliedLineStates(
    client,
    asked.storage,
    asked.issue,
    asked,
    rows.map((row) => row.line_id),
  );
  return rows
    .filter((row) => {
      const now = states.get(row.line_id);
      return (
        now?.documentDraft &&
        !now.documentArchived &&
        !now.archived &&
        now.counterpartyId === asked.counterpartyId &&
        now.currency === asked.currency &&
        now.company === asked.company
      );
    })
    .map((row) => row.item_id)
    .sort()[0];
}
