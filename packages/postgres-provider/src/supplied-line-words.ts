import { BILL_RULE_WORDS } from '../../canonical-model/src/bill-rules.js';
import type { PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import { docgenLineNumberFieldId } from '../../canonical-model/src/document-generation.js';
import type {
  DocumentGenerationDeclaration,
  DocumentGenerationLineWords,
} from '../../canonical-model/src/document-generation.js';
import { isOpenItemIssue } from '../../canonical-model/src/open-item.js';
import {
  copiedLineFieldIds,
  cutAtWord,
  lineWords,
  wordFieldIds,
  wordsReads,
} from '../../canonical-model/src/line-words.js';
import {
  readableRecordTypes,
  type PressSentence,
} from '../../runtime/src/press-notes.js';
import { stageRoute } from '../../runtime/src/bill-stages.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import {
  fulfillmentTable,
  quoteFulfillmentIdentifier as identifier,
} from './fulfillment.js';
import {
  auditFieldId,
  withModuleRuntimeRole,
} from './module-runtime-interpreter.js';

/**
 * INVOICE-WORDS-1: the words of a drafted document line, for every supplier of
 * the open-item core (Bill lines, Bill time, Generate charges, Collect) and
 * for the core's own issue fence.
 *
 * A supplied line is CLAIMED at one revision: its source, amount, price,
 * quantity, tax, role, day and currency are what the supplier wrote. A person
 * may correct its words after that. `editsSinceClaim` tells the two apart from
 * the line's own change documents, which every accepted write leaves in the
 * same transaction as the row: the claim stands when every revision since is
 * accounted for by a document that changed nothing but words. A revision with
 * no document (a recalculation, a write by another engine), or one that
 * touched any other field, archived the line or set a link, is an edit of the
 * claim. Which fields are words is read from the pinned release
 * (`wordFieldIds`), never from a list of names.
 */
type Entity = StorageTargetPayloadV1['entities'][number];

export interface LineEdits {
  /** Nothing but words changed since the line was supplied. */
  readonly wordsOnly: boolean;
  /** The word fields a person changed. */
  readonly words: readonly string[];
  /** The other fields that changed, when the change names them. */
  readonly claimed: readonly string[];
  /** SALES-TAX-T4A: a tax code or its reason, where tax rules leave both to a
   * person. */
  readonly chosen: readonly string[];
}

const wordsOf = new WeakMap<object, Map<string, ReadonlySet<string>>>();

/** The word fields of a line type under the serving release. */
export function lineWordFields(
  view: Pick<RequestRuntimeView, 'projections'>,
  line: Entity,
): ReadonlySet<string> {
  const { operation, query, surface, formulaRule } = view.projections;
  const key = operation.payload as object;
  const known = wordsOf.get(key) ?? new Map<string, ReadonlySet<string>>();
  wordsOf.set(key, known);
  const found =
    known.get(line.entityId) ??
    wordFieldIds(
      {
        operation: operation.payload,
        query: query.payload,
        surface: surface.payload,
        formulaRule: formulaRule?.payload,
      },
      line.columns
        .filter((c) => c.fieldContract.fieldKind === 'textFieldType')
        .map((c) => c.canonicalFieldId),
    );
  known.set(line.entityId, found);
  return found;
}

/** Where the lines of this type hold their tax code, when they do. */
function lineTaxCodeFields(
  view: Pick<RequestRuntimeView, 'projections'>,
  line: Entity,
): {
  readonly blankFirst: readonly string[];
  readonly always: readonly string[];
} {
  const found = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).flatMap((operation) => {
    const openItem = 'openItem' in operation ? operation.openItem : undefined;
    const issue =
      openItem?.bindingVersion === 'openItem.issueApply/v1' ||
      openItem?.bindingVersion === 'openItem.issueApply/v2'
        ? openItem.issue
        : openItem;
    return isOpenItemIssue(issue) &&
      issue.item.lines?.entityId === line.entityId &&
      issue.tax?.lineTaxCodeFieldId
      ? [
          {
            blankFirst: [
              ...(issue.tax.rules
                ? [issue.tax.rules.lineKindFieldId]
                : [issue.tax.lineTaxCodeFieldId]),
            ],
            // SALES-TAX-T4A: Issue asks the rules about both, whoever
            // wrote them, and stops at another code without a reason.
            always: issue.tax.rules
              ? [
                  issue.tax.lineTaxCodeFieldId,
                  issue.tax.rules.lineReasonFieldId,
                ]
              : [],
          },
        ]
      : [];
  });
  return {
    blankFirst: found.flatMap((one) => one.blankFirst).map(auditFieldId),
    always: found.flatMap((one) => one.always).map(auditFieldId),
  };
}

/** A text is compared as it is written: "1.0" is another code than "1". */
const textFields = (entity: Entity): string[] =>
  entity.columns
    .filter((c) => c.fieldContract.fieldKind === 'textFieldType')
    .map((c) => auditFieldId(c.canonicalFieldId));

// A change can predate the company being recorded in its audit. Such
// history belongs to a record only when no other company holds its ID.
// The current cells use the same tenant, company and type as these changes.
async function historyPlaces(
  client: PoolClient,
  scope: { readonly tenantId: string; readonly environmentId: string },
  entity: Entity,
  places: readonly { readonly lineId: string; readonly company: string }[],
) {
  const twice = new Set<string>();
  if (entity.legalEntity) {
    const { rows } = await withModuleRuntimeRole(client, () =>
      client.query<{ id: string }>(
        `SELECT record_id::text AS id FROM ${fulfillmentTable(entity)}
          WHERE tenant_id=$1 AND environment_id=$2 AND record_id=ANY($3::uuid[])
          GROUP BY record_id HAVING count(DISTINCT legal_entity_id)>1`,
        [scope.tenantId, scope.environmentId, places.map((p) => p.lineId)],
      ),
    );
    for (const { id } of rows) twice.add(id);
  }
  return JSON.stringify(
    places.map(({ lineId, company }) => ({
      id: lineId,
      company: entity.legalEntity ? company : null,
      twice: twice.has(lineId),
    })),
  );
}

const historyAt = (parameter: string) =>
  `JOIN platform.trust_action_invocations i
     ON (i.tenant_id,i.environment_id,i.invocation_id)=(d.tenant_id,d.environment_id,d.invocation_id)
   JOIN jsonb_to_recordset(${parameter}::jsonb) p(id text, company text, twice boolean)
     ON p.id=d.record_id AND (p.company IS NULL OR p.company=coalesce(
       i.policy_inputs#>>'{legalEntityId,value}',
       (SELECT made#>>'{newState,value}' FROM jsonb_array_elements(d.changes) made
         WHERE made->>'fieldId'='legalEntityId' LIMIT 1),
       CASE WHEN NOT p.twice THEN p.company END))`;

/**
 * What people changed on each line since the revision it was supplied at. Only
 * lines whose revision moved are read; the others are not in the answer.
 */
export async function editsSinceClaim(
  client: PoolClient,
  asked: {
    readonly view: Pick<RequestRuntimeView, 'projections'>;
    readonly line: Entity;
    readonly tenantId: string;
    readonly environmentId: string;
  },
  lines: readonly {
    readonly lineId: string;
    readonly company: string;
    readonly claimed: number;
    readonly current: number;
  }[],
): Promise<ReadonlyMap<string, LineEdits>> {
  const moved = lines.filter((line) => line.current !== line.claimed);
  if (!moved.length) return new Map();
  const words = lineWordFields(asked.view, asked.line);
  const codes = lineTaxCodeFields(asked.view, asked.line);
  const byAudit = new Map(
    asked.line.columns.map((c) => [
      auditFieldId(c.canonicalFieldId),
      c.canonicalFieldId,
    ]),
  );
  // Only the names of the fields that changed come back, never a value. A form
  // sends a field again as it was, perhaps with other zeros: no change.
  const { rows } = await client.query<{
    record_id: string;
    revision: string;
    fields: readonly string[];
    blank: readonly string[];
  }>(
    `SELECT d.record_id, d.revision::text,
            array(SELECT c->>'fieldId' FROM jsonb_array_elements(d.changes) c
                   WHERE (c->'oldState' IS DISTINCT FROM c->'newState'
                          -- A value kept out of the history compares with nothing.
                          OR c#>>'{oldState,state}' NOT IN ('VALUE','CLEARED','ABSENT'))
                     AND CASE WHEN c->>'fieldId' <> ALL($5::text[])
                               AND c#>>'{oldState,value}' ~ '^-?[0-9]+([.][0-9]+)?$'
                               AND c#>>'{newState,value}' ~ '^-?[0-9]+([.][0-9]+)?$'
                              THEN (c#>>'{oldState,value}')::numeric <> (c#>>'{newState,value}')::numeric
                              ELSE true END) AS fields,
            array(SELECT c->>'fieldId' FROM jsonb_array_elements(d.changes) c
                   WHERE c#>>'{oldState,state}' IN ('CLEARED','ABSENT')
                      OR c#>>'{oldState,state}' = 'VALUE' AND c#>>'{oldState,value}' = '') AS blank
       FROM platform.trust_business_change_documents d
       ${historyAt('$4')}
      WHERE d.tenant_id=$1 AND d.environment_id=$2 AND d.record_type=$3
        AND d.invocation_outcome='SUCCEEDED'`,
    [
      asked.tenantId,
      asked.environmentId,
      asked.line.entityId,
      await historyPlaces(client, asked, asked.line, moved),
      textFields(asked.line),
    ],
  );
  return new Map(
    moved.map((line) => {
      const since = rows.filter(
        (row) =>
          row.record_id === line.lineId &&
          Number(row.revision) > line.claimed &&
          Number(row.revision) <= line.current,
      );
      const told = new Set(since.map((row) => Number(row.revision)));
      // SALES-TAX-T3A: a tax code the button left blank is a person's to type,
      // and typing it changes nothing the button claimed. One it wrote is not.
      const answered = codes.blankFirst.filter((code) => {
        const first = since
          .filter((row) => row.fields.includes(code))
          .sort((a, b) => Number(a.revision) - Number(b.revision))[0];
        return first?.blank.includes(code);
      });
      const typed = new Set<string>();
      const claimed = new Set<string>();
      const chosen = new Set<string>();
      let unnamed = false;
      for (const name of since.flatMap((row) => row.fields)) {
        const fieldId = byAudit.get(name);
        if (fieldId === undefined) unnamed = true;
        else if (words.has(fieldId)) typed.add(fieldId);
        else if (codes.always.includes(name)) chosen.add(fieldId);
        else if (answered.includes(name)) continue;
        else claimed.add(fieldId);
      }
      return [
        line.lineId,
        {
          wordsOnly:
            line.current > line.claimed &&
            told.size === line.current - line.claimed &&
            !unnamed &&
            claimed.size === 0,
          words: [...typed].sort(),
          claimed: [...claimed].sort(),
          chosen: [...chosen].sort(),
        },
      ] as const;
    }),
  );
}

/**
 * The lines on which the button would write another text now than it wrote
 * when it drafted them, among the fields a person typed over. What it wrote
 * is the first earlier value the line's own history keeps since the claim;
 * the database compares, so no value comes back.
 */
export async function saysAnother(
  client: PoolClient,
  scope: {
    readonly line: Entity;
    readonly company: string;
    readonly tenantId: string;
    readonly environmentId: string;
  },
  asked: readonly {
    readonly lineId: string;
    readonly claimed: number;
    readonly fieldId: string;
    readonly now: string | null;
  }[],
): Promise<Set<string>> {
  if (!asked.length) return new Set();
  const { rows } = await client.query<{ line_id: string }>(
    `SELECT DISTINCT a.line_id
       FROM jsonb_to_recordset($4::jsonb) AS a(line_id text, claimed bigint, field text, now text)
       LEFT JOIN LATERAL (
         SELECT c->'oldState' AS was
           FROM platform.trust_business_change_documents d
           ${historyAt('$5')}, jsonb_array_elements(d.changes) c
          WHERE d.tenant_id=$1 AND d.environment_id=$2 AND d.record_type=$3
            AND d.record_id=a.line_id AND d.revision>a.claimed
            AND d.invocation_outcome='SUCCEEDED' AND c->>'fieldId'=a.field
          ORDER BY d.revision LIMIT 1) first ON true
      WHERE coalesce(first.was->>'state','') NOT IN ('VALUE','CLEARED')
         OR coalesce(first.was->>'value','') <> coalesce(a.now,'')`,
    [
      scope.tenantId,
      scope.environmentId,
      scope.line.entityId,
      JSON.stringify(
        asked.map((one) => ({
          line_id: one.lineId,
          claimed: one.claimed,
          field: auditFieldId(one.fieldId),
          now: one.now,
        })),
      ),
      await historyPlaces(
        client,
        scope,
        scope.line,
        [...new Set(asked.map((one) => one.lineId))].map((lineId) => ({
          lineId,
          company: scope.company,
        })),
      ),
    ],
  );
  return new Set(rows.map((row) => row.line_id));
}

/**
 * What a person could have described of a billed record: its texts, numbers,
 * dates, choices and links. Not its stage, a yes or no, or a line's place.
 */
export function describedFields(
  view: Pick<RequestRuntimeView, 'projections'>,
  storage: StorageTargetPayloadV1,
  entity: Entity,
): readonly string[] {
  const still = new Set<string>([
    docgenLineNumberFieldId(entity.entityId),
    ...entity.columns
      .filter((c) => c.fieldContract.fieldKind === 'booleanFieldType')
      .map((c) => c.canonicalFieldId),
    ...parsePinnedOperationCatalog(view.projections.operation.payload).flatMap(
      ({ effect }) =>
        effect.kind === 'transitionStateEffect' &&
        effect.entity.targetId === entity.entityId
          ? [effect.stateFieldId]
          : [],
    ),
  ]);
  return [
    ...entity.columns.map((c) => c.canonicalFieldId),
    ...storage.relations
      .filter((x) => x.sourceEntityId === entity.entityId)
      .map((x) => x.relationId),
  ].filter((id) => !still.has(id));
}

/**
 * Whether one of `fieldIds` (a quantity, a price) of the billed record moved
 * since the revision it was billed at. A revision its history does not tell
 * of counts as moved: typed words are then quoted, not kept on a guess.
 */
export async function fieldsMoved(
  client: PoolClient,
  scope: {
    readonly entity: Entity;
    readonly company: string;
    readonly tenantId: string;
    readonly environmentId: string;
  },
  asked: {
    readonly recordId: string;
    readonly claimed: number | undefined;
    readonly current: number;
    readonly fieldIds: readonly string[];
  },
): Promise<boolean> {
  if (asked.claimed === undefined) return true;
  if (asked.claimed === asked.current) return false;
  const { rows } = await client.query<{ told: string; moved: boolean }>(
    `SELECT count(DISTINCT d.revision)::text AS told,
            coalesce(bool_or(EXISTS (
              SELECT 1 FROM jsonb_array_elements(d.changes) c
               WHERE c->>'fieldId' = ANY($7::text[])
                 AND (c#>>'{oldState,state}' NOT IN ('VALUE','CLEARED','ABSENT')
                      OR (c->'oldState' IS DISTINCT FROM c->'newState'
                          AND CASE WHEN c->>'fieldId' <> ALL ($8::text[])
                                    AND c#>>'{oldState,value}' ~ '^-?[0-9]+([.][0-9]+)?$'
                                    AND c#>>'{newState,value}' ~ '^-?[0-9]+([.][0-9]+)?$'
                                   THEN (c#>>'{oldState,value}')::numeric <> (c#>>'{newState,value}')::numeric
                                   ELSE true END)))), false) AS moved
       FROM platform.trust_business_change_documents d
       ${historyAt('$9')}
      WHERE d.tenant_id=$1 AND d.environment_id=$2 AND d.record_type=$3 AND d.record_id=$4
        AND d.revision>$5 AND d.revision<=$6 AND d.invocation_outcome='SUCCEEDED'`,
    [
      scope.tenantId,
      scope.environmentId,
      scope.entity.entityId,
      asked.recordId,
      asked.claimed,
      asked.current,
      asked.fieldIds.map(auditFieldId),
      textFields(scope.entity),
      await historyPlaces(client, scope, scope.entity, [
        { lineId: asked.recordId, company: scope.company },
      ]),
    ],
  );
  const { told, moved } = rows[0]!;
  return moved || Number(told) !== asked.current - asked.claimed;
}

/** The numbers of a billed line that its bill stands on: all but its place. */
export const numberFields = (
  entity: Entity,
  lineNumberFieldId?: string,
): readonly string[] =>
  entity.columns
    .filter(
      (c) =>
        NUMBER_KINDS.has(c.fieldContract.fieldKind) &&
        c.canonicalFieldId !== lineNumberFieldId,
    )
    .map((c) => c.canonicalFieldId);
const NUMBER_KINDS = new Set<string>([
  'exactDecimalFieldType',
  'integerFieldType',
  'moneyFieldType',
  'quantityFieldType',
]);

/** How many characters a text field of a line holds. */
export function textLength(entity: Entity, fieldId: string): number {
  return (
    entity.columns.find((c) => c.canonicalFieldId === fieldId)?.fieldContract
      .bounds.maximumLength ?? 240
  );
}

/**
 * Whether a person may read these fields of a type: the whole record, or its
 * shared name when they are all part of it. An answer that cannot be had is
 * a no.
 */
/** Whether the person may read these fields of a record type. */
export const mayRead = async (
  view: RequestRuntimeView,
  queries: Pick<SemanticQueryGateway, 'previewEligibility'>,
  company: string,
  entity: Entity,
  fields: readonly string[],
): Promise<boolean> =>
  (await queries
    .previewEligibility(
      view,
      `${entity.entityId.replace(':entity.', ':query.')}_get`,
      company,
      'query',
      fields,
    )
    .catch(() => 'ineligible' as const)) === 'eligible';

/**
 * What the person pressing may read of a words choice, asked before the press
 * opens its transaction. A name they may not read is never copied onto a
 * document that others read.
 */
export async function readableWords(
  view: RequestRuntimeView,
  queries: Pick<SemanticQueryGateway, 'previewEligibility'>,
  company: string,
  storage: StorageTargetPayloadV1,
  billed: Entity,
  words: DocumentGenerationLineWords | undefined,
): Promise<{ readonly own: boolean; readonly link: boolean }> {
  if (!words) return { own: false, link: false };
  const { own, link, linked } = wordsReads(words);
  const relation = storage.relations.find((x) => x.relationId === link);
  const target = storage.entities.find(
    (e) => e.entityId === relation?.targetEntityId,
  );
  const may = (entity: Entity, fields: readonly string[]) =>
    mayRead(view, queries, company, entity, fields);
  return {
    own: own !== undefined && (await may(billed, [own])),
    link: target !== undefined && (await may(target, linked)),
  };
}

/** The words of each billed row, by record ID (nothing to say: absent). */
export async function wordsOfRows(
  client: PoolClient,
  asked: {
    readonly storage: StorageTargetPayloadV1;
    readonly tenantId: string;
    readonly environmentId: string;
    readonly company: string;
    readonly billed: Entity;
    readonly document: Entity;
    readonly words: DocumentGenerationLineWords | undefined;
    readonly readable: { readonly own: boolean; readonly link: boolean };
  },
  recordIds: readonly string[],
): Promise<ReadonlyMap<string, string>> {
  const { words, readable, billed, storage } = asked;
  if (!words || !recordIds.length || !(readable.own || readable.link))
    return new Map();
  const column = (entity: Entity, fieldId: string | undefined) => {
    const name = entity.columns.find(
      (c) => c.canonicalFieldId === fieldId,
    )?.physicalName;
    if (!name) throw new Error('Unknown field for the words of a line.');
    return identifier(name);
  };
  const relation =
    readable.link && words.link
      ? storage.relations.find((x) => x.relationId === words.link!.relationId)
      : undefined;
  const linked = storage.entities.find(
    (e) => e.entityId === relation?.targetEntityId,
  );
  const joined = relation && linked && words.link;
  const { rows } = await withModuleRuntimeRole(client, () =>
    client.query<{
      record_id: string;
      own: string | null;
      name: string | null;
      code: string | null;
    }>(
      `SELECT r.record_id::text,
              ${readable.own ? `r.${column(billed, words.ownFieldId)}::text` : 'NULL::text'} AS own,
              ${joined ? `l.${column(linked, joined.nameFieldId)}::text` : 'NULL::text'} AS name,
              ${joined?.codeFieldId ? `l.${column(linked!, joined.codeFieldId)}::text` : 'NULL::text'} AS code
         FROM ${fulfillmentTable(billed)} r
         ${
           joined
             ? `LEFT JOIN ${fulfillmentTable(linked)} l
                  ON (l.tenant_id, l.environment_id, l.record_id)
                   = (r.tenant_id, r.environment_id, r.${identifier(relation.relationColumn.physicalName)})
                 ${linked.legalEntity ? `AND l.${identifier(linked.legalEntity.column)}=$4::uuid` : ''}`
             : ''
         }
        WHERE r.tenant_id=$1 AND r.environment_id=$2 AND r.record_id = ANY($3::uuid[])
          AND ${billed.legalEntity ? `r.${identifier(billed.legalEntity.column)}=$4::uuid` : '$4::uuid IS NOT NULL'}`,
      [asked.tenantId, asked.environmentId, [...recordIds], asked.company],
    ),
  );
  const maximum = textLength(asked.document, words.toFieldId);
  return new Map(
    rows.flatMap((row) => {
      const text = lineWords(row, maximum);
      return text === null ? [] : [[row.record_id, text] as const];
    }),
  );
}

/** The field a person calls a record by: its first required free text. */
const nameField = (entity: Entity): string | undefined => {
  const texts = entity.columns.filter(
    (c) =>
      c.fieldContract.fieldKind === 'textFieldType' &&
      c.fieldContract.normalization === 'none',
  );
  return (texts.find((c) => c.fieldContract.required) ?? texts[0])
    ?.canonicalFieldId;
};

/** Whether the person pressing may read the customer's name. */
export async function readableParty(
  view: RequestRuntimeView,
  queries: Pick<SemanticQueryGateway, 'previewEligibility'>,
  company: string,
  party: Entity,
): Promise<boolean> {
  const name = nameField(party);
  return name !== undefined && mayRead(view, queries, company, party, [name]);
}

/**
 * The name of a new draft, so that lists and pickers tell drafts apart before
 * they have a number: the customer, what was drafted and the day. It states
 * the moment of drafting, so it stays true when the lines change later. It
 * never names the record that is billed: a person who reads invoices may not
 * be allowed to read that. It is written into `nameFieldId`, the one field
 * the release says names the document (`draftNameField`), and into no other;
 * null when there is none.
 */
export async function draftName(
  client: PoolClient,
  asked: {
    readonly nameFieldId: string | undefined;
    readonly company: string;
    readonly tenantId: string;
    readonly environmentId: string;
    readonly document: Entity;
    readonly party: Entity;
    readonly partyId: string;
    /** What the person pressing may read. */
    readonly partyReadable: boolean;
    readonly currency: string;
    /** What was drafted, in cents, without tax. */
    readonly cents: bigint;
    readonly taxed: boolean;
    /** SECTIONS-ONE-BILL-1: other records will be billed onto it too, so an
     * amount in its name would soon be untrue. */
    readonly grows?: boolean;
    readonly instant: string;
  },
): Promise<{ readonly fieldId: string; readonly value: string } | null> {
  const { document, party } = asked;
  const title = asked.nameFieldId;
  if (title === undefined) return null;
  const customer = nameField(party);
  const column = party.columns.find((c) => c.canonicalFieldId === customer);
  const named =
    column && asked.partyReadable
      ? (
          await withModuleRuntimeRole(client, () =>
            client.query<{ name: string | null }>(
              `SELECT ${identifier(column.physicalName)}::text AS name
                 FROM ${fulfillmentTable(party)}
                WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3
                  ${party.legalEntity ? `AND ${identifier(party.legalEntity.column)}=$4` : ''}`,
              [
                asked.tenantId,
                asked.environmentId,
                asked.partyId,
                ...(party.legalEntity ? [asked.company] : []),
              ],
            ),
          )
        ).rows[0]?.name
      : null;
  const { day } = (
    await client.query<{ day: string }>(
      'SELECT north_star_internal.inventory_business_period($1, $2)::text AS day',
      [asked.tenantId, asked.instant],
    )
  ).rows[0]!;
  const short = (text: string | null | undefined) =>
    text ? cutAtWord(text.replace(/\s+/gu, ' ').trim(), NAME_CHARACTERS) : '';
  const digits = asked.cents.toString().padStart(3, '0');
  const amount = `${asked.currency} ${digits.slice(0, -2)}.${digits.slice(-2)}${asked.taxed ? ' plus tax' : ''}`;
  const value = [
    short(named),
    asked.grows ? `Draft of ${day}` : `${amount} on ${day}`,
  ]
    .filter((part) => part !== '')
    .join(' · ');
  return value.length <= textLength(document, title)
    ? { fieldId: title, value }
    : null;
}

/** What a press says of the lines it drafted without words. */
export function wordlessNote(
  lines: number,
  words: DocumentGenerationLineWords,
  readable: { readonly own: boolean; readonly link: boolean },
): string {
  const kept =
    (words.link && !readable.link) || (words.ownFieldId && !readable.own);
  return `${lines === 1 ? '1 line does' : `${String(lines)} lines do`} not say what is billed, because ${kept ? 'you may not read the name' : 'no name was found'}. Type the words on the draft before you issue it.`;
}

/** Typed words that no line of the draft says any more. */
export interface DroppedWords {
  /** On a line that was drafted again. */
  readonly anew: readonly string[];
  /** On a line that was taken off. */
  readonly gone: readonly string[];
  /** SALES-TAX-T4A: tax codes that stood on such a line, each with its reason. */
  readonly codes?: readonly string[] | undefined;
}
export const NOTHING_DROPPED: DroppedWords = { anew: [], gone: [] };
export const anythingDropped = ({ anew, gone, codes }: DroppedWords): boolean =>
  anew.length + gone.length + (codes?.length ?? 0) > 0;
export const alsoDropped = (
  one: DroppedWords,
  other: DroppedWords,
): DroppedWords => ({
  anew: [...one.anew, ...other.anew],
  gone: [...one.gone, ...other.gone],
  codes: [...(one.codes ?? []), ...(other.codes ?? [])],
});

/**
 * What a press says of them: which, for a person who may read the lines of
 * the document (`line`), so that a correction can be typed again.
 */
export function droppedWordsNotes(
  { anew, gone, codes = [] }: DroppedWords,
  line: string,
): PressSentence[] {
  const note = (
    texts: readonly string[],
    say: (which: string) => string,
  ): PressSentence[] => {
    if (!texts.length) return [];
    const shown = texts
      .slice(0, QUOTED)
      .map(
        (text) =>
          `“${cutAtWord(text.replace(/\s+/gu, ' '), QUOTED_CHARACTERS)}”`,
      )
      .join(', ');
    const more = texts.length - QUOTED;
    return [
      {
        text: say(`: ${shown}${more > 0 ? ` and ${String(more)} more` : ''}`),
        plain: say(''),
        about: [line],
      },
    ];
  };
  return [
    ...note(
      anew,
      (which) =>
        `Words typed on the draft were not kept, because their lines were drafted anew from what is billed now${which}. Read the new words, and type yours again if they still fit.`,
    ),
    ...note(
      gone,
      (which) =>
        `Words typed on the draft went with the lines that were taken off it${which}.`,
    ),
    ...note(
      codes,
      (which) =>
        `The tax code that stood on a line was not kept, because the line is of another kind now or was taken off${which}. The tax rules answer for the lines that stand. Look at the tax code of each line before you issue, and choose again where it is needed.`,
    ),
  ];
}

/** Why the issue fence refuses a supplied line. */
export type SuppliedLineProblem =
  /** More than its words was changed on the document. */
  | { readonly kind: 'edited'; readonly fields: readonly string[] }
  /** Taken off the document by hand. */
  | { readonly kind: 'removed' }
  /** The document's customer or currency is another one now. */
  | { readonly kind: 'header' }
  /** The record it bills is in a stage in which it cannot be issued. */
  | {
      readonly kind: 'stage';
      readonly entityId: string;
      readonly state: string | null;
      readonly states: readonly string[];
    }
  /** BILLED-STANDS-1: all the work its record was started for is cancelled. */
  | {
      readonly kind: 'work';
      readonly entityId: string;
      /** What that record is called. */
      readonly record: string | null;
      readonly workEntityId: string;
      readonly work: string;
    }
  /** STAGE-BILLS-1: an agreed total covers it, and is owed in its place. */
  | {
      readonly kind: 'covered';
      readonly entityId: string;
      readonly record: string | null;
      readonly total: string;
      readonly totalEntityId: string;
      /** This line is that total, and these bills charge for its work. */
      readonly bills?: readonly string[];
    }
  /** Another, issued bill holds the same line whole (0275). */
  | {
      readonly kind: 'twice';
      readonly bill: string;
      /** The type of that bill; absent when this application has it no more. */
      readonly billType?: string;
    }
  /** What it was billed from moved on. */
  | { readonly kind: 'source' };

/** Which reason speaks when an invoice has several: the lowest. */
export const LINE_REFUSAL_ORDER: Readonly<
  Record<SuppliedLineProblem['kind'], number>
> = {
  edited: 0,
  removed: 0,
  header: 0,
  stage: 1,
  work: 1,
  covered: 1,
  twice: 2,
  source: 3,
};

const REFUSED = 'openItem.lineSourceChanged';
const NAME_CHARACTERS = 60;
const QUOTED = 10;
const QUOTED_CHARACTERS = 120;

/** What a line of this type is called by, as SQL over its own columns. */
export function lineNameExpression(
  view: Pick<RequestRuntimeView, 'projections'>,
  line: Entity,
): string {
  const words = lineWordFields(view, line);
  // A line whose button only copies text is called by that text.
  const copied = copiedLineFieldIds(view.projections.surface.payload);
  const columns = [
    ...line.columns.filter((c) => words.has(c.canonicalFieldId)),
    ...line.columns.filter(
      (c) =>
        c.fieldContract.fieldKind === 'textFieldType' &&
        copied.has(c.canonicalFieldId),
    ),
  ].map((c) => `nullif(btrim(${identifier(c.physicalName)}::text), '')`);
  return columns.length ? `coalesce(${columns.join(', ')})` : 'NULL::text';
}

/** The first words on each line, to name it in a sentence. */
export async function namesOfLines(
  client: PoolClient,
  request: {
    readonly view: Pick<RequestRuntimeView, 'projections'>;
    readonly context: {
      readonly tenantId: string;
      readonly environmentId: string;
    };
  },
  company: string,
  line: Entity,
  lineIds: readonly string[],
): Promise<ReadonlyMap<string, string>> {
  const name = lineNameExpression(request.view, line);
  if (name === 'NULL::text' || !lineIds.length) return new Map();
  const { rows } = await withModuleRuntimeRole(client, () =>
    client.query<{ record_id: string; name: string | null }>(
      `SELECT record_id::text, ${name} AS name
         FROM ${fulfillmentTable(line)}
        WHERE tenant_id=$1 AND environment_id=$2 AND record_id = ANY($3::uuid[]) AND legal_entity_id=$4`,
      [
        request.context.tenantId,
        request.context.environmentId,
        [...lineIds],
        company,
      ],
    ),
  );
  return new Map(
    rows.flatMap((row) =>
      row.name === null
        ? []
        : [[row.record_id, cutAtWord(row.name, NAME_CHARACTERS)] as const],
    ),
  );
}

/** The label a page shows for a field, when one does. */
export function fieldLabel(surfacePayload: unknown, fieldId: string): string {
  const find = (value: unknown): string | undefined => {
    if (!value || typeof value !== 'object') return undefined;
    if (!Array.isArray(value)) {
      const row = value as Record<string, unknown>;
      if (
        (row.fieldId === fieldId || row.field === fieldId) &&
        typeof row.label === 'string'
      )
        return row.label;
    }
    for (const one of Object.values(value)) {
      const label = find(one);
      if (label !== undefined) return label;
    }
    return undefined;
  };
  return (
    find((surfacePayload as { surfaces?: unknown }).surfaces) ?? 'another value'
  );
}

/** The button that bills `source` onto `document`, when there is just one. */
function billingButton(
  view: Pick<RequestRuntimeView, 'projections'>,
  storage: StorageTargetPayloadV1,
  document: string,
  source: string | undefined,
): string {
  const { documentGenerations = [] } = view.projections.surface.payload as {
    documentGenerations?: readonly DocumentGenerationDeclaration[];
  };
  const labels = documentGenerations
    .filter(({ sourceEntityId, target }) => {
      if (target.kind === 'collect')
        return (
          sourceEntityId === document &&
          target.sources.some((one) => one.entityId === source)
        );
      if (target.kind !== 'bill' || target.documentEntityId !== document)
        return false;
      const { lines } = target;
      return lines.kind === 'time'
        ? sourceEntityId === source
        : storage.relations.find((x) => x.relationId === lines.relationId)
            ?.sourceEntityId === source;
    })
    .map(({ label }) => label);
  return labels.length === 1 ? `“${labels[0]!}”` : 'the button that drafted it';
}

/**
 * The refusal of a line that is no longer what was billed: which line, what
 * is wrong and the way out. Its `message` stays the stable key; the sentence
 * is chosen by `sayLineRefusal`, once the transaction is over.
 */
export function suppliedLineRefusal(asked: {
  readonly view: Pick<RequestRuntimeView, 'projections'>;
  readonly storage: StorageTargetPayloadV1;
  readonly document: string;
  readonly line: Entity;
  readonly name: string | undefined;
  readonly source: string | undefined;
  readonly why: SuppliedLineProblem;
}): Error {
  const { view, why } = asked;
  const button = billingButton(
    view,
    asked.storage,
    asked.document,
    asked.source,
  );
  const stage =
    why.kind === 'stage'
      ? stageRoute(view, why.entityId, why.state, why.states)
      : undefined;
  const say = (name: string | undefined): string => {
    const line = name === undefined ? 'A line of this invoice' : `“${name}”`;
    switch (why.kind) {
      case 'edited': {
        const fields = why.fields.map((id) =>
          fieldLabel(view.projections.surface.payload, id),
        );
        return `${line} was changed by hand after it was drafted${fields.length ? ` (${fields.slice(0, 5).join(', ')})` : ''}, and that is part of what it bills. Use ${button} again to put back what is billed.`;
      }
      case 'removed':
        return `A billed line was taken off this invoice by hand, so what it bills would be lost. Use ${button} again: it drafts the line once more, or leaves it out when there is nothing left to bill.`;
      case 'header':
        return `The customer or the currency of this invoice is not the one ${name === undefined ? 'its lines were' : `${line} was`} billed for. Put the earlier customer and currency back, then issue it.`;
      case 'stage':
        return `What ${name === undefined ? 'a line of this invoice' : line} was billed from is ${stage!.is}: the invoice can be issued once it is ${stage!.names}. ${stage!.way ? `Press ${stage!.way.join(', then ')} first.` : `No action takes it there. Use ${button} again to take the line off this invoice.`}`;
      case 'work':
        return `${name === undefined ? 'A line of this invoice' : line} bills ${why.record ? `“${why.record}”` : 'a record'}, and every ${why.work} record it was started for is cancelled. Make a new one for it, or use ${button} again to take the line off this invoice.`;
      case 'covered':
        return why.bills
          ? `${line} stands for everything on ${why.record ? `“${why.record}”` : 'its record'}, and a part of that is billed on ${why.bills.join(' and ')} already. Void ${why.bills.join(' and ')} first, or credit it in full, then issue this one.`
          : BILL_RULE_WORDS.issueCovered(
              line,
              why.record ? `“${why.record}”` : 'its record',
              why.total,
            );
      case 'twice':
        return `${line} is already billed on ${name === undefined ? 'another bill' : why.bill}. Void that bill first, or remove this draft and use ${button} again: it bills the rest.`;
      case 'source':
        return `What ${name === undefined ? 'a line of this invoice' : line} was billed from changed after the line was drafted. Use ${button} again to draft it as it is now, then issue the invoice.`;
    }
  };
  return Object.assign(new Error(REFUSED), {
    code: 'SEMANTIC_OPERATION_INPUT_INVALID',
    lineRefusal: {
      text: say(asked.name),
      // The stage of a record is told only to who may read such records.
      plain: stage
        ? 'What a line of this invoice was billed from is in a stage in which the invoice cannot be issued. Ask someone who may open that record.'
        : why.kind === 'work'
          ? 'The work a line of this invoice is for was cancelled. Ask someone who may open that record.'
          : why.kind === 'covered'
            ? 'A line of this invoice and the agreed total of its record would charge for the same work. Ask someone who may open that record.'
            : say(undefined),
      about: [
        asked.line.entityId,
        ...(why.kind === 'stage' ? [why.entityId] : []),
        ...(why.kind === 'work' ? [why.entityId, why.workEntityId] : []),
        ...(why.kind === 'covered'
          ? [why.entityId, why.totalEntityId, asked.document]
          : []),
        ...(why.kind === 'twice' && why.billType ? [why.billType] : []),
      ],
      stage: stage !== undefined,
    },
  });
}

/** Throws `error` again, with the sentence this person may read. */
export async function sayLineRefusal(
  error: unknown,
  view: RequestRuntimeView,
  queries: Pick<SemanticQueryGateway, 'previewEligibility'>,
  company: string,
): Promise<never> {
  const found = (
    error as {
      lineRefusal?: {
        text: string;
        plain: string;
        about: readonly string[];
        stage: boolean;
      };
    } | null
  )?.lineRefusal;
  if (error instanceof Error && found) {
    const readable = await readableRecordTypes(
      view,
      queries,
      company,
      found.about,
    );
    Object.assign(error, {
      sentence: found.about.every((id) => readable.has(id))
        ? found.text
        : found.plain,
      ...(found.stage && { stageRefusal: true }),
    });
  }
  throw error;
}
